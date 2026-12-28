import { describe, expect, test } from "vitest";
import { applyTaskChange, untickChanges } from "@/components/planner/planner-data";
import { tickOf } from "@/components/shows/library";
import { lastTracker } from "@/lib/last-tracker";
import {
  airsWhen,
  changeEntry,
  completedKind,
  episodeAt,
  episodesBetween,
  formatAbout,
  hasEpisode,
  leftToWatch,
  libraryStats,
  mergeRecommendations,
  minutesOf,
  newEpisodes,
  nextEpisode,
  progressChange,
  shareWatched,
  statusChange,
  tmdbImageUrl,
  upNext,
  type LibraryItem,
  type TitleSummary,
} from "@/lib/show-types";
import {
  applyTaskFields,
  dueSections,
  dueTasks,
  moveBefore,
  newestDone,
  nextDue,
  noFilters,
  repeatDayOf,
  repeatText,
  ruleOf,
  taskFilter,
  type RepeatRule,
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
    repeatRule: null,
    movedFrom: null,
    completedAt: null,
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

test("all lists' due tasks, by when, the soonest first; done tasks, the last done first", () => {
  const today = "2026-12-14";
  const tasks = [
    newTask("later", { dueDate: "2026-12-30" }),
    newTask("late", { dueDate: "2026-12-10" }),
    newTask("no date"),
    newTask("today", { dueDate: today, assigneeIds: ["ana"] }),
    newTask("soon", { dueDate: "2026-12-15" }),
    newTask("done before", { dueDate: today, isComplete: true }),
    newTask("done first", { isComplete: true, completedAt: "2026-12-12T10:00:00.000Z" }),
    newTask("done last", { isComplete: true, completedAt: "2026-12-13T10:00:00.000Z" }),
  ];
  expect(dueSections(tasks, today).map(({ name, tasks }) => [name, tasks.map((task) => task.id)])).toEqual([
    ["Overdue", ["late"]],
    ["Today", ["today"]],
    ["Upcoming", ["soon", "later"]],
  ]);
  expect(newestDone(tasks).map((task) => task.id)).toEqual(["done last", "done first", "done before"]);
});

test("new tasks go on top, one queued by an older release at the end, and a list's Undo puts it where it was", () => {
  const lists: TaskList[] = [
    { id: "list", name: "List", tasks: [newTask("a")] },
    { id: "next", name: "Next", tasks: [] },
  ];
  const added = (
    [
      { kind: "addTask", task: newTask("b"), top: true },
      { kind: "addTask", task: newTask("c"), top: true },
      { kind: "addTask", task: newTask("old") },
    ] as const
  ).reduce<TaskList[]>(applyTaskChange, lists);
  expect(added[0].tasks.map((task) => task.id)).toEqual(["c", "b", "a", "old"]);
  const deleted = applyTaskChange(added, { kind: "deleteList", id: "list" });
  const undo = { kind: "restoreList", id: "list", list: added[0], beforeId: "next" } as const;
  expect(applyTaskChange(deleted, undo)).toEqual(added);
  expect(applyTaskChange(added, undo)).toEqual(added);
  expect(applyTaskChange(deleted, { ...undo, beforeId: "gone" }).map((list) => list.id)).toEqual(["next", "list"]);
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
    expect(nextDue({ repeat: "weekly", dueDate: "2026-11-09" }, "2026-11-09")).toBe("2026-11-16");
    // Done a day late: still due on Mondays.
    expect(nextDue({ repeat: "weekly", dueDate: "2026-11-09" }, "2026-11-10")).toBe("2026-11-16");
    // Weeks late: the next Monday to come.
    expect(nextDue({ repeat: "weekly", dueDate: "2026-10-05" }, "2026-11-10")).toBe("2026-11-16");
    expect(nextDue({ repeat: "daily", dueDate: null }, "2026-11-10")).toBe("2026-11-11");
    expect(nextDue({ repeat: "yearly", dueDate: "2026-02-14" }, "2026-02-14")).toBe("2027-02-14");
  });

  test("every so many, on weekdays and on chosen days", () => {
    const weekly = (rule: RepeatRule, dueDate: string, today: string, movedFrom?: string) =>
      nextDue({ repeat: "weekly", repeatRule: rule, dueDate, movedFrom }, today);
    // 9 November 2026 is a Monday.
    const fortnight = { every: 2, weekdays: [] };
    expect(weekly(fortnight, "2026-11-09", "2026-11-09")).toBe("2026-11-23");
    // Late, it stays in its weeks.
    expect(weekly(fortnight, "2026-11-09", "2026-11-24")).toBe("2026-12-07");
    const work = { every: 1, weekdays: [1, 2, 3, 4, 5] };
    expect(weekly(work, "2026-11-12", "2026-11-12")).toBe("2026-11-13");
    expect(weekly(work, "2026-11-13", "2026-11-13")).toBe("2026-11-16");
    const both = { every: 2, weekdays: [1, 4, 0] };
    expect(weekly(both, "2026-11-09", "2026-11-09")).toBe("2026-11-12");
    expect(weekly(both, "2026-11-12", "2026-11-12")).toBe("2026-11-15");
    expect(weekly(both, "2026-11-15", "2026-11-15")).toBe("2026-11-23");
    expect(
      nextDue({ repeat: "daily", repeatRule: { every: 3, weekdays: [] }, dueDate: "2026-11-09" }, "2026-11-13"),
    ).toBe("2026-11-15");
    expect(
      nextDue(
        { repeat: "monthly", repeatRule: { every: 3, weekdays: [] }, dueDate: "2026-11-30", repeatDay: 31 },
        "2026-11-30",
      ),
    ).toBe("2027-02-28");
  });

  test("moved on its own, an occurrence leaves the next ones on their day, and is never due twice", () => {
    const bins = newTask("bins", { dueDate: "2026-11-09", repeat: "weekly" });
    const moved = applyTaskFields(bins, { dueDate: "2026-11-10", movedFrom: "2026-11-09" }, "2026-11-09");
    expect(applyTaskFields(moved, { isComplete: true }, "2026-11-10")).toMatchObject({
      dueDate: "2026-11-16",
      movedFrom: null,
    });
    // Every day, moved to tomorrow and done today: tomorrow's is done, the next is the day after.
    const pill = newTask("pill", { dueDate: "2026-11-10", movedFrom: "2026-11-09", repeat: "daily" });
    expect(applyTaskFields(pill, { isComplete: true }, "2026-11-09").dueDate).toBe("2026-11-11");
    // The rent's day of the month stays too.
    const rent = newTask("rent", { dueDate: "2027-01-31", repeat: "monthly", repeatDay: 31 });
    const late = applyTaskFields(rent, { dueDate: "2027-02-01", movedFrom: "2027-01-31" }, "2027-01-31");
    expect(late.repeatDay).toBe(31);
    expect(applyTaskFields(late, { isComplete: true }, "2027-02-01").dueDate).toBe("2027-02-28");
    // A new date in its form is the series', and moving it back is no move.
    expect(applyTaskFields(moved, { dueDate: "2026-11-11" }, "2026-11-09").movedFrom).toBeNull();
    expect(
      applyTaskFields(moved, { dueDate: "2026-11-09", movedFrom: "2026-11-09" }, "2026-11-09").movedFrom,
    ).toBeNull();
  });

  test("a repeat in words, and one that says no more than every week is just that", () => {
    expect(repeatText("weekly")).toBe("Every week");
    expect(repeatText("weekly", { every: 2, weekdays: [] })).toBe("Every 2 weeks");
    expect(repeatText("weekly", { every: 1, weekdays: [1, 2, 3, 4, 5] })).toBe("On weekdays");
    expect(repeatText("weekly", { every: 1, weekdays: [1, 4] })).toBe("Every Mon and Thu");
    expect(repeatText("weekly", { every: 2, weekdays: [1, 3, 5] })).toBe("Every 2 weeks on Mon, Wed and Fri");
    expect(repeatText("weekly", { every: 1, weekdays: [4] })).toBe("Every Thursday");
    expect(repeatText("monthly", { every: 3, weekdays: [] })).toBe("Every 3 months");
    expect(ruleOf("weekly", { every: 1, weekdays: [1] }, "2026-11-09")).toBeNull();
    expect(ruleOf("weekly", { every: 1, weekdays: [0, 4] }, null)).toEqual({ every: 1, weekdays: [4, 0] });
    expect(ruleOf("monthly", { every: 2, weekdays: [1] }, null)).toEqual({ every: 2, weekdays: [] });
  });

  test("a month on from the 31st is the end of a shorter month", () => {
    expect(nextDue({ repeat: "monthly", dueDate: "2026-01-31" }, "2026-01-31")).toBe("2026-02-28");
    expect(nextDue({ repeat: "monthly", dueDate: "2028-01-31" }, "2028-01-31")).toBe("2028-02-29");
    expect(nextDue({ repeat: "yearly", dueDate: "2028-02-29" }, "2028-02-29")).toBe("2029-02-28");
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
      repeatRule: null,
      movedFrom: null,
      ...fields,
    });
    const tick = (task: Task) => applyTaskFields(task, { isComplete: true }, task.dueDate!);
    const february = tick(rent({}));
    expect(february).toMatchObject({ dueDate: "2027-02-28", repeatDay: 31 });
    const march = tick(february);
    expect(march).toMatchObject({ dueDate: "2027-03-31", repeatDay: 31 });
    expect(tick(march).dueDate).toBe("2027-04-30");
    expect(nextDue({ repeat: "yearly", dueDate: "2029-02-28", repeatDay: 29 }, "2029-02-28")).toBe("2030-02-28");
    expect(nextDue({ repeat: "yearly", dueDate: "2031-02-28", repeatDay: 29 }, "2031-02-28")).toBe("2032-02-29");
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

  // Season 2: five episodes out, the sixth on 8 January, the seventh with no day yet.
  const onAir = {
    episodesPerSeason: [10, 7],
    upcoming: [
      { season: 2, episode: 6, airDate: "2027-01-08" },
      { season: 2, episode: 7, airDate: null },
    ],
  };

  test("an episode is ready once it has aired, and until then says when it does", () => {
    const after = (season: number, episode: number, day: string) => upNext(onAir, { season, episode }, day);
    expect(after(2, 4, "2026-12-23")).toEqual({ episode: { season: 2, episode: 5 }, ready: true, airDate: null });
    expect(after(2, 5, "2026-12-23")).toEqual({
      episode: { season: 2, episode: 6 },
      ready: false,
      airDate: "2027-01-08",
    });
    // The copy is from before it aired: the day passing is enough.
    expect(after(2, 5, "2027-01-08")?.ready).toBe(true);
    expect(after(2, 6, "2027-01-08")).toMatchObject({ ready: false, airDate: null });
    expect(after(2, 7, "2027-01-08")).toBeNull();
    // A copy from before upcoming was kept: as it was.
    expect(upNext({ episodesPerSeason: [10] }, null)).toMatchObject({ ready: true });
    // The next season announced, and not out.
    const announced = { episodesPerSeason: [10], upcoming: [{ season: 2, episode: 1, airDate: "2027-03-01" }] };
    expect(upNext(announced, { season: 1, episode: 10 }, "2026-12-23")).toMatchObject({
      episode: { season: 2, episode: 1 },
      ready: false,
    });

    expect(airsWhen("2027-01-08", "2027-01-07")).toBe("tomorrow");
    expect(airsWhen("2027-01-08", "2027-01-02")).toBe("on Friday 8 January");
    expect(airsWhen("2027-01-08", "2026-12-23")).toBe("on Friday 8 January 2027");
  });

  test("the card's tick is the next episode out, none while it waits, and Completed after the last", () => {
    const watching = (
      episodesPerSeason: number[],
      season: number | null,
      episode: number | null,
      upcoming = [] as never[],
    ) =>
      item({
        type: "tv",
        title: "Harbor Lights",
        episodesPerSeason,
        upcoming,
        library: { id: "e", status: "watching", currentSeason: season, currentEpisode: episode, isFavourite: false },
      });
    expect(tickOf(watching([10, 8], 1, 10))).toMatchObject({
      label: "S2 E1",
      button: "Mark S2 E1 of Harbor Lights as watched",
      fields: { currentSeason: 2, currentEpisode: 1 },
    });
    expect(tickOf(watching([10, 8], 2, 8))).toMatchObject({ fields: { status: "completed" } });
    // The last one: it completes the show too, which the Undo's message says.
    expect(tickOf(watching([10, 8], 2, 7))).toMatchObject({
      label: "S2 E8",
      fields: { status: "completed", currentSeason: 2, currentEpisode: 8 },
      done: "Completed “Harbor Lights”",
    });
    const waiting = { season: 2, episode: 8, airDate: "2999-01-01" } as never;
    expect(tickOf(watching([10, 8], 2, 7, [waiting]))).toBeNull();
    // TMDB lists no episodes, a movie, not being watched: nothing to tick.
    expect(tickOf(watching([], null, null))).toBeNull();
    expect(tickOf(item({ type: "movie" }))).toBeNull();
  });

  test("the last episode completes a show; not while its season goes on, but with the next season still to come", () => {
    const show = (status: LibraryItem["library"]["status"], upcoming: LibraryItem["upcoming"] = []) =>
      item({
        type: "tv",
        episodesPerSeason: [10, 8],
        upcoming,
        library: { id: "e", status, currentSeason: 1, currentEpisode: 3, isFavourite: false },
      });
    const last = { season: 2, episode: 8 };
    const progress = { currentSeason: 2, currentEpisode: 8 };
    expect(progressChange(show("watching"), last)).toEqual({ status: "completed", ...progress });
    // Straight to the end from the season list, not started or stopped before.
    expect(progressChange(show("planned"), last)).toEqual({ status: "completed", ...progress });
    expect(progressChange(show("stopped"), last)).toEqual({ status: "completed", ...progress });
    expect(progressChange(show("planned"), { season: 1, episode: 1 })).toMatchObject({ status: "watching" });
    expect(progressChange(show("watching"), { season: 2, episode: 7 })).not.toHaveProperty("status");
    expect(progressChange(show("watching"), null)).toEqual({ currentSeason: null, currentEpisode: null });
    // The finale is out next week, or the next season is.
    const finale = show("watching", [{ season: 2, episode: 8, airDate: "2999-01-01" }]);
    expect(progressChange(finale, { season: 2, episode: 7 })).not.toHaveProperty("status");
    const renewed = show("watching", [{ season: 3, episode: 1, airDate: "2999-01-01" }]);
    expect(progressChange(renewed, last)).toMatchObject({ status: "completed" });
    // More came out before it was saved: only what was watched counts as watched.
    const entry = changeEntry(
      { ...show("watching"), episodesPerSeason: [10, 8, 6] },
      { status: "completed", ...progress },
    );
    expect(entry).toMatchObject({ status: "completed", completedEpisodes: 18 });
  });

  test("a completed show has ended, or has more to come; a movie, and one not known yet, neither", () => {
    const kind = (fields: Partial<LibraryItem>, status: LibraryItem["library"]["status"] = "completed") =>
      completedKind(
        item({
          type: "tv",
          library: { id: "e", status, currentSeason: null, currentEpisode: null, isFavourite: false },
          ...fields,
        }),
        "2026-12-23",
      );
    expect(kind({ ended: true })).toBe("ended");
    expect(kind({ ended: false })).toBe("more");
    expect(kind({ ended: null })).toBeNull();
    expect(kind({})).toBeNull();
    // Its next season has a date, whatever else is known.
    expect(kind({ upcoming: [{ season: 3, episode: 1, airDate: "2027-01-08" }] })).toBe("more");
    expect(kind({ ended: true }, "watching")).toBeNull();
    expect(kind({ type: "movie", ended: null })).toBeNull();
  });

  test("the nth episode of a show, over its empty seasons", () => {
    expect(episodeAt([10, 0, 8], 0)).toBeNull();
    expect(episodeAt([10, 0, 8], 10)).toEqual({ season: 1, episode: 10 });
    expect(episodeAt([10, 0, 8], 11)).toEqual({ season: 3, episode: 1 });
    expect(episodeAt([10, 0, 8], 99)).toEqual({ season: 3, episode: 8 });
  });

  test("a change on screen is what the server makes of it: a finish date only while completed", () => {
    const library = { id: "e", status: "watching", currentSeason: 2, currentEpisode: 5, isFavourite: false } as const;
    const show = item({ type: "tv", episodesPerSeason: [10, 7], library });
    const completed = changeEntry(show, { status: "completed", finishedOn: "2026-12-23" });
    expect(completed).toMatchObject({ status: "completed", finishedOn: "2026-12-23", completedEpisodes: null });
    // Completed with more to come: what is out is what was watched.
    const more = { ...show, upcoming: [{ season: 2, episode: 6, airDate: "2999-01-01" }] };
    expect(changeEntry(more, { status: "completed" }).completedEpisodes).toBe(15);
    const stopped = changeEntry({ ...show, library: completed }, { status: "stopped" });
    expect(stopped).toMatchObject({ status: "stopped", finishedOn: null, currentSeason: 2 });
    expect(changeEntry(show, { currentSeason: 2, currentEpisode: 6, watchedOn: "2026-12-23" })).not.toHaveProperty(
      "watchedOn",
    );
  });

  test("time watched is each episode's own length, and the usual one where TMDB has none", () => {
    // TMDB's typical length is the double-length finale's.
    const show = {
      episodeRuntime: 90,
      episodeRuntimes: [
        [22, 24, null],
        [22, 90],
      ],
    };
    expect(minutesOf(show, 2)).toBe(46);
    expect(minutesOf(show, 5)).toBe(22 + 24 + 22 + 22 + 90);
    expect(minutesOf({ episodeRuntime: 45, episodeRuntimes: null }, 3)).toBe(135);
    expect(minutesOf({ episodeRuntime: null }, 3)).toBe(0);
  });

  test("home's Trackers opens the part last open, and only one of its own", () => {
    expect(["/books", "/shows", "/movies"].map(lastTracker)).toEqual(["/books", "/shows", "/movies"]);
    expect([undefined, "", "https://example.com", "/admin"].map(lastTracker)).toEqual(Array(4).fill("/movies"));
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
    // Each says the title of the user's it is there for: the one whose list has it highest.
    const because = ["Because you liked Dark", "Because you watched Lost"];
    const said = mergeRecommendations([listed(1, 2, 3, 4), listed(3, 5)], new Set([4]), 50, 10, because);
    expect(said.map((t) => t.note)).toEqual([because[1], because[0], because[0], because[1]]);
  });

  test("what is left of the season being watched, of what is out, and about how long it is", () => {
    const on = "2026-12-23";
    const show = (episode: number, fields: Partial<LibraryItem> = {}) => ({
      type: "tv" as const,
      episodesPerSeason: [10, 8],
      episodeRuntime: 45,
      library: { status: "watching", currentSeason: 1, currentEpisode: episode } as LibraryItem["library"],
      ...fields,
    });
    expect(leftToWatch(show(7), on)).toEqual({ episodes: 3, season: 1, minutes: 135 });
    // At a season's end, it is of the next one.
    expect(leftToWatch(show(10), on)).toEqual({ episodes: 8, season: 2, minutes: 360 });
    // One season only: not which; no usual length: not how long.
    expect(leftToWatch(show(7, { episodesPerSeason: [10], episodeRuntime: null }), on)).toEqual({
      episodes: 3,
      season: null,
      minutes: null,
    });
    // Not what hasn't aired; and nothing left, or a movie, has none.
    const airing = [{ season: 1, episode: 9, airDate: "2026-12-30" }];
    expect(leftToWatch(show(7, { episodesPerSeason: [10], upcoming: airing }), on)).toMatchObject({ episodes: 1 });
    expect(leftToWatch(show(8, { episodesPerSeason: [10], upcoming: airing }), on)).toBeNull();
    expect(leftToWatch(show(10, { episodesPerSeason: [10] }), on)).toBeNull();
    expect(leftToWatch({ ...show(1), type: "movie" }, on)).toBeNull();
  });

  test("how far one episode is from another, over seasons and back", () => {
    const seasons = [10, 8];
    expect(episodesBetween(seasons, null, { season: 1, episode: 2 })).toBe(2);
    expect(episodesBetween(seasons, { season: 1, episode: 9 }, { season: 2, episode: 1 })).toBe(2);
    expect(episodesBetween(seasons, { season: 2, episode: 1 }, { season: 1, episode: 10 })).toBe(-1);
  });

  test("lengths are rounded as one would say them", () => {
    expect([2, 43, 88, 136, 325].map(formatAbout)).toEqual(["5m", "45m", "1h 30m", "2h 20m", "5h"]);
  });
});
