import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { getPool } from "../lib/db";
import { createGroup, inGroup } from "../lib/groups";
import { plannerVersion } from "../lib/planner-version";
import { taskCreate, taskPatch } from "../lib/schemas";
import {
  addTask,
  createList,
  deleteList,
  forgetDeletedLists,
  readDeletedLists,
  readLists,
  restoreList,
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
