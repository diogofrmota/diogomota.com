import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "./zod";
import { recordActivity } from "./activity";
import { localParts } from "./calendar";
import { query } from "./db";
import { HttpError } from "./http";
import { isUuid, type listInput, type taskCreate, taskPatch, uuid } from "./schemas";
import type { Group } from "./group-types";
import { addTick, takeTickBack } from "./task-ticks";
import {
  applyChecklist,
  applyTaskFields,
  clashes,
  moveBefore,
  partsText,
  repeatDayOf,
  ruleOf,
  type Task,
  type TaskList,
} from "./task-types";

// A group's task lists and tasks. Every function runs in inGroup's transaction
// (lib/groups.ts), with the group's rows locked for sharing. Clients may choose
// the ids of what they create (taskCreate, listInput), so they can keep working
// with it before the response arrives (optimistic updates).
//
// A change can come twice: the browser sends it again when no answer came, though
// the server may have made it. So each is safe to repeat: one that adds answers
// with what was added, a move ends in the same place, and a tick counts once
// (expectedDueDate). A delete's second 404 is for the browser to take as done.
//
// It can also come late, made offline days ago: a tick counts for when it was
// made (tickedAt), not for when it arrives. One that says what it was made on
// (`was`) is refused (409) when someone else has changed that same thing since, so
// nobody's words are lost without a word: the page shows both.

// Who a task is for is task_assignees (021_task_assignees.sql); assigneeId, from
// when a task had one, is the first of them, and a change queued offline by an
// older release may still send it (taskCreate, taskPatch).
const columns = `id, list_id AS "listId", title, coalesce(notes, '') AS notes, due_date::text AS "dueDate",
  (SELECT user_id FROM task_assignees WHERE task_id = tasks.id ORDER BY user_id LIMIT 1) AS "assigneeId",
  ARRAY(SELECT user_id FROM task_assignees WHERE task_id = tasks.id ORDER BY user_id) AS "assigneeIds",
  is_complete AS "isComplete", repeat, repeat_day AS "repeatDay",
  CASE WHEN repeat_rule->>'repeat' = repeat THEN repeat_rule - 'repeat' END AS "repeatRule",
  CASE WHEN repeat IS NOT NULL AND moved_to = due_date THEN moved_from::text END AS "movedFrom",
  CASE WHEN is_complete THEN to_char(completed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') END AS "completedAt",
  coalesce(checklist, '[]') AS checklist`;
/** The rule as it is kept: with the repeat it goes with, so one left behind by the previous release is known (042). */
const storedRule = ({ repeat, repeatRule }: Pick<Task, "repeat" | "repeatRule">) =>
  repeatRule ? { repeat, ...repeatRule } : null;
const storedChecklist = ({ checklist }: Pick<Task, "checklist">) =>
  checklist?.length ? JSON.stringify(checklist) : null;
/** How long a deleted list can be put back: an Undo made offline may arrive much later than it was pressed. */
const deletedListsFor = "1 day";

/** A change to a task (taskPatch), with what only Undo sends: the day of the month it repeats on (Task.repeatDay). */
export const taskChange = taskPatch.extend({ repeatDay: z.number().int().min(1).max(31).nullable().optional() });
/** The done tasks to clear, as they were shown (Clear done). */
export const taskClear = z.object({ ids: z.array(uuid, { error: "Choose the tasks to clear." }).max(500) });

export async function readLists(db: PoolClient, group: Group): Promise<TaskList[]> {
  const lists = await db.query("SELECT id, name FROM task_lists WHERE space_id = $1 ORDER BY position, id", [group.id]);
  const tasks = await db.query<Task>(
    `SELECT ${columns} FROM tasks
     WHERE list_id IN (SELECT id FROM task_lists WHERE space_id = $1) ORDER BY position, id`,
    [group.id],
  );
  return lists.rows.map((list) => ({ ...list, tasks: tasks.rows.filter((task) => task.listId === list.id) }));
}

