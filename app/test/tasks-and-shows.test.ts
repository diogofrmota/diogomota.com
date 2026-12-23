import { describe, expect, test } from "vitest";
import { applyTaskChange, untickChanges } from "@/components/shared/shared-data";
import {
  hasEpisode,
  libraryStats,
  mergeRecommendations,
  newEpisodes,
  nextEpisode,
  shareWatched,
  statusChange,
  tmdbImageUrl,
  type LibraryItem,
  type TitleSummary,
} from "@/lib/show-types";
import {
  applyTaskFields,
  dueTasks,
  moveBefore,
  nextDue,
  noFilters,
  repeatDayOf,
  taskFilter,
  type Task,
  type TaskFilters,
  type TaskList,
} from "@/lib/task-types";

test("due tasks: open, today's or before, the user's or nobody's", () => {
  const task = (dueDate: string | null, assigneeIds: string[] = [], isComplete = false) =>
    ({ dueDate, assigneeIds, isComplete }) as Task;
  const today = "2026-12-22";
  const others = [task(null), task("2026-12-23"), task(today, ["rita"]), task("2026-12-01", [], true)];
  expect(dueTasks(others, "me", today)).toEqual({ count: 0, overdue: false });
  expect(dueTasks([...others, task(today), task(today, ["rita", "me"])], "me", today)).toEqual({
    count: 2,
    overdue: false,
  });
  expect(dueTasks([task(today), task("2026-12-21", ["me"])], "me", today)).toEqual({ count: 2, overdue: true });
});

test("Clear done takes the done tasks it was given, not one unticked or ticked meanwhile", () => {
  const task = (id: string, isComplete: boolean) => ({ id, isComplete }) as Task;
  const lists = [{ id: "shop", name: "Shop", tasks: [task("a", true), task("b", false), task("c", true)] }];
  const [cleared] = applyTaskChange(lists, { kind: "clearTasks", ids: ["a", "b"] });
  expect(cleared.tasks.map((each) => each.id)).toEqual(["b", "c"]);
});

test("Undo puts tasks ticked off back in their places, a repeating one with its due date", () => {
  const day = "2026-12-22";
  const task = (id: string, fields: Partial<Task> = {}): Task => ({
    id,
    listId: "shop",
    title: id,
    notes: "",
    dueDate: null,
    assigneeId: null,
    assigneeIds: [],
    isComplete: false,
    repeat: null,
    ...fields,
  });
  const rent = task("rent", { dueDate: "2027-01-01", repeat: "monthly", repeatDay: 1 });
  const before: TaskList[] = [
    { id: "shop", name: "Shop", tasks: [task("a"), task("b"), task("old", { isComplete: true }), task("c"), rent] },
  ];
  const ticked = [task("a"), task("b"), rent];
  const tick = (lists: TaskList[]) =>
    ticked.reduce(
      (now, { id }) => applyTaskChange(now, { kind: "updateTask", id, fields: { isComplete: true }, today: day }),
      lists,
    );
  const after = tick(before);
  expect(after[0].tasks.at(-1)?.dueDate).toBe("2027-02-01");
  expect(untickChanges(before, ticked, after, day).reduce(applyTaskChange, after)).toEqual(before);

  // The one after them deleted meanwhile, and one added: before the next still here.
  const changed = applyTaskChange(applyTaskChange(after, { kind: "deleteTask", id: "old" }), {
    kind: "addTask",
    task: task("new"),
  });
  const undone = untickChanges(before, ticked, changed, day).reduce(applyTaskChange, changed);
  expect(undone[0].tasks.map((t) => t.id)).toEqual(["a", "b", "c", "rent", "new"]);
  // Nothing to do for what has gone, or was put back already.
  expect(untickChanges(before, ticked, before, day)).toEqual([]);
  expect(untickChanges(before, ticked, [], day)).toEqual([]);
});

test("task assignment handles several people, clearing everyone, and a queued single assignee", () => {
  const task: Task = {
    id: "task",
    listId: "list",
    title: "Trip",
    notes: "",
    dueDate: null,
    assigneeId: "ana",
    assigneeIds: ["ana"],
    isComplete: false,
    repeat: null,
  };
  const shared = applyTaskFields(task, { assigneeIds: ["ana", "diogo", "ana"] }, "2026-11-13");
  expect(shared.assigneeIds).toEqual(["ana", "diogo"]);
  expect(applyTaskFields(shared, { assigneeIds: [] }, "2026-11-13")).toMatchObject({
    assigneeId: null,
    assigneeIds: [],
  });
  // A change queued offline by an older release names one assignee.
  expect(applyTaskFields(shared, { assigneeId: "diogo" }, "2026-11-13").assigneeIds).toEqual(["diogo"]);
});

