import { describe, expect, test } from "vitest";
import { newTaskOf } from "@/components/planner/AddTaskForm";
import { applyTaskChange, laterDraft, taskChanges, untickChanges } from "@/components/planner/planner-data";
import type { RepeatValue } from "@/components/planner/RepeatField";
import { dayText } from "@/components/planner/task-dates";
import { stillToTick, tickedByOthers } from "@/components/planner/useTasks";
import { parseQuickAdd } from "@/lib/quick-add";
import {
  applyChecklist,
  applyTaskFields,
  checklistMax,
  clashes,
  dueFirst,
  partsText,
  pastedTasks,
  type Task,
  type TaskFields,
  type TaskList,
} from "@/lib/task-types";

const today = "2026-12-24";
const task = (id: string, fields: Partial<Task> = {}): Task => ({
  id,
  listId: "list",
  title: id,
  notes: "",
  dueDate: null,
  assigneeId: null,
  assigneeIds: [],
  isComplete: false,
  repeat: null,
  ...fields,
});
const ids = (tasks: readonly Task[]) => tasks.map((each) => each.id);

describe("what is due first", () => {
  const tasks = [
    task("shelf"),
    task("bill", { dueDate: today }),
    task("later", { dueDate: "2026-12-30" }),
    task("late", { dueDate: "2026-12-20" }),
    task("too", { dueDate: today }),
  ];

  test("overdue, then today, in the list's order; the rest stays in its own", () => {
    const { due, rest } = dueFirst(tasks, today);
    expect(ids(due)).toEqual(["late", "bill", "too"]);
    expect(ids(rest)).toEqual(["shelf", "later"]);
  });
});

test("a row's date: Today, Tomorrow, else the day and its weekday", () => {
  expect(dayText(today, today)).toBe("Today");
  expect(dayText("2026-12-25", today)).toBe("Tomorrow");
  expect(dayText("2026-12-22", today)).toBe("22 Dec (Tue)");
  expect(dayText("2027-01-01", today)).toBe("1 Jan 2027 (Fri)");
});

test("lines pasted are a task each, without their bullets, numbers and boxes; one line is only pasted", () => {
  expect(pastedTasks("- Seeds\r\n* Soil\n\n3. Pots\n[ ] Gloves\n- [x] Hose")).toEqual([
    "Seeds",
    "Soil",
    "Pots",
    "Gloves",
    "Hose",
  ]);
  expect(pastedTasks("2 litres of milk\n6 eggs")).toEqual(["2 litres of milk", "6 eggs"]);
  expect(pastedTasks("Seeds")).toBeNull();
  expect(pastedTasks("\n  Seeds \n")).toBeNull();
});

describe("two people changing a task", () => {
  const was = { title: "Milk", notes: "", dueDate: null, assigneeIds: ["ana", "rui"], repeat: null, repeatRule: null };

  test("only what both changed, each their own way, is a clash", () => {
    const now = task("milk", { ...was, title: "Oat milk", notes: "Two", assigneeIds: ["rui", "ana"] });
    expect(clashes(now, { title: "Soya milk" }, was)).toEqual(["title"]);
    expect(clashes(now, { title: "Oat milk" }, was)).toEqual([]);
    expect(clashes(now, { dueDate: today }, was)).toEqual([]);
    // The same people in another order aren't a change.
    expect(clashes(now, { assigneeIds: ["ana"] }, was)).toEqual([]);
    expect(clashes(now, { title: "Soya milk", notes: "Three" }, was)).toEqual(["title", "notes"]);
    expect(partsText(["dueDate", "notes"])).toBe("The date and notes");
  });

  test("without what it was made on, nothing clashes: an older page", () => {
    expect(clashes(task("milk", { title: "Oat milk" }), { title: "Soya milk" }, {} as TaskFields)).toEqual([]);
  });

  test("what the refusal says goes on from why, and tells what was typed", () => {
    const said = (change: Parameters<NonNullable<typeof taskChanges.undone>>[0]) => taskChanges.undone!(change);
    const fields = { title: "Soya milk" };
    const change = { kind: "updateTask" as const, id: "milk", fields, today };
    expect(said({ ...change, draft: { userId: "ana", fields: {}, base: {} } })).toBe(
      "What you typed is kept in the task.",
    );
    expect(said({ ...change, was: { title: "Milk" } })).toBe("It stays as it is now.");
    expect(said(change)).toBe("Your change was undone.");
    expect(said({ kind: "renameList", id: "list", name: "Shop" })).toContain("“Shop”");
  });
});