/** The lists with who ticked off what was ticked in the last minute (Task.tickedBy): Tasks shows their face as it goes. */
export async function withTicks(db: PoolClient, group: Group, lists: TaskList[]): Promise<TaskList[]> {
  const { rows } = await db.query<{ id: string; by: string }>(
    `SELECT DISTINCT ON (data->>'key') substr(data->>'key', 11) AS id, user_id AS by FROM activity
     WHERE space_id = $1 AND kind = 'task-done' AND data->>'key' LIKE 'task-done:%'
       AND created_at > now() - interval '1 minute' ORDER BY data->>'key', created_at DESC`,
    [group.id],
  );
  if (!rows.length) return lists;
  const by = new Map(rows.map((row) => [row.id, row.by]));
  return lists.map((list) => ({
    ...list,
    tasks: list.tasks.map((task) => (by.has(task.id) ? { ...task, tickedBy: by.get(task.id) } : task)),
  }));
}

async function findList(db: PoolClient, group: Group, id: string): Promise<{ id: string; name: string }> {
  if (!isUuid(id)) throw new HttpError("List not found.", 404);
  const { rows } = await db.query("SELECT id, name FROM task_lists WHERE id = $1 AND space_id = $2", [id, group.id]);
  if (!rows[0]) throw new HttpError("List not found.", 404);
  return rows[0];
}

async function findTask(db: PoolClient, group: Group, id: string): Promise<Task & { list: string }> {
  if (!isUuid(id)) throw new HttpError("Task not found.", 404);
  const { rows } = await db.query<Task & { list: string }>(
    `SELECT ${columns}, (SELECT name FROM task_lists l WHERE l.id = tasks.list_id) AS list FROM tasks
     WHERE id = $1 AND list_id IN (SELECT id FROM task_lists WHERE space_id = $2)`,
    [id, group.id],
  );
  if (!rows[0]) throw new HttpError("Task not found.", 404);
  return rows[0];
}

function checkAssignees(group: Group, ids: readonly string[]) {
  if (!ids.every((id) => group.members.some((member) => member.id === id)))
    throw new HttpError("Assign the task to a current member, or to nobody.");
}

async function saveAssignees(db: PoolClient, taskId: string, ids: string[]) {
  await db.query("DELETE FROM task_assignees WHERE task_id = $1", [taskId]);
  if (ids.length)
    await db.query(
      "INSERT INTO task_assignees (task_id, user_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING",
      [taskId, ids],
    );
}

/**
 * One move at a time in a group, until the end of its transaction. A move numbers
 * every row again from the order it read, so of two at once the second would undo
 * the first. Taken before any row, so two moves can't wait on each other.
 */
const oneMoveAtATime = (db: PoolClient, group: Group) =>
  db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`task-order:${group.id}`]);

// Puts `id` before `before` (null: at the end) and renumbers the rows 0, 1, 2...
// Only with oneMoveAtATime. `table` and `scope` are constants, never user input.
async function move(
  db: PoolClient,
  table: "tasks" | "task_lists",
  scope: "list_id" | "space_id",
  scopeId: string,
  id: string,
  before: string | null,
) {
  const { rows } = await db.query(`SELECT id FROM ${table} WHERE ${scope} = $1 ORDER BY position, id`, [scopeId]);
  const order = moveBefore(rows, id, before);
  if (!order) throw new HttpError("The order changed meanwhile. Try again.", 409);
  await db.query(
    `UPDATE ${table} SET position = o.n - 1 FROM unnest($1::uuid[]) WITH ORDINALITY AS o(id, n)
     WHERE ${table}.id = o.id`,
    [order.map((row) => row.id)],
  );
}

export async function createList(db: PoolClient, group: Group, userId: string, input: z.output<typeof listInput>) {
  const { rows } = await db.query(
    `INSERT INTO task_lists (id, space_id, name, position)
     SELECT $1::uuid, $2::uuid, $3::text, coalesce(max(position) + 1, 0) FROM task_lists WHERE space_id = $2
     ON CONFLICT (id) DO NOTHING RETURNING id, name`,
    [input.id ?? randomUUID(), group.id, input.name],
  );
  if (!rows[0]) {
    // Added already, by this same request sent before: that is the answer. Another group's id is refused.
    const added = await db.query("SELECT id, name FROM task_lists WHERE id = $1 AND space_id = $2", [
      input.id,
      group.id,
    ]);
    if (!added.rows[0]) throw new HttpError("Could not create the list. Try again.", 409);
    return { ...added.rows[0], tasks: [] };
  }
  await recordActivity(db, {
    userId,
    groupId: group.id,
    kind: "list-added",
    key: `list:${rows[0].id}`,
    data: { name: input.name },
  });
  return { ...rows[0], tasks: [] };
}

