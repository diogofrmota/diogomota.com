import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { getPool } from "../lib/db";
import { createGroup, inGroup } from "../lib/groups";
import { addTask, clearTasks, createList, deleteTask, moveList, moveTask, readLists, updateTask } from "../lib/tasks";
import { createEvent, getEvent, updateEvent } from "../lib/events";
import { followBenfica, readBenficaImport, syncDueImports, unfollowBenfica } from "../lib/calendar-imports";
import type { BenficaMatch } from "../lib/football-types";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
afterAll(() => getPool().end());
type GroupChange = Parameters<typeof inGroup>[1];
async function fixture() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  const group = await createGroup(id);
  const list = await inGroup(id, (db, s) => createList(db, s, id, { name: "Concurrency" }));
  const task = await inGroup(id, (db, s) =>
    addTask(db, s, id, list.id, {
      title: "Original",
      notes: "",
      dueDate: "2026-11-18",
      assigneeId: null,
      isComplete: false,
      repeat: "daily",
    }),
  );
  return { id, group, task };
}

it("moves a task to another list before a given task there, or to its end when that one isn't there", async () => {
  const { id, task: elsewhere } = await fixture();
  const [home, shop] = await inGroup(id, async (db, s) => [
    await createList(db, s, id, { name: "Home" }),
    await createList(db, s, id, { name: "Shop" }),
  ]);
  const add = (listId: string, title: string) =>
    inGroup(id, (db, s) =>
      addTask(db, s, id, listId, {
        title,
        notes: "",
        dueDate: null,
        assigneeId: null,
        isComplete: false,
        repeat: null,
      }),
    );
  const a = await add(home.id, "A");
  const b = await add(home.id, "B");
  await add(shop.id, "C");
  const d = await add(shop.id, "D");
  await inGroup(id, (db, s) => moveTask(db, s, id, a.id, d.id, shop.id));
  await inGroup(id, (db, s) => moveTask(db, s, id, b.id, elsewhere.id, shop.id));
  const lists = await inGroup(id, readLists);
  const titles = (listId: string) => lists.find((list) => list.id === listId)!.tasks.map((task) => task.title);
  expect(titles(home.id)).toEqual([]);
  expect(titles(shop.id)).toEqual(["C", "A", "D", "B"]);
});

it("a change sent twice, its first answer lost, is made once and answered as the first time", async () => {
  const { id, task } = await fixture();
  const other = await fixture();
  const twice = async <T>(change: () => Promise<T>) => {
    const first = await change();
    expect(await change()).toEqual(first);
    return first;
  };
  const listId = randomUUID();
  const list = await twice(() => inGroup(id, (db, s) => createList(db, s, id, { id: listId, name: "Shop" })));
  await twice(() => inGroup(id, (db, s) => moveList(db, s, listId, null)));
  const taskId = randomUUID();
  const eggs = {
    id: taskId,
    title: "Eggs",
    notes: "",
    dueDate: null,
    assigneeId: null,
    assigneeIds: [id],
    isComplete: false,
    repeat: null,
  };
  await twice(() => inGroup(id, (db, s) => addTask(db, s, id, list.id, eggs)));
  await Promise.all([1, 2].map(() => inGroup(id, (db, s) => addTask(db, s, id, list.id, eggs))));
  await twice(() => inGroup(id, (db, s) => updateTask(db, s, id, taskId, { isComplete: true })));
  await twice(() => inGroup(id, (db, s) => updateTask(db, s, id, taskId, { isComplete: false })));
  await twice(() => inGroup(id, (db, s) => moveTask(db, s, id, taskId, task.id, task.listId)));
  let lists = await inGroup(id, readLists);
  expect(lists.map((l) => [l.name, l.tasks.map((t) => t.title)])).toEqual([
    ["Concurrency", ["Eggs", "Original"]],
    ["Shop", []],
  ]);
  // Its place gone by the second time: it stays in the list.
  await inGroup(id, (db, s) => deleteTask(db, s, id, task.id));
  await inGroup(id, (db, s) => moveTask(db, s, id, taskId, task.id, task.listId));
  lists = await inGroup(id, readLists);
  expect(lists[0].tasks.map((t) => t.title)).toEqual(["Eggs"]);
  // Another group's ids are still refused.
  await expect(
    inGroup(other.id, (db, s) => addTask(db, s, other.id, other.task.listId, { ...eggs, assigneeIds: [] })),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    inGroup(other.id, (db, s) => createList(db, s, other.id, { id: listId, name: "Mine" })),
  ).rejects.toMatchObject({ status: 409 });
});

