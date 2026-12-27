import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { getPool } from "../lib/db";
import { createGroup, createInvite, inGroup, joinGroup } from "../lib/groups";
import { plannerVersion } from "../lib/planner-version";
import { taskCreate, taskPatch } from "../lib/schemas";
import {
  addTask,
  createList,
  deleteList,
  forgetDeletedLists,
  readDeletedLists,
  readLists,
  renameList,
  restoreList,
  taskChange,
  updateTask,
} from "../lib/tasks";
import { datePlus, localParts } from "../lib/calendar";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
afterAll(() => getPool().end());

async function fixture() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  const group = await createGroup(id);
  const list = await inGroup(id, (db, s) => createList(db, s, id, { name: "Home" }));
  return {
    id,
    group,
    list,
    add: (fields: object) =>
      inGroup(id, (db, s) => addTask(db, s, id, list.id, taskCreate.parse({ title: "Task", ...fields }))),
    change: (taskId: string, fields: object) =>
      inGroup(id, (db, s) => updateTask(db, s, id, taskId, taskPatch.parse(fields))),
    tasks: async () => (await inGroup(id, readLists)).find((l) => l.id === list.id)!.tasks,
  };
}
const today = localParts(new Date()).date;

it("a repeating task ticked offline days ago moves on from that day, skipping none, however often it is sent", async () => {
  const { add, change, tasks } = await fixture();
  const ticked = datePlus(today, -3);
  const pill = await add({ dueDate: ticked, repeat: "daily" });
  const tick = { isComplete: true, expectedDueDate: ticked, tickedAt: `${ticked}T12:00:00.000Z` };
  // Sent three days later: the day after it is what is due, though that is past too.
  expect(await change(pill.id, tick)).toMatchObject({ dueDate: datePlus(ticked, 1), isComplete: false });
  expect(await change(pill.id, tick)).toMatchObject({ dueDate: datePlus(ticked, 1) });
  // The next day's, ticked offline too, comes after it.
  const next = datePlus(ticked, 1);
  await change(pill.id, { isComplete: true, expectedDueDate: next, tickedAt: `${next}T12:00:00.000Z` });
  expect((await tasks())[0].dueDate).toBe(datePlus(ticked, 2));
  // A clock ahead of time counts as now, and so does no time at all (an older page).
  const now = { isComplete: true, expectedDueDate: datePlus(ticked, 2) };
  expect(await change(pill.id, { ...now, tickedAt: "2999-01-01T00:00:00.000Z" })).toMatchObject({
    dueDate: datePlus(today, 1),
  });
});

it("keeps every 2 weeks, weekdays and chosen days; what the previous release writes wins", async () => {
  const { add, change, tasks } = await fixture();
  // 2099-06-01 is a Monday.
  const bins = await add({ dueDate: "2099-06-01", repeat: "weekly", repeatRule: { every: 2, weekdays: [] } });
  expect(bins.repeatRule).toEqual({ every: 2, weekdays: [] });
  expect(await change(bins.id, { isComplete: true, expectedDueDate: "2099-06-01" })).toMatchObject({
    dueDate: "2099-06-15",
    repeatRule: { every: 2, weekdays: [] },
  });
  const gym = await add({ dueDate: "2099-06-01", repeat: "weekly", repeatRule: { every: 1, weekdays: [4, 1] } });
  expect(gym.repeatRule).toEqual({ every: 1, weekdays: [1, 4] });
  expect(await change(gym.id, { isComplete: true, expectedDueDate: "2099-06-01" })).toMatchObject({
    dueDate: "2099-06-04",
  });
  // A page from before the rule changes `repeat` alone: the rule goes.
  expect(await change(gym.id, { repeat: "monthly" })).toMatchObject({ repeat: "monthly", repeatRule: null });
  // After a rollback, the previous release writes only its own columns.
  await getPool().query("UPDATE tasks SET repeat = 'monthly' WHERE id = $1", [bins.id]);
  const read = (await tasks()).find((task) => task.id === bins.id);
  expect(read).toMatchObject({ repeat: "monthly", repeatRule: null });
});