/** Renames a list. `opened` is the name it had where it was changed: refused when it has had another since. */
export async function renameList(
  db: PoolClient,
  group: Group,
  userId: string,
  id: string,
  name: string,
  opened?: { name: string },
) {
  // Locked first, so of two names given at once the second sees the first.
  if (isUuid(id)) await db.query("SELECT 1 FROM task_lists WHERE id = $1 AND space_id = $2 FOR UPDATE", [id, group.id]);
  const { name: was } = await findList(db, group, id);
  if (opened && was !== opened.name && was !== name)
    throw new HttpError(`This list was renamed “${was}” meanwhile.`, 409);
  const { rows } = await db.query(
    "UPDATE task_lists SET name = $3 WHERE id = $1 AND space_id = $2 RETURNING id, name",
    [id, group.id, name],
  );
  if (name !== was) await recordActivity(db, { userId, groupId: group.id, kind: "list-renamed", data: { name, was } });
  return rows[0];
}

/** Deletes a list with its tasks, kept aside for a day for restoreList. */
export async function deleteList(db: PoolClient, group: Group, userId: string, id: string): Promise<null> {
  const { name } = await findList(db, group, id);
  // Nothing is added to it from here on: what is kept is all of it.
  await db.query("SELECT 1 FROM task_lists WHERE id = $1 FOR UPDATE", [id]);
  await db.query(
    `INSERT INTO deleted_task_lists (id, space_id, list)
     SELECT l.id, l.space_id, jsonb_build_object('name', l.name, 'tasks', coalesce((
       SELECT jsonb_agg(to_jsonb(t) || jsonb_build_object('assignees',
         ARRAY(SELECT user_id FROM task_assignees WHERE task_id = t.id)) ORDER BY t.position, t.id)
       FROM tasks t WHERE t.list_id = l.id), '[]'))
     FROM task_lists l WHERE l.id = $1 AND l.space_id = $2
     ON CONFLICT (id) DO UPDATE SET list = excluded.list, deleted_at = now()
       WHERE deleted_task_lists.space_id = excluded.space_id`, // never another group's copy
    [id, group.id],
  );
  const { rows } = await db.query<{ tasks: number }>(
    "SELECT count(*)::int AS tasks FROM tasks WHERE list_id = $1 AND NOT is_complete",
    [id],
  );
  await db.query("DELETE FROM task_lists WHERE id = $1 AND space_id = $2", [id, group.id]);
  await recordActivity(db, {
    userId,
    groupId: group.id,
    kind: "list-deleted",
    key: `list:${id}`,
    data: { name, tasks: rows[0].tasks },
  });
  return null;
}

/**
 * Puts a deleted list back as it was, with its tasks (for those still in the
 * group), before `beforeId`, or at the end. One that is back already is no error.
 */
export async function restoreList(
  db: PoolClient,
  group: Group,
  userId: string,
  id: string,
  beforeId: string | null,
): Promise<null> {
  if (!isUuid(id)) throw new HttpError("List not found.", 404);
  await oneMoveAtATime(db, group);
  const { rowCount } = await db.query(
    `INSERT INTO task_lists (id, space_id, name, position)
     SELECT d.id, d.space_id, d.list->>'name',
       (SELECT coalesce(max(position) + 1, 0) FROM task_lists WHERE space_id = $2)
     FROM deleted_task_lists d WHERE d.id = $1 AND d.space_id = $2 ON CONFLICT (id) DO NOTHING`,
    [id, group.id],
  );
  if (!rowCount) {
    await findList(db, group, id);
    return null;
  }
  // A task keeps its own columns' names in there (to_jsonb), whichever there are by now.
  await db.query(
    `INSERT INTO tasks SELECT (jsonb_populate_record(NULL::tasks, task)).*
     FROM deleted_task_lists d, jsonb_array_elements(d.list->'tasks') task WHERE d.id = $1`,
    [id],
  );
  await db.query(
    `INSERT INTO task_assignees (task_id, user_id)
     SELECT (task->>'id')::uuid, m.user_id
     FROM deleted_task_lists d, jsonb_array_elements(d.list->'tasks') task, jsonb_array_elements_text(task->'assignees') who
       JOIN space_members m ON m.user_id = who::uuid AND m.space_id = $2
     WHERE d.id = $1`,
    [id, group.id],
  );
  await db.query("DELETE FROM deleted_task_lists WHERE id = $1", [id]);
  if (beforeId) {
    const { rowCount: there } = await db.query("SELECT 1 FROM task_lists WHERE id = $1 AND space_id = $2", [
      beforeId,
      group.id,
    ]);
    if (there) await move(db, "task_lists", "space_id", group.id, id, beforeId);
  }
  // As if it had never been deleted: nothing to tell the others.
  await db.query(
    "DELETE FROM activity WHERE space_id = $1 AND user_id = $2 AND kind = 'list-deleted' AND data->>'key' = $3",
    [group.id, userId, `list:${id}`],
  );
  return null;
}