it("Clear done deletes the group's done tasks it names, and nothing else", async () => {
  const { id, task } = await fixture();
  const other = await fixture();
  const add = (user: string, listId: string, title: string, isComplete: boolean) =>
    inGroup(user, (db, s) =>
      addTask(db, s, user, listId, { title, notes: "", dueDate: null, assigneeId: null, isComplete, repeat: null }),
    );
  const shown = await add(id, task.listId, "Shown", true);
  const unticked = await add(id, task.listId, "Unticked since", false);
  await add(id, task.listId, "Ticked since", true);
  const theirs = await add(other.id, other.task.listId, "Theirs", true);
  const clear = () => inGroup(id, (db, s) => clearTasks(db, s, id, [shown.id, unticked.id, theirs.id]));
  expect(await clear()).toEqual({ cleared: 1 });
  expect(await clear()).toEqual({ cleared: 0 });
  const titles = async (user: string) => (await inGroup(user, readLists))[0].tasks.map((t) => t.title);
  expect(await titles(id)).toEqual(["Original", "Unticked since", "Ticked since"]);
  expect(await titles(other.id)).toEqual(["Original", "Theirs"]);
});

it("a monthly task on the 31st is kept on it through a shorter month", async () => {
  const { id, task } = await fixture();
  const change = (fields: Parameters<typeof updateTask>[4]) =>
    inGroup(id, (db, s) => updateTask(db, s, id, task.id, fields));
  expect(await change({ dueDate: "2099-01-31", repeat: "monthly" })).toMatchObject({ repeatDay: 31 });
  const february = await change({ isComplete: true, expectedDueDate: "2099-01-31" });
  expect(february).toMatchObject({ dueDate: "2099-02-28", repeatDay: 31 });
  expect(await change({ isComplete: true, expectedDueDate: "2099-02-28" })).toMatchObject({ dueDate: "2099-03-31" });
  // Undo.
  expect(await change({ dueDate: "2099-02-28", repeatDay: 31 })).toMatchObject({ repeatDay: 31 });
});

it("an event changed by two people keeps both changes, and says when they changed the same part", async () => {
  const { id } = await fixture();
  const at = (time: string) => `2026-12-23T${time}:00.000Z`;
  const opened = {
    title: "Cinma",
    startsAt: at("20:00"),
    endsAt: at("22:00"),
    allDay: false,
    isGroup: false,
    assigneeIds: [id],
  };
  const event = await inGroup(id, (db, s) => createEvent(db, s, id, opened));
  const change = (fields: Partial<typeof opened>, was: typeof opened | null = opened) =>
    inGroup(id, (db, s) => updateEvent(db, s, id, event.id, { ...opened, ...fields, ...(was && { was }) }));
  const later = { startsAt: at("21:30"), endsAt: at("23:30") };
  await change(later);
  expect(await change({ title: "Cinema" })).toMatchObject({ title: "Cinema", ...later });
  await expect(change({ title: "Movies" })).rejects.toMatchObject({ status: 409 });
  await expect(change({ startsAt: at("19:00") })).rejects.toMatchObject({
    status: 409,
    message: expect.stringMatching(/^The time of this event changed/),
  });
  expect(await inGroup(id, (db, s) => getEvent(db, s, event.id))).toMatchObject({ title: "Cinema", ...later });
  // The same change by both is no clash; saved again over what is there now, it is put.
  await change({ title: "Cinema" });
  expect(await change({ title: "Movies" }, { ...opened, title: "Cinema" })).toMatchObject({
    title: "Movies",
    ...later,
  });
  // A page from an older release sends every field, and replaces them all.
  expect(await change({}, null)).toMatchObject(opened);
});