it("an occurrence moved on its own leaves the series on its day; one the previous release moves takes it along", async () => {
  const { add, change, tasks } = await fixture();
  const bins = await add({ dueDate: "2099-06-01", repeat: "weekly" });
  const moved = { dueDate: "2099-06-02", movedFrom: "2099-06-01" };
  expect(await change(bins.id, moved)).toMatchObject(moved);
  expect(await change(bins.id, { title: "Bins" })).toMatchObject(moved);
  expect(await change(bins.id, { isComplete: true, expectedDueDate: "2099-06-02" })).toMatchObject({
    dueDate: "2099-06-08",
    movedFrom: null,
  });
  await change(bins.id, { dueDate: "2099-06-09", movedFrom: "2099-06-08" });
  await getPool().query("UPDATE tasks SET due_date = '2099-06-10' WHERE id = $1", [bins.id]);
  expect((await tasks())[0]).toMatchObject({ dueDate: "2099-06-10", movedFrom: null });
});

it("says when a task was done: when it was ticked, not when it arrived; unknown for one from before", async () => {
  const { add, change, tasks } = await fixture();
  const task = await add({});
  const tickedAt = `${datePlus(today, -2)}T18:30:00.000Z`;
  expect(await change(task.id, { isComplete: true, tickedAt })).toMatchObject({ completedAt: tickedAt });
  // Sent again, later: the first one counts.
  expect(await change(task.id, { isComplete: true })).toMatchObject({ completedAt: tickedAt });
  expect(await change(task.id, { isComplete: false })).toMatchObject({ completedAt: null });
  // The previous release writes only is_complete: it was done then.
  await getPool().query("UPDATE tasks SET is_complete = true WHERE id = $1", [task.id]);
  expect((await tasks())[0].completedAt!.slice(0, 10)).toBe(new Date().toISOString().slice(0, 10));
  await getPool().query("UPDATE tasks SET completed_at = NULL WHERE id = $1", [task.id]);
  expect((await tasks())[0].completedAt).toBeNull();
});

it("new tasks go to the top in the order added, or to the end when not asked", async () => {
  const { add, tasks } = await fixture();
  await add({ title: "First" });
  await add({ title: "Second", top: true });
  const third = { id: randomUUID(), title: "Third", top: true };
  await add(third);
  await add(third);
  await add({ title: "Ingredient" });
  expect((await tasks()).map((task) => task.title)).toEqual(["Third", "Second", "First", "Ingredient"]);
});

it("a deleted list is gone at once, and Undo puts it back whole, where it was, for its own group only", async () => {
  const { id, group, list, add, change } = await fixture();
  const other = await fixture();
  const after = await inGroup(id, (db, s) => createList(db, s, id, { name: "After" }));
  await add({ title: "Milk", notes: "Two", assigneeIds: [id], dueDate: "2099-06-01", repeat: "daily" });
  const done = await add({ title: "Done" });
  await change(done.id, { isComplete: true });
  const before = await inGroup(id, readLists);
  const version = async () => (await inGroup(id, plannerVersion)).tasks;
  const first = await version();

  await inGroup(id, (db, s) => deleteList(db, s, id, list.id));
  expect(await version()).not.toBe(first);
  expect((await inGroup(id, readLists)).map((l) => l.name)).toEqual(["After"]);
  expect(await inGroup(id, readDeletedLists)).toMatchObject([
    { name: "Home", tasks: [{ title: "Milk", notes: "Two" }, { title: "Done" }] },
  ]);
  const restore = (userId: string) => () => inGroup(userId, (db, s) => restoreList(db, s, userId, list.id, after.id));
  await expect(restore(other.id)()).rejects.toMatchObject({ status: 404 });
  await restore(id)();
  await restore(id)();
  expect(await inGroup(id, readLists)).toEqual(before);
  const told = await getPool().query("SELECT 1 FROM activity WHERE space_id = $1 AND kind = 'list-deleted'", [
    group.id,
  ]);
  expect(told.rowCount).toBe(0);

  // Nobody put it back in a day: gone for good.
  await inGroup(id, (db, s) => deleteList(db, s, id, list.id));
  await getPool().query("UPDATE deleted_task_lists SET deleted_at = now() - interval '25 hours' WHERE id = $1", [
    list.id,
  ]);
  await forgetDeletedLists();
  await expect(restore(id)()).rejects.toMatchObject({ status: 404 });
});