/** Forgets the deleted lists nobody put back in a day: every hour (lib/expired-logins.ts). */
export async function forgetDeletedLists(): Promise<void> {
  await query(`DELETE FROM deleted_task_lists WHERE deleted_at < now() - interval '${deletedListsFor}'`);
}

/** The group's lists deleted within the day, for the account's export. */
export async function readDeletedLists(db: PoolClient, group: Group) {
  const { rows } = await db.query<{ name: string; deletedAt: Date; tasks: object[] }>(
    `SELECT list->>'name' AS name, deleted_at AS "deletedAt",
       (SELECT coalesce(jsonb_agg(jsonb_build_object('title', t->'title', 'notes', t->'notes', 'dueDate', t->'due_date',
           'checklist', t->'checklist')), '[]')
        FROM jsonb_array_elements(list->'tasks') t) AS tasks
     FROM deleted_task_lists WHERE space_id = $1 ORDER BY deleted_at`,
    [group.id],
  );
  return rows;
}

export async function moveList(db: PoolClient, group: Group, id: string, beforeId: string | null): Promise<null> {
  await oneMoveAtATime(db, group);
  await findList(db, group, id);
  await move(db, "task_lists", "space_id", group.id, id, beforeId);
  return null;
}

/** Adds a task: `top`, before the list's others (where Tasks' field is), or at its end. */
export async function addTask(
  db: PoolClient,
  group: Group,
  userId: string,
  listId: string,
  input: z.output<typeof taskCreate>,
): Promise<Task> {
  const list = await findList(db, group, listId);
  const assigneeIds = input.assigneeIds ?? (input.assigneeId ? [input.assigneeId] : []);
  checkAssignees(group, assigneeIds);
  const repeatRule = ruleOf(input.repeat, input.repeatRule, input.dueDate);
  const { rows } = await db.query<Task>(
    `INSERT INTO tasks
       (id, list_id, title, notes, due_date, is_complete, repeat, repeat_day, repeat_rule, checklist, completed_at, position)
     SELECT $1::uuid, $2::uuid, $3::text, nullif($4::text, ''), $5::date, $6::boolean, $7::text, $8::smallint, $9::jsonb, $11::jsonb,
       CASE WHEN $6 THEN now() END, CASE WHEN $10 THEN coalesce(min(position) - 1, 0) ELSE coalesce(max(position) + 1, 0) END
     FROM tasks WHERE list_id = $2 ON CONFLICT (id) DO NOTHING RETURNING ${columns}`,
    [
      input.id ?? randomUUID(),
      list.id,
      input.title,
      input.notes,
      input.dueDate,
      input.isComplete,
      input.repeat,
      repeatDayOf(input.repeat, input.dueDate),
      storedRule({ repeat: input.repeat, repeatRule }),
      !!input.top,
      storedChecklist({ checklist: applyChecklist([], input.checklist ?? []) }),
    ],
  );
  if (!rows[0]) {
    // Added already, by this same request sent before (and maybe changed since): that is the answer.
    // Another group's id is refused.
    const added = await db.query<Task>(
      `SELECT ${columns} FROM tasks
       WHERE id = $1 AND list_id IN (SELECT id FROM task_lists WHERE space_id = $2)`,
      [input.id, group.id],
    );
    if (!added.rows[0]) throw new HttpError("Could not create the task. Try again.", 409);
    return added.rows[0];
  }
  await saveAssignees(db, rows[0].id, assigneeIds);
  await recordActivity(db, {
    userId,
    groupId: group.id,
    kind: "task-added",
    key: `task:${rows[0].id}`,
    data: { title: input.title, list: list.name },
  });
  // Its assignees were saved after the insert's RETURNING read them.
  return { ...rows[0], assigneeIds, assigneeId: assigneeIds[0] ?? null };
}