test("a task added offline by an older release, without assigneeIds, shows as for nobody", () => {
  const queued = { id: "task", listId: "list", title: "Milk", notes: "", dueDate: null, assigneeId: null };
  const task = { ...queued, isComplete: false, repeat: null } as Task;
  const [list] = applyTaskChange([{ id: "list", name: "Groceries", tasks: [] }], { kind: "addTask", task });
  expect(list.tasks[0].assigneeIds).toEqual([]);
});

const newTask = (id: string, fields: Partial<Task> = {}): Task => ({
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

test("a task moved to another list goes before the one it was dropped on, else at the end", () => {
  const lists: TaskList[] = [
    { id: "home", name: "Home", tasks: [newTask("a", { listId: "home" }), newTask("b", { listId: "home" })] },
    { id: "shop", name: "Shop", tasks: [newTask("c", { listId: "shop" }), newTask("d", { listId: "shop" })] },
  ];
  const order = (shown: TaskList[]) => shown.map((list) => list.tasks.map((task) => task.id).join(""));
  const moved = applyTaskChange(lists, { kind: "moveTaskTo", id: "a", listId: "shop", beforeId: "d" });
  expect(order(moved)).toEqual(["b", "cad"]);
  expect(moved[1].tasks[1].listId).toBe("shop");
  // At the end: to no task, from an older release (none given), or before one gone meanwhile.
  for (const beforeId of [null, undefined, "gone"])
    expect(order(applyTaskChange(lists, { kind: "moveTaskTo", id: "a", listId: "shop", beforeId }))).toEqual([
      "b",
      "cda",
    ]);
});

test("the board's filters: words in titles and notes, who it's for, and when it's due", () => {
  const today = "2026-12-14"; // A Monday: the week runs to Sunday the 20th.
  const tasks = [
    newTask("overdue", { title: "Buy café", dueDate: "2026-12-13", assigneeIds: ["ana"] }),
    newTask("today", { title: "Call", notes: "About the CAFE", dueDate: today }),
    newTask("sunday", { title: "Plan the trip", dueDate: "2026-12-20", assigneeIds: ["ana", "diogo"] }),
    newTask("next week", { title: "Paint", dueDate: "2026-12-21" }),
    newTask("no date", { title: "Read", assigneeIds: ["diogo"] }),
    newTask("done", { title: "Old", dueDate: "2026-12-01", isComplete: true }),
  ];
  const shown = (filters: Partial<TaskFilters>) => {
    const filter = taskFilter({ ...noFilters, ...filters }, today);
    return tasks.filter((task) => !filter || filter(task)).map((task) => task.id);
  };
  expect(taskFilter(noFilters, today)).toBeNull();
  expect(taskFilter({ ...noFilters, search: "  " }, today)).toBeNull();
  expect(shown({ search: "cafe" })).toEqual(["overdue", "today"]);
  expect(shown({ who: "ana" })).toEqual(["overdue", "sunday"]);
  expect(shown({ who: "nobody" })).toEqual(["today", "next week", "done"]);
  expect(shown({ when: "overdue" })).toEqual(["overdue"]);
  expect(shown({ when: "today" })).toEqual(["today"]);
  expect(shown({ when: "week" })).toEqual(["today", "sunday"]);
  expect(shown({ when: "none" })).toEqual(["no date"]);
  expect(shown({ search: "CAFÉ", who: "nobody" })).toEqual(["today"]);
});

describe("repeating tasks", () => {
  test("the next due date is a period after the last, skipping the ones already past", () => {
    expect(nextDue("weekly", "2026-11-09", "2026-11-09")).toBe("2026-11-16");
    // Done a day late: still due on Mondays.
    expect(nextDue("weekly", "2026-11-09", "2026-11-10")).toBe("2026-11-16");
    // Weeks late: the next Monday to come.
    expect(nextDue("weekly", "2026-10-05", "2026-11-10")).toBe("2026-11-16");
    expect(nextDue("daily", null, "2026-11-10")).toBe("2026-11-11");
    expect(nextDue("yearly", "2026-02-14", "2026-02-14")).toBe("2027-02-14");
  });

  test("a month on from the 31st is the end of a shorter month", () => {
    expect(nextDue("monthly", "2026-01-31", "2026-01-31")).toBe("2026-02-28");
    expect(nextDue("monthly", "2028-01-31", "2028-01-31")).toBe("2028-02-29");
    expect(nextDue("yearly", "2028-02-29", "2028-02-29")).toBe("2029-02-28");
  });

  test("every month on the 31st comes back to the 31st after a shorter month, and Undo keeps it", () => {
    const rent = (fields: Partial<Task>): Task => ({
      id: "rent",
      listId: "home",
      title: "Rent",
      notes: "",
      dueDate: "2027-01-31",
      assigneeId: null,
      assigneeIds: [],
      isComplete: false,
      repeat: "monthly",
      repeatDay: 31,
      ...fields,
    });
    const tick = (task: Task) => applyTaskFields(task, { isComplete: true }, task.dueDate!);
    const february = tick(rent({}));
    expect(february).toMatchObject({ dueDate: "2027-02-28", repeatDay: 31 });
    const march = tick(february);
    expect(march).toMatchObject({ dueDate: "2027-03-31", repeatDay: 31 });
    expect(tick(march).dueDate).toBe("2027-04-30");
    expect(nextDue("yearly", "2029-02-28", "2029-02-28", 29)).toBe("2030-02-28");
    expect(nextDue("yearly", "2031-02-28", "2031-02-28", 29)).toBe("2032-02-29");
    // From before it was kept, or left behind by a date changed since (an older release's): the due date's day.
    expect(tick(rent({ dueDate: "2027-02-28", repeatDay: null })).dueDate).toBe("2027-03-28");
    // One from before the day was kept has it from its next tick on.
    expect(tick(rent({ dueDate: "2027-01-31", repeatDay: null }))).toMatchObject({
      dueDate: "2027-02-28",
      repeatDay: 31,
    });
    expect(tick(rent({ dueDate: "2027-02-10", repeatDay: 31 })).dueDate).toBe("2027-03-10");
    // Undo of the tick in February.
    const lists = (task: Task): TaskList[] => [{ id: "home", name: "Home", tasks: [task] }];
    const undone = untickChanges(lists(february), [february], lists(march), "2027-02-28");
    expect(undone.reduce(applyTaskChange, lists(march))).toEqual(lists(february));
    // Chosen: the new date's day, unless the one it had is that one in this month; none for a weekly task.
    expect(applyTaskFields(rent({}), { dueDate: "2027-02-15" }, "2027-01-01").repeatDay).toBe(15);
    expect(applyTaskFields(rent({}), { dueDate: "2027-02-28" }, "2027-01-01").repeatDay).toBe(31);
    expect(applyTaskFields(rent({}), { repeat: "weekly" }, "2027-01-01").repeatDay).toBeNull();
    expect(applyTaskFields(rent({ repeatDay: null }), { title: "The rent" }, "2027-01-01").repeatDay).toBeNull();
    expect(repeatDayOf("monthly", null)).toBeNull();
  });

  test("ticking off a repeating task brings it back, due again; other tasks just tick", () => {
    const task: Task = {
      id: "t",
      listId: "l",
      title: "Bins",
      notes: "",
      dueDate: "2026-11-09",
      assigneeId: null,
      assigneeIds: [],
      isComplete: false,
      repeat: "weekly",
    };
    expect(applyTaskFields(task, { isComplete: true }, "2026-11-09")).toMatchObject({
      isComplete: false,
      dueDate: "2026-11-16",
    });
    expect(applyTaskFields({ ...task, repeat: null }, { isComplete: true }, "2026-11-09")).toMatchObject({
      isComplete: true,
      dueDate: "2026-11-09",
    });
    // Changing anything else leaves the date alone.
    expect(applyTaskFields(task, { title: "Bins out" }, "2026-11-09").dueDate).toBe("2026-11-09");
  });

  test("moving puts an item before another, or at the end; null when either is gone", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(moveBefore(items, "c", "a")?.map((i) => i.id)).toEqual(["c", "a", "b"]);
    expect(moveBefore(items, "a", null)?.map((i) => i.id)).toEqual(["b", "c", "a"]);
    expect(moveBefore(items, "x", null)).toBeNull();
    expect(moveBefore(items, "a", "x")).toBeNull();
  });
});

describe("the Shows library", () => {
  const item = (fields: Partial<LibraryItem> & Pick<LibraryItem, "type">): LibraryItem => ({
    tmdbId: 1,
    title: "T",
    year: 2020,
    posterPath: null,
    rating: null,
    runtime: null,
    episodeRuntime: null,
    episodesPerSeason: null,
    library: { id: "e", status: "planned", currentSeason: null, currentEpisode: null, isFavourite: false },
    ...fields,
  });

  test("a completed show's new episodes aren't watched: they're said, and watching goes on from the last one", () => {
    const show = (episodesPerSeason: number[], completedEpisodes: number | null) =>
      item({
        type: "tv",
        episodeRuntime: 10,
        episodesPerSeason,
        library: {
          id: "1",
          status: "completed",
          currentSeason: null,
          currentEpisode: null,
          isFavourite: false,
          completedEpisodes,
        },
      });
    expect(newEpisodes(show([10, 8], null))).toBeNull();
    expect(newEpisodes(show([10, 8], 18))).toBeNull();
    const out = show([10, 8, 6], 18);
    expect(newEpisodes(out)).toEqual({
      count: 6,
      next: { season: 3, episode: 1 },
      watched: { season: 2, episode: 8 },
      label: "Season 3 is out",
    });
    expect(newEpisodes(show([10, 8], 17))?.label).toBe("1 new episode");
    expect(libraryStats([out]).episodesWatched).toBe(18);
    expect(shareWatched(out)).toBe(18 / 24);
    expect(shareWatched(show([10, 8], null))).toBe(1);
    expect(statusChange(out, "watching")).toEqual({ status: "watching", currentSeason: 2, currentEpisode: 8 });
    expect(statusChange(out, "planned")).toEqual({ status: "planned" });
  });

  test("stats count episodes up to the current one, completed shows whole, and completed movies", () => {
    const stats = libraryStats([
      item({
        type: "tv",
        episodeRuntime: 50,
        episodesPerSeason: [10, 8],
        library: { id: "1", status: "watching", currentSeason: 2, currentEpisode: 5, isFavourite: false },
      }),
      item({
        type: "tv",
        episodeRuntime: 30,
        episodesPerSeason: [6],
        library: { id: "2", status: "completed", currentSeason: null, currentEpisode: null, isFavourite: false },
      }),
      item({
        type: "movie",
        runtime: 120,
        library: { id: "3", status: "completed", currentSeason: null, currentEpisode: null, isFavourite: false },
      }),
      // Planned: nothing, whatever progress it has from before.
      item({
        type: "tv",
        episodeRuntime: 60,
        episodesPerSeason: [10],
        library: { id: "4", status: "planned", currentSeason: 1, currentEpisode: 3, isFavourite: false },
      }),
    ]);
    expect(stats).toEqual({
      tvCompleted: 1,
      moviesCompleted: 1,
      episodesWatched: 21,
      minutesWatched: 15 * 50 + 6 * 30 + 120,
    });
  });

  test("the next episode moves on to the next season, skipping empty ones, and ends after the last", () => {
    expect(nextEpisode([10, 8], null)).toEqual({ season: 1, episode: 1 });
    expect(nextEpisode([10, 0, 8], { season: 1, episode: 10 })).toEqual({ season: 3, episode: 1 });
    expect(nextEpisode([10, 8], { season: 2, episode: 8 })).toBeNull();
    expect(hasEpisode([10, 8], { season: 2, episode: 9 })).toBe(false);
    expect(hasEpisode([10, 8], { season: 1, episode: 10 })).toBe(true);
  });

  test("posters come in TMDB's closest width, at most 780", () => {
    expect(tmdbImageUrl("/a.jpg", 300)).toBe("https://image.tmdb.org/t/p/w342/a.jpg");
    expect(tmdbImageUrl("/a.jpg", 4000)).toBe("https://image.tmdb.org/t/p/w780/a.jpg");
  });

  test("For You ranks titles in several lists, or near their top, first, without the ones left out", () => {
    const title = (tmdbId: number, rating = 7): TitleSummary => ({
      type: "tv",
      tmdbId,
      title: `T${tmdbId}`,
      year: 2020,
      posterPath: null,
      rating,
    });
    const listed = (...ids: number[]) => ids.map((id) => ({ title: title(id), votes: 100 }));
    const merged = mergeRecommendations([listed(1, 2, 3, 4), listed(3, 5)], new Set([4]), 50, 10);
    // 3: 0.6 + 1, 1: 1, 2: 0.8, 5: 0.67.
    expect(merged.map((t) => t.tmdbId)).toEqual([3, 1, 2, 5]);
    // Too few votes: out.
    expect(mergeRecommendations([[{ title: title(9), votes: 10 }]], new Set(), 50, 10)).toEqual([]);
  });
});