/** A second person in the group, who changes it with `edit`. */
async function withSecond() {
  const one = await fixture();
  const second = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    second,
    `test_${second.replaceAll("-", "").slice(0, 12)}`,
    `${second}@example.test`,
  ]);
  await joinGroup(second, (await createInvite(one.id, one.group.id)).code);
  const told = async (kind: string) =>
    (await getPool().query("SELECT 1 FROM activity WHERE space_id = $1 AND kind = $2", [one.group.id, kind])).rowCount;
  return {
    ...one,
    second,
    told,
    edit: (taskId: string, fields: object) =>
      inGroup(second, (db, s) => updateTask(db, s, second, taskId, taskChange.parse(fields))),
    rename: (userId: string, name: string, was?: string) =>
      inGroup(userId, (db, s) =>
        renameList(db, s, userId, one.list.id, name, was === undefined ? undefined : { name: was }),
      ),
  };
}

it("a field the other changed since isn't lost: refused with what it was made on, other fields and older pages saved", async () => {
  const { add, change, edit, tasks } = await withSecond();
  const task = await add({ title: "Paint", notes: "Blue" });
  await edit(task.id, { notes: "Green", was: { notes: "Blue" } });
  // The very field, to something else: refused, and none of the change is made.
  await expect(
    change(task.id, { notes: "Red", title: "Paint it", was: { notes: "Blue", title: "Paint" } }),
  ).rejects.toMatchObject({ status: 409, message: "The notes of this task changed meanwhile." });
  expect((await tasks())[0]).toMatchObject({ title: "Paint", notes: "Green" });
  // Another field, or the same words: nothing is lost.
  expect(await change(task.id, { title: "Paint it", was: { title: "Paint" } })).toMatchObject({ notes: "Green" });
  expect(await change(task.id, { notes: "Green", was: { notes: "Blue" } })).toMatchObject({ notes: "Green" });
  // Sent twice, its answer lost, it is no clash with itself.
  const mine = { notes: "Red", was: { notes: "Green" } };
  await change(task.id, mine);
  expect(await change(task.id, mine)).toMatchObject({ notes: "Red" });
  // Without `was`, as an older page sends it, the last one stays.
  expect(await edit(task.id, { notes: "Yellow" })).toMatchObject({ notes: "Yellow" });
});