/** Takes back that the user ticked a task off, if nobody else was told yet: they put it back. Whether there was one. */
async function forgetTick(db: PoolClient, group: Group, userId: string, id: string): Promise<boolean> {
  const { rowCount } = await db.query(
    `DELETE FROM activity a WHERE space_id = $1 AND user_id = $2 AND kind = 'task-done' AND data->>'key' = $3
       AND NOT EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = a.space_id AND m.user_id <> $2
         AND greatest(m.activity_seen_at, m.notified_at) >= date_trunc('milliseconds', a.created_at))`,
    [group.id, userId, `task-done:${id}`],
  );
  return !!rowCount;
}

/**
 * Changes any of a task's fields. Ticking off a repeating task moves its due
 * date on instead (applyTaskFields), from the day it was ticked, and a task
 * unticked goes to the end of its list, just above Done. With `was`, what the
 * fields were where they were changed: refused when someone else has changed one
 * of them since (clashes). Its checklist changes an item at a time, without telling
 * the others: a tick in it is a step, not the task done.
 */
export async function updateTask(
  db: PoolClient,
  group: Group,
  userId: string,
  id: string,
  { was, ...fields }: z.output<typeof taskChange>,
): Promise<Task> {
  // Lock before reading/merging, then use a fresh statement snapshot for
  // assignments too. Never upgrade the group's already-held shared lock.
  if (!isUuid(id)) throw new HttpError("Task not found.", 404);
  await db.query(
    "SELECT id FROM tasks WHERE id = $1 AND list_id IN (SELECT id FROM task_lists WHERE space_id = $2) FOR UPDATE",
    [id, group.id],
  );
  const current = await findTask(db, group, id);
  if (fields.isComplete && current.repeat && !current.isComplete) {
    if (fields.expectedDueDate === undefined)
      throw new HttpError("Reload this recurring task before completing it; its occurrence was not identified.", 409);
    if (fields.expectedDueDate !== current.dueDate) return current;
  }
  if (was) {
    // Someone who has left the group isn't on the task any more: nobody changed that.
    const members = was.assigneeIds?.filter((each) => group.members.some((member) => member.id === each));
    const clash = clashes(current, fields, { ...was, assigneeIds: members });
    if (clash.length) throw new HttpError(`${partsText(clash)} of this task changed meanwhile.`, 409);
  }
  // Ticked offline, it may arrive days later. Not in the future, whatever a device's clock says.
  const now = new Date();
  const at = fields.tickedAt && Date.parse(fields.tickedAt) < now.getTime() ? new Date(fields.tickedAt) : now;
  const task = applyTaskFields(current, { ...fields, tickedAt: at.toISOString() }, localParts(at).date);
  const { assigneeIds } = task;
  checkAssignees(group, assigneeIds);
  const reopened = current.isComplete && !task.isComplete;
  const { rows } = await db.query<Task>(
    `UPDATE tasks SET title = $2, notes = nullif($3, ''), due_date = $4, is_complete = $5, repeat = $6,
       repeat_day = $9, repeat_rule = $10, moved_from = $11::date, moved_to = CASE WHEN $11::date IS NOT NULL THEN $4::date END,
       completed_at = $12, checklist = $13,
       position = CASE WHEN $7 THEN (SELECT coalesce(max(position) + 1, 0) FROM tasks WHERE list_id = $8) ELSE position END
     WHERE id = $1 RETURNING ${columns}`,
    [
      id,
      task.title,
      task.notes,
      task.dueDate,
      task.isComplete,
      task.repeat,
      reopened,
      current.listId,
      task.repeatDay ?? null,
      storedRule(task),
      task.movedFrom ?? null,
      task.completedAt ?? null,
      storedChecklist(task),
    ],
  );
  if (fields.assigneeIds !== undefined || fields.assigneeId !== undefined) await saveAssignees(db, id, assigneeIds);
  const ticked = fields.isComplete && !current.isComplete;
  if (ticked) {
    await addTick(db, userId, id, at);
    await recordActivity(db, {
      userId,
      groupId: group.id,
      kind: "task-done",
      key: `task-done:${id}`,
      data: { title: task.title, list: current.list },
    });
  }
  // Ticking a repeating one off moves its due date on: told as ticked off.
  // Put back by Undo, which alone says the day it repeats on: a repeating one ticked off has its date again.
  // (One moved on its own, by a swipe, has movedFrom.)
  const unticked = reopened || (!!current.repeat && fields.repeatDay !== undefined && !current.movedFrom);
  if (unticked) await takeTickBack(db, userId, id, now);
  const forgotten = unticked && (await forgetTick(db, group, userId, id));
  if (!ticked && !(forgotten && current.repeat)) {
    const due = task.dueDate !== current.dueDate;
    const repeats = [task, current].map(({ repeat, repeatRule }) => JSON.stringify([repeat, repeatRule ?? null]));
    if (due || task.title !== current.title || task.notes !== current.notes || repeats[0] !== repeats[1])
      await recordActivity(db, {
        userId,
        groupId: group.id,
        kind: "task-changed",
        key: `task:${id}`,
        data: { title: task.title, list: current.list, ...(due && { due: task.dueDate }) },
      });
  }
  // Its assignees, if they changed, were saved after the update's RETURNING read them.
  return { ...rows[0], assigneeIds, assigneeId: assigneeIds[0] ?? null };
}

