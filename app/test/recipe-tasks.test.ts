import { expect, test } from "vitest";
import { stillAsSent } from "@/lib/recipe-tasks";
import type { Task, TaskList } from "@/lib/task-types";

const sent = [
  { id: "a", title: "2 eggs", notes: "" },
  { id: "b", title: "200 g flour", notes: "" },
];
const lists = (change: Partial<Task> = {}, listId = "l") =>
  [
    {
      id: listId,
      name: "Shopping",
      tasks: sent.map((task) => ({
        ...task,
        listId,
        dueDate: null,
        assigneeId: null,
        assigneeIds: [],
        isComplete: false,
        repeat: null,
        ...(task.id === "a" ? change : {}),
      })),
    },
  ] as unknown as TaskList[];

test("Undo takes off the ingredients that are as they were sent", () => {
  expect(stillAsSent(lists(), "l", sent)).toEqual(["a", "b"]);
});

test("and leaves one that somebody has edited, ticked, planned, taken on or moved", () => {
  for (const change of [
    { title: "12 eggs" },
    { notes: "Free range" },
    { isComplete: true },
    { dueDate: "2026-12-24" },
    { assigneeIds: ["rui"] },
    { repeat: "weekly" as const },
  ])
    expect(stillAsSent(lists(change), "l", sent), JSON.stringify(change)).toEqual(["b"]);
  expect(stillAsSent(lists({}, "another"), "l", sent)).toEqual([]);
});