it("two changes to one field at the same moment: one is made and the other refused", async () => {
  const { id, second, add, change, edit, rename } = await withSecond();
  const task = await add({ title: "Paint" });
  const both = await Promise.allSettled([
    change(task.id, { title: "Mine", was: { title: "Paint" } }),
    edit(task.id, { title: "Theirs", was: { title: "Paint" } }),
  ]);
  expect(both.map((each) => each.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(both.find((each) => each.status === "rejected")).toMatchObject({ reason: { status: 409 } });
  const names = await Promise.allSettled([rename(id, "Mine", "Home"), rename(second, "Theirs", "Home")]);
  expect(names.map((each) => each.status).sort()).toEqual(["fulfilled", "rejected"]);
});

it("people in another order, a rule that says no more, and who left the group are no clash", async () => {
  const { id, second, add, change, edit } = await withSecond();
  // 2099-06-01 is a Monday.
  const task = await add({ dueDate: "2099-06-01", repeat: "weekly", assigneeIds: [second, id] });
  const was = { assigneeIds: [id, second], repeat: "weekly", repeatRule: { every: 1, weekdays: [1] } };
  expect(await change(task.id, { assigneeIds: [id], repeat: "daily", repeatRule: null, was })).toMatchObject({
    assigneeIds: [id],
    repeat: "daily",
  });
  const gone = randomUUID();
  expect(await edit(task.id, { assigneeIds: [second], was: { assigneeIds: [gone, id] } })).toMatchObject({
    assigneeIds: [second],
  });
  // A repeating task ticked off meanwhile has another date: one chosen for the last one is asked about.
  await change(task.id, { isComplete: true, expectedDueDate: "2099-06-01" });
  await expect(edit(task.id, { dueDate: "2099-06-05", was: { dueDate: "2099-06-01" } })).rejects.toMatchObject({
    status: 409,
    message: "The date of this task changed meanwhile.",
  });
});

it("a list's name the other changed since isn't lost either", async () => {
  const { id, second, rename } = await withSecond();
  await rename(id, "House", "Home");
  await expect(rename(second, "Flat", "Home")).rejects.toMatchObject({
    status: 409,
    message: "This list was renamed “House” meanwhile.",
  });
  expect(await rename(second, "House", "Home")).toMatchObject({ name: "House" });
  expect(await rename(second, "Flat", "House")).toMatchObject({ name: "Flat" });
  expect(await rename(id, "Home")).toMatchObject({ name: "Home" });
});

it("a tick undone isn't told to the others, unless they have seen it", async () => {
  const { second, group, add, change, told } = await withSecond();
  const milk = await add({ title: "Milk" });
  const tick = (fields = {}) => change(milk.id, { isComplete: true, ...fields });
  await tick();
  expect(await told("task-done")).toBe(1);
  await change(milk.id, { isComplete: false });
  expect(await told("task-done")).toBe(0);
  // Seen: it did happen.
  await tick();
  await getPool().query(
    "UPDATE space_members SET activity_seen_at = now() + interval '1 second' WHERE user_id = $1 AND space_id = $2",
    [second, group.id],
  );
  await change(milk.id, { isComplete: false });
  expect(await told("task-done")).toBe(1);
});

it("a repeating task's tick undone leaves nothing to tell: neither the tick nor its date put back", async () => {
  const { id, add, change, told } = await withSecond();
  const bins = await add({ title: "Bins", dueDate: "2099-06-01", repeat: "weekly" });
  await change(bins.id, { isComplete: true, expectedDueDate: "2099-06-01" });
  expect(await told("task-done")).toBe(1);
  const undo = { dueDate: "2099-06-01", repeatDay: null, movedFrom: null, was: { dueDate: "2099-06-08" } };
  expect(await inGroup(id, (db, s) => updateTask(db, s, id, bins.id, taskChange.parse(undo)))).toMatchObject({
    dueDate: "2099-06-01",
  });
  expect(await told("task-done")).toBe(0);
  expect(await told("task-changed")).toBe(0);
  // Its date changed by the other since: Undo leaves it.
  await expect(
    inGroup(id, (db, s) => updateTask(db, s, id, bins.id, taskChange.parse({ ...undo, dueDate: "2099-05-25" }))),
  ).rejects.toMatchObject({ status: 409 });
});

it("a checklist changes an item at a time, comes back with its list, and starts over with a repeating task", async () => {
  const { id, list, add, change, tasks } = await fixture();
  const [tent, map, rope] = [randomUUID(), randomUUID(), randomUUID()];
  const item = (itemId: string, title: string, done = false) => ({ id: itemId, title, done });
  const trip = await add({ title: "Pack", checklist: [item(tent, "Tent")] });
  expect(trip.checklist).toEqual([item(tent, "Tent")]);
  expect((await add({})).checklist).toEqual([]);
  // Two people at once, each their own item: both are kept.
  await Promise.all([
    change(trip.id, { checklistChange: [item(map, "Map")] }),
    change(trip.id, { checklistChange: [{ id: tent, done: true }] }),
    change(trip.id, { checklistChange: [item(rope, "Rope")] }),
  ]);
  const now = async () => (await tasks()).find((task) => task.id === trip.id)!;
  expect(new Map((await now()).checklist!.map((each) => [each.title, each.done]))).toEqual(
    new Map([
      ["Tent", true],
      ["Map", false],
      ["Rope", false],
    ]),
  );
  // Only its steps: nothing the others are told.
  const told = await getPool().query("SELECT kind FROM activity WHERE user_id = $1 AND kind = 'task-changed'", [id]);
  expect(told.rowCount).toBe(0);
  expect(() => taskPatch.parse({ checklistChange: [{ id: tent, title: " " }] })).toThrow();

  const before = (await now()).checklist;
  await inGroup(id, (db, s) => deleteList(db, s, id, list.id));
  const [deleted] = await inGroup(id, readDeletedLists);
  expect(deleted.tasks).toContainEqual(expect.objectContaining({ title: "Pack", checklist: before }));
  await inGroup(id, (db, s) => restoreList(db, s, id, list.id, null));
  expect((await now()).checklist).toEqual(before);

  await change(trip.id, { dueDate: today, repeat: "weekly", checklistChange: [{ id: map, deleted: true }] });
  const next = await change(trip.id, { isComplete: true, expectedDueDate: today });
  expect(next.dueDate).toBe(datePlus(today, 7));
  expect(next.checklist!.map(({ done }) => done)).toEqual([false, false]);
});