describe("Undo of a repeating task's tick", () => {
  const bins = task("bins", { dueDate: "2026-12-21", repeat: "weekly" });
  const before: TaskList[] = [{ id: "list", name: "Home", tasks: [bins] }];
  const after = applyTaskChange(before, {
    kind: "updateTask",
    id: "bins",
    fields: { isComplete: true },
    today,
  });

  test("puts its date back, saying which date it goes over", () => {
    expect(after[0].tasks[0].dueDate).toBe("2026-12-28");
    const [undo] = untickChanges(before, [bins], after, today);
    expect(undo).toMatchObject({ fields: { dueDate: "2026-12-21" }, was: { dueDate: "2026-12-28" } });
  });

  test("leaves the date someone else has given it since", () => {
    const moved = applyTaskChange(after, { kind: "updateTask", id: "bins", fields: { dueDate: "2027-01-02" }, today });
    expect(untickChanges(before, [bins], moved, today)).toEqual([]);
  });
});

describe("a checklist", () => {
  const item = (id: string, done = false) => ({ id, title: id, done });

  test("changes an item at a time, however often each is sent", () => {
    const items = [item("tent"), item("map", true)];
    const changes = [
      { id: "tent", done: true },
      { id: "map", title: "Maps" },
      { id: "rope", title: "Rope", done: false },
    ];
    const next = applyChecklist(items, changes);
    expect(next).toEqual([
      item("tent", true),
      { id: "map", title: "Maps", done: true },
      { ...item("rope"), title: "Rope" },
    ]);
    expect(applyChecklist(next, changes)).toEqual(next);
    expect(applyChecklist(next, [{ id: "map", deleted: true }]).map(({ id }) => id)).toEqual(["tent", "rope"]);
  });

  test("a tick for one deleted meanwhile doesn't bring it back, and there is an end to it", () => {
    expect(applyChecklist([], [{ id: "tent", done: true }])).toEqual([]);
    expect(applyChecklist([], [{ id: "tent", title: "Tent" }])).toEqual([]);
    const full = Array.from({ length: checklistMax }, (_, i) => item(String(i)));
    expect(applyChecklist(full, [{ id: "more", title: "More", done: false }])).toEqual(full);
  });

  test("a repeating task comes back with it to do again, and the Undo ticks it as it was", () => {
    const clean = task("clean", { dueDate: today, repeat: "weekly", checklist: [item("sink", true), item("floor")] });
    const before: TaskList[] = [{ id: "list", name: "Home", tasks: [clean] }];
    const tick = { kind: "updateTask", id: "clean", fields: { isComplete: true }, today } as const;
    const after = applyTaskChange(before, tick);
    expect(after[0].tasks[0].checklist).toEqual([item("sink"), item("floor")]);
    const back = untickChanges(before, [clean], after, today).reduce(applyTaskChange, after);
    expect(back[0].tasks[0]).toMatchObject({ dueDate: today, checklist: clean.checklist });
    // One done for good keeps its ticks.
    const once = task("pack", { checklist: [item("tent", true)] });
    expect(applyTaskFields(once, { isComplete: true }, today).checklist).toEqual([item("tent", true)]);
  });
});

test("what someone else ticks off is found between two loads, as it was; not one's own, nor what was done already", () => {
  const lists = (tasks: Task[]): TaskList[] => [{ id: "list", name: "Home", tasks }];
  const bins = task("bins", { dueDate: "2026-12-21", repeat: "weekly" });
  const before = lists([task("milk"), task("eggs"), task("old", { isComplete: true }), bins]);
  const now = lists([
    task("milk", { isComplete: true, tickedBy: "rui" }),
    task("eggs", { isComplete: true, tickedBy: "ana" }),
    task("old", { isComplete: true, tickedBy: "rui" }),
    { ...bins, dueDate: "2026-12-28", tickedBy: "rui" },
  ]);
  expect(tickedByOthers(before, now, "ana")).toEqual([
    { ...task("milk"), tickedBy: "rui" },
    { ...bins, tickedBy: "rui" },
  ]);
  // Loaded again within the minute: nothing new.
  expect(tickedByOthers(now, now, "ana")).toEqual([]);
  expect(tickedByOthers(undefined, now, "ana")).toEqual([]);
});