export async function deleteTask(db: PoolClient, group: Group, userId: string, id: string): Promise<null> {
  const { title, list } = await findTask(db, group, id);
  await db.query("DELETE FROM tasks WHERE id = $1", [id]);
  await recordActivity(db, {
    userId,
    groupId: group.id,
    kind: "task-deleted",
    key: `task:${id}`,
    data: { title, list },
  });
  return null;
}

/**
 * Deletes the ones of these tasks that are done: exactly those shown when Clear done
 * was pressed. One unticked since stays; one gone already is no error.
 */
export async function clearTasks(
  db: PoolClient,
  group: Group,
  userId: string,
  ids: string[],
): Promise<{ cleared: number }> {
  const { rowCount } = await db.query(
    `DELETE FROM tasks WHERE id = ANY($1::uuid[]) AND is_complete
       AND list_id IN (SELECT id FROM task_lists WHERE space_id = $2)`,
    [ids, group.id],
  );
  if (rowCount)
    await recordActivity(db, { userId, groupId: group.id, kind: "tasks-cleared", data: { count: rowCount } });
  return { cleared: rowCount ?? 0 };
}

/**
 * Moves a task before another of its list, or to its end (null). With
 * `listId`, to that list of the group instead: before `beforeId` there (the
 * board), or at its end (null, or a task no longer there; the task's popup, List).
 */
export async function moveTask(
  db: PoolClient,
  group: Group,
  userId: string,
  id: string,
  beforeId: string | null,
  listId?: string,
): Promise<null> {
  await oneMoveAtATime(db, group);
  const task = await findTask(db, group, id);
  if (listId && listId !== task.listId) {
    const { name } = await findList(db, group, listId);
    await recordActivity(db, {
      userId,
      groupId: group.id,
      kind: "task-moved",
      key: `task-moved:${id}`,
      data: { title: task.title, list: name },
    });
    await db.query(
      `UPDATE tasks SET list_id = $2, position = (SELECT coalesce(max(position) + 1, 0) FROM tasks WHERE list_id = $2)
       WHERE id = $1`,
      [id, listId],
    );
    // Then before beforeId (the board), if it is still in that list; if not, it stays at the end.
    if (beforeId) {
      const { rowCount } = await db.query("SELECT 1 FROM tasks WHERE id = $1 AND list_id = $2", [beforeId, listId]);
      if (rowCount) await move(db, "tasks", "list_id", listId, id, beforeId);
    }
    return null;
  }
  // Moved to this list already, by this same request sent before, and beforeId gone since: it stays there.
  if (listId && beforeId) {
    const { rowCount } = await db.query("SELECT 1 FROM tasks WHERE id = $1 AND list_id = $2", [beforeId, listId]);
    if (!rowCount) return null;
  }
  await move(db, "tasks", "list_id", task.listId, id, beforeId);
  return null;
}