/** Makes `second` while the transaction of `first` holds what it did, uncommitted, until the second waits for it. */
async function overlapping(id: string, first: GroupChange, second: GroupChange) {
  let release!: () => void;
  let made!: () => void;
  const ready = new Promise<void>((resolve) => {
    made = resolve;
  });
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const holding = inGroup(id, async (db, s) => {
    await first(db, s);
    made();
    await barrier;
  });
  await ready;
  const waiting = inGroup(id, second);
  // Wait for the second database connection to block on the first transaction.
  for (let i = 0; i < 100; i++) {
    const result = await getPool().query(
      "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );
    if (result.rowCount) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  release();
  await Promise.all([holding, waiting]);
}

it("retains independent task patches when the first transaction holds its result uncommitted", async () => {
  const { id, task } = await fixture();
  await overlapping(
    id,
    (db, s) => updateTask(db, s, id, task.id, { title: "Renamed", assigneeIds: [id] }),
    (db, s) => updateTask(db, s, id, task.id, { notes: "Independent notes" }),
  );
  const lists = await inGroup(id, readLists);
  expect(lists[0].tasks[0]).toMatchObject({
    title: "Renamed",
    notes: "Independent notes",
    assigneeId: id,
    assigneeIds: [id],
  });
});

it("keeps both of two moves made at once, of tasks and of lists", async () => {
  const { id, task } = await fixture();
  const plain = { notes: "", dueDate: null, assigneeId: null, isComplete: false, repeat: null };
  const add = (title: string) => inGroup(id, (db, s) => addTask(db, s, id, task.listId, { title, ...plain }));
  const [b, c, d] = [await add("B"), await add("C"), await add("D")];
  await overlapping(
    id,
    (db, s) => moveTask(db, s, id, d.id, task.id),
    (db, s) => moveTask(db, s, id, c.id, b.id),
  );
  const list = (name: string) => inGroup(id, (db, s) => createList(db, s, id, { name }));
  const [home, shop, work] = [await list("Home"), await list("Shop"), await list("Work")];
  await overlapping(
    id,
    (db, s) => moveList(db, s, work.id, task.listId),
    (db, s) => moveList(db, s, shop.id, home.id),
  );
  const lists = await inGroup(id, readLists);
  expect(lists.map(({ name }) => name)).toEqual(["Work", "Concurrency", "Shop", "Home"]);
  expect(lists[1].tasks.map(({ title }) => title)).toEqual(["D", "Original", "C", "B"]);
});

it("concurrent fixture imports create one event and report accurate counts", async () => {
  const { id } = await fixture();
  const matches = [{ id: 1, kickoff: "2027-12-01T20:00:00Z", homeTeam: "Benfica", awayTeam: "Opponent" }];
  // Both transactions already hold shared membership locks, as two members do.
  let arrivals = 0;
  let release!: () => void;
  const barrier = new Promise<void>((resolve) => {
    release = resolve;
  });
  const run = () =>
    inGroup(id, async (db, s) => {
      if (++arrivals === 2) release();
      await barrier;
      return followBenfica(db, s, id, matches);
    });
  const results = await Promise.all([run(), run()]);
  expect(results.map((r) => r.added).sort()).toEqual([0, 1]);
  for (const result of results) expect(result).toMatchObject({ moved: 0, removed: 0, following: true });
  for (let i = 0; i < 2; i++)
    await inGroup(id, (db, s) =>
      createEvent(db, s, id, {
        title: "Benfica vs Opponent",
        startsAt: matches[0].kickoff,
        endsAt: "2027-12-01T22:00:00Z",
        allDay: false,
        isGroup: true,
        assigneeIds: [],
      }),
    );
  expect(
    (
      await getPool().query(
        "SELECT count(*)::int AS count FROM events WHERE space_id = (SELECT space_id FROM users WHERE id = $1)",
        [id],
      )
    ).rows[0].count,
  ).toBe(3);
});

it("Benfica's games, once followed, are checked daily: moved, new and called-off games follow the fixtures", async () => {
  const { id, group } = await fixture();
  const day = (days: number, hour = 20) => {
    const date = new Date(Date.now() + days * 86_400_000);
    date.setUTCHours(hour, 0, 0, 0);
    return date.toISOString();
  };
  const game = (gameId: number, kickoff: string, homeTeam: string, awayTeam: string): BenficaMatch => ({
    id: gameId,
    kickoff,
    homeTeam,
    awayTeam,
  });
  const events = async () =>
    (
      await getPool().query(
        `SELECT title, starts_at AS "startsAt", ends_at AS "endsAt", source_id AS "sourceId" FROM events
         WHERE space_id = $1 ORDER BY starts_at`,
        [group.id],
      )
    ).rows.map((row) => ({ ...row, startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString() }));
  const hoursLater = (iso: string, hours: number) => new Date(Date.parse(iso) + hours * 3_600_000).toISOString();

  // Imported before events knew their game: taken as that game, not added again.
  await inGroup(id, (db, s) =>
    createEvent(db, s, id, {
      title: "Benfica vs FC Porto",
      startsAt: day(3),
      endsAt: hoursLater(day(3), 2),
      allDay: false,
      isGroup: true,
      assigneeIds: [],
    }),
  );
  // A game already played stays, whatever the fixtures say.
  await getPool().query(
    `INSERT INTO events (space_id, title, starts_at, ends_at, is_group, source_id)
     VALUES ($1, 'Benfica vs Arouca', $2, $3, true, 'benfica:9')`,
    [group.id, day(-2), hoursLater(day(-2), 2)],
  );
  const first = [
    game(1, day(3), "Benfica", "FC Porto"),
    game(2, day(5), "SC Braga", "Benfica"),
    game(3, day(7), "Benfica", "Opponent to be confirmed"),
  ];
  expect(await inGroup(id, (db, s) => followBenfica(db, s, id, first))).toMatchObject({
    added: 2,
    moved: 0,
    removed: 0,
    following: true,
  });
  expect((await events()).map((event) => event.sourceId)).toEqual(["benfica:9", "benfica:1", "benfica:2", "benfica:3"]);

  // A day later: game 1 moved to the next day at 18:00, game 2 called off, game 3's opponent known, game 4 new.
  const second = [
    game(1, day(4, 18), "Benfica", "FC Porto"),
    game(3, day(7), "Benfica", "Gil Vicente"),
    game(4, day(10), "Benfica", "Rio Ave"),
  ];
  const load = async () => ({ matches: second, updatedAt: new Date().toISOString() });
  // Not yet a day: nothing is checked.
  await syncDueImports(load);
  expect(await events()).toHaveLength(4);
  await getPool().query("UPDATE calendar_imports SET synced_at = now() - interval '25 hours' WHERE space_id = $1", [
    group.id,
  ]);
  expect(await syncDueImports(load)).toBeGreaterThanOrEqual(1);
  expect(await events()).toEqual([
    { title: "Benfica vs Arouca", startsAt: day(-2), endsAt: hoursLater(day(-2), 2), sourceId: "benfica:9" },
    { title: "Benfica vs FC Porto", startsAt: day(4, 18), endsAt: hoursLater(day(4, 18), 2), sourceId: "benfica:1" },
    { title: "Benfica vs Gil Vicente", startsAt: day(7), endsAt: hoursLater(day(7), 2), sourceId: "benfica:3" },
    { title: "Benfica vs Rio Ave", startsAt: day(10), endsAt: hoursLater(day(10), 2), sourceId: "benfica:4" },
  ]);
  const state = await inGroup(id, readBenficaImport);
  expect(Date.now() - Date.parse(state.syncedAt!)).toBeLessThan(60_000);

  // Stopping: the games to come go, the one played stays.
  expect(await inGroup(id, unfollowBenfica)).toEqual({ removed: 3 });
  expect((await events()).map((event) => event.sourceId)).toEqual(["benfica:9"]);
  expect(await inGroup(id, readBenficaImport)).toEqual({ following: false, syncedAt: null });
});

it("competing edits to the same task field serialize, retaining the last completed write", async () => {
  const { id, task } = await fixture();
  const completed: string[] = [];
  await Promise.all(
    ["First", "Second"].map((title) =>
      inGroup(id, (db, s) => updateTask(db, s, id, task.id, { title })).then((saved) => {
        completed.push(saved.title);
      }),
    ),
  );
  expect((await inGroup(id, readLists))[0].tasks[0].title).toBe(completed.at(-1));
  expect(new Set(completed)).toEqual(new Set(["First", "Second"]));
});

it("replaying and concurrently completing one occurrence advances only once; the next remains completable", async () => {
  const { id, task } = await fixture();
  const fields = { isComplete: true, expectedDueDate: task.dueDate };
  const complete = () => inGroup(id, (db, s) => updateTask(db, s, id, task.id, fields));
  const results = await Promise.all([complete(), complete()]);
  expect(results[0].dueDate).toBe(results[1].dueDate);
  expect((await complete()).dueDate).toBe(results[0].dueDate);
  const next = await inGroup(id, (db, s) =>
    updateTask(db, s, id, task.id, { isComplete: true, expectedDueDate: results[0].dueDate }),
  );
  expect(next.dueDate).not.toBe(results[0].dueDate);
  await expect(inGroup(id, (db, s) => updateTask(db, s, id, task.id, { isComplete: true }))).rejects.toMatchObject({
    status: 409,
  });
});

it("an event sent again, its answer lost, is there once and told once; its id is nobody else's to use", async () => {
  const { id, group } = await fixture();
  const event = {
    title: "Dinner",
    startsAt: "2027-01-15T20:00:00.000Z",
    endsAt: "2027-01-15T21:00:00.000Z",
    allDay: false,
    isGroup: false,
    assigneeIds: [id],
  };
  const made = { id: randomUUID(), ...event };
  const add = () => inGroup(id, (db, s) => createEvent(db, s, id, made));
  const told = async () =>
    (await getPool().query("SELECT id, kind FROM activity WHERE space_id = $1 AND kind LIKE 'event-%'", [group.id]))
      .rows;
  const first = await add();
  const news = await told();
  expect(first).toMatchObject(made);
  expect(await add()).toEqual(first);
  expect([news.length, await told()]).toEqual([1, news]);

  const change = { ...event, title: "Late dinner", was: event };
  const edit = () => inGroup(id, (db, s) => updateEvent(db, s, id, made.id, change));
  const changed = await edit();
  const later = await told();
  expect(await edit()).toEqual(changed);
  expect(await told()).toEqual(later);
  // The adding, sent again only now, doesn't undo the change.
  expect((await add()).title).toBe("Late dinner");

  const other = await fixture();
  await expect(
    inGroup(other.id, (db, s) => createEvent(db, s, other.id, { ...made, assigneeIds: [other.id] })),
  ).rejects.toMatchObject({ status: 409, message: "Could not add the event. Try again." });
});