describe("two people, and two saves", () => {
  const list = (...tasks: Task[]): TaskList[] => [{ id: "list", name: "Home", tasks }];

  test("a repeating task someone else ticked during the wait isn't ticked again, which would skip a turn", () => {
    const bins = task("bins", { repeat: "weekly", dueDate: today });
    const milk = task("milk", { dueDate: today });
    const ticked = new Map([
      ["bins", today],
      ["milk", today],
    ]);
    expect(ids(stillToTick(list(bins, milk, task("eggs")), ticked))).toEqual(["bins", "milk"]);
    // Theirs came in: the bins have their next date. Another day given to the milk is no reason to leave it.
    const now = list({ ...bins, dueDate: "2026-12-31" }, { ...milk, dueDate: "2026-12-25" });
    expect(ids(stillToTick(now, ticked))).toEqual(["milk"]);
    expect(stillToTick(list({ ...milk, isComplete: true }), ticked)).toEqual([]);
  });

  test("a second save refused keeps what was typed last, over the first one's draft", () => {
    const start = { title: "Paint", notes: "", dueDate: "" };
    const first = { ...start, notes: "Blue" };
    const kept = { fields: first, base: start };
    const second = { ...first, notes: "Blue, two coats", dueDate: "2026-12-26" };
    expect(laterDraft(kept, { fields: second, base: first })).toEqual({ fields: second, base: start });
    // Typed since, in the page opened again: that stays.
    const typing = { fields: { ...first, notes: "Green" }, base: start };
    expect(laterDraft(typing, { fields: second, base: first }).fields).toEqual({ ...second, notes: "Green" });
  });
});

describe("a new task, from its words and what is picked beside them", () => {
  const people = [
    { id: "me", name: "Ana Silva" },
    { id: "them", name: "Rui Costa" },
  ];
  const memberIds = people.map(({ id }) => id);
  const read = (text: string) =>
    parseQuickAdd(text, { today, userId: "me", members: people, times: false, repeats: "all" });
  const nothing = { dueDate: null, assigneeIds: null, repeat: null, notes: "" };

  test("with nothing picked, as the words say", () => {
    expect(newTaskOf(read("Bins every week tomorrow @me"), nothing, "list", memberIds)).toEqual({
      title: "Bins",
      listId: "list",
      dueDate: "2026-12-25",
      repeat: "weekly",
      repeatRule: null,
      assigneeIds: ["me"],
      notes: "",
    });
  });

  test("what is picked goes over them: a day, people, and nobody", () => {
    const picked = { ...nothing, dueDate: "2027-01-15", assigneeIds: ["them", "someone who left"] };
    expect(newTaskOf(read("Bins tomorrow @me"), picked, "list", memberIds)).toMatchObject({
      title: "Bins",
      dueDate: "2027-01-15",
      assigneeIds: ["them"],
    });
    expect(newTaskOf(read("Bins @me"), { ...nothing, assigneeIds: [] }, "list", memberIds).assigneeIds).toEqual([]);
  });

  test("so does how it repeats, or that it doesn’t, and the day the words start it on stays", () => {
    const repeating = (repeat: RepeatValue) =>
      newTaskOf(read("Bins every monday"), { ...nothing, repeat }, "list", memberIds);
    const monday = { title: "Bins", dueDate: "2026-12-28" };
    const fortnight = { every: 2, weekdays: [] };
    expect(repeating({ repeat: "weekly", repeatRule: fortnight })).toMatchObject({
      ...monday,
      repeat: "weekly",
      repeatRule: fortnight,
    });
    expect(repeating({ repeat: null, repeatRule: null })).toMatchObject({ ...monday, repeat: null, repeatRule: null });
    // As it is kept: every Monday, due on one, is every week.
    expect(repeating({ repeat: "weekly", repeatRule: { every: 1, weekdays: [1] } }).repeatRule).toBeNull();
    // It needs no day, as on a task's page.
    const daily = { repeat: "daily", repeatRule: null } as const;
    expect(newTaskOf(read("Bins"), { ...nothing, repeat: daily }, "list", memberIds)).toMatchObject({
      dueDate: null,
      repeat: "daily",
    });
  });

  test("notes go as written, without the spaces around them", () => {
    const notes = (written: string) => newTaskOf(read("Bins"), { ...nothing, notes: written }, "list", memberIds).notes;
    expect(notes("The green one\nand the blue\n")).toBe("The green one\nand the blue");
    expect(notes(" \n")).toBe("");
  });
});
