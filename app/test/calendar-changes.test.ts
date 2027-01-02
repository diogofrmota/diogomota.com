import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import {
  applyEventChange,
  eventChanges,
  hiddenBy,
  isHidden,
  plannerKeys,
  setupPlanner,
} from "@/components/planner/planner-data";
import { showGroup } from "@/components/planner/shown-group";
import type { CalendarEvent } from "@/lib/calendar";
import { readDraft } from "@/lib/form-draft";

afterEach(() => vi.unstubAllGlobals());

const at = (day: number, hour = 9) =>
  `2027-03-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`;
const fields = (title: string, day: number) => ({
  title,
  startsAt: at(day),
  endsAt: at(day, 10),
  allDay: false,
  isGroup: false,
  assigneeIds: ["ana"],
});
const event = (id: string, day: number, more: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id,
  ...fields(id, day),
  sourceId: null,
  ...more,
});
const firstWeek = plannerKeys.eventRange(at(1, 0), at(8, 0));
const secondWeek = plannerKeys.eventRange(at(8, 0), at(15, 0));
const agenda = plannerKeys.upcomingFrom(at(5, 0), 20);
const ids = (events: CalendarEvent[]) => events.map(({ id }) => id);

test("a new event shows in its place where its days are, once, however often it is applied", () => {
  const change = { kind: "addEvent", id: "new", event: fields("New", 4) } as const;
  const week = applyEventChange([event("a", 2), event("b", 6)], change, firstWeek);
  expect(ids(week)).toEqual(["a", "new", "b"]);
  expect(applyEventChange(week, change, firstWeek)).toEqual(week);
  expect(applyEventChange([], change, secondWeek)).toEqual([]);
  expect(applyEventChange([], change, agenda)).toEqual([]);
});

test("a changed event moves between the periods loaded, and keeps what someone else changed meanwhile", () => {
  const change = { kind: "updateEvent", id: "a", event: fields("a", 9), was: fields("a", 2) } as const;
  expect(applyEventChange([event("a", 2)], change, firstWeek)).toEqual([]);
  expect(ids(applyEventChange([event("b", 10)], change, secondWeek))).toEqual(["a", "b"]);
  // Renamed by someone else since the form opened: only its time was changed in it.
  const [moved] = applyEventChange([event("a", 2, { title: "Theirs" })], change, plannerKeys.event("a"));
  expect(moved).toMatchObject({ title: "Theirs", startsAt: at(9) });
});

test("no longer following a calendar takes its games to come, and nothing else", () => {
  const games = { sourceId: "benfica:1" };
  const events = [event("played", 2, games), event("ours", 5), event("next", 6, games)];
  const change = { kind: "unfollow", calendar: "benfica", at: at(4) } as const;
  expect(ids(applyEventChange(events, change, firstWeek))).toEqual(["played", "ours"]);
});

test("the server's answer goes in every period loaded; each change is sent with the group it was made in", async () => {
  // As in a browser: showGroup does nothing on the server.
  vi.stubGlobal("window", globalThis);
  showGroup("home");
  const saved = event("a", 9, { title: "As saved" });
  const requests = vi.fn(async () => Response.json({ data: saved }));
  vi.stubGlobal("fetch", requests);
  const client = new QueryClient();
  setupPlanner(client);
  client.setQueryData(firstWeek, [event("a", 2)]);
  client.setQueryData(secondWeek, []);
  const change = { kind: "updateEvent", id: "a", event: fields("a", 9), was: fields("a", 2), group: "home" } as const;
  const make = (group: string) =>
    client
      .getMutationCache()
      .build(client, { mutationKey: eventChanges.changeKey })
      .execute({ ...change, group });
  await make("home");
  expect(client.getQueryData(firstWeek)).toEqual([]);
  expect(client.getQueryData(secondWeek)).toEqual([saved]);
  // Another group's, from before this one was opened: sent about that one, and nothing of it shows here.
  client.setQueryData(secondWeek, []);
  await make("work");
  expect(client.getQueryData(secondWeek)).toEqual([]);
  const groups = requests.mock.calls.map((call) => (call as unknown as [string, RequestInit])[1].headers);
  expect(groups).toMatchObject([{ "x-planner-group": "home" }, { "x-planner-group": "work" }]);
  client.clear();
});

// A class every Monday at 09:00, from 1 March 2027.
const seriesId = "11111111-1111-4111-8111-111111111111";
const weekly = { every: 1, unit: "week", weekdays: [1], monthDay: null, until: null } as const;
const everyMonday = { ...fields("Class", 1), repeat: { ...weekly, weekdays: [1] } };
const days = (events: CalendarEvent[]) => events.map(({ startsAt }) => Number(startsAt.slice(8, 10)));
const added = { kind: "addEvent", id: seriesId, event: everyMonday } as const;
const march = plannerKeys.eventRange(at(1, 0), at(31, 0));

test("a new event that repeats shows on each of its days, in every list, before the server has it", () => {
  const month = applyEventChange([], added, march);
  expect(days(month)).toEqual([1, 8, 15, 22, 29]);
  expect(ids(month)[1]).toBe(`${seriesId}_2027-03-08`);
  expect(applyEventChange(month, added, march)).toEqual(month);
  // As many as the agenda asks for, and the one that says there are more.
  expect(applyEventChange([], added, plannerKeys.upcomingFrom(at(5, 0), 2))).toHaveLength(3);
});

test("one date, it and the ones after, or all of them: changed and deleted, safe to repeat", () => {
  const month = applyEventChange([], added, march);
  const third = month[2];
  const was = { ...everyMonday, startsAt: third.startsAt, endsAt: third.endsAt };
  const edit = { kind: "updateEvent", id: third.id, was, series: third.series } as const;

  // Alone, on another day, though the rule only has Mondays. Its id stays.
  const alone = applyEventChange(month, { ...edit, event: { ...was, startsAt: at(17), endsAt: at(17, 10) } }, march);
  expect(days(alone)).toEqual([1, 8, 17, 22, 29]);
  expect(alone[2]).toMatchObject({ id: third.id, repeat: null, series: { changed: true } });
  // Also in a list that didn't have it.
  const other = plannerKeys.eventRange(at(16, 0), at(18, 0));
  expect(
    days(applyEventChange([], { ...edit, event: { ...was, startsAt: at(17), endsAt: at(17, 10) } }, other)),
  ).toEqual([17]);

  const newId = "22222222-2222-4222-8222-222222222222";
  const renamed = { ...edit, event: { ...was, title: "Yoga" }, scope: "following", newId } as const;
  const later = applyEventChange(month, renamed, march);
  expect(later.map(({ title }) => title)).toEqual(["Class", "Class", "Yoga", "Yoga", "Yoga"]);
  expect(applyEventChange(later, renamed, march)).toEqual(later);
  const all = applyEventChange(month, { ...edit, event: { ...was, title: "Yoga" }, scope: "all" }, march);
  expect(all.map(({ title }) => title)).toEqual(Array(5).fill("Yoga"));

  const remove = (scope?: "following" | "all") =>
    days(applyEventChange(month, { kind: "deleteEvent", id: third.id, ...(scope && { scope }) }, march));
  expect(remove()).toEqual([1, 8, 22, 29]);
  expect(remove("following")).toEqual([1, 8]);
  expect(remove("all")).toEqual([]);
  // The same ones are out of sight while the delete waits for its Undo.
  const left = (scope: "this" | "following" | "all") =>
    days(month.filter((each) => !isHidden(each, new Set([hiddenBy(third, scope)]))));
  expect([left("this"), left("following"), left("all")]).toEqual([remove(), remove("following"), remove("all")]);
});

test("what was typed in a change that is refused is kept for its form; a second refusal loses neither text", async () => {
  vi.stubGlobal("window", globalThis);
  const stored = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ error: "No." }, { status: 409 })),
  );
  const client = new QueryClient();
  setupPlanner(client);
  const isAny = (value: unknown): value is Record<string, string> => !!value;
  const refuse = (change: object) =>
    client
      .getMutationCache()
      .build(client, { mutationKey: eventChanges.changeKey })
      .execute(change)
      .catch(() => {});
  const draft = (fields: object, base: object, id = "a", form = "event") => ({ userId: "ana", form, id, fields, base });
  const edit = { kind: "updateEvent", id: "a", event: fields("a", 2), was: fields("a", 2) } as const;
  const start = { title: "a", notes: "start", place: "" };
  const first = { ...start, notes: "a long text" };
  await refuse({ ...edit, draft: draft(first, start) });
  expect(readDraft("ana", "event", "a", isAny)).toEqual({ fields: first, base: start });
  // Made over the first, before that was refused.
  await refuse({ ...edit, draft: draft({ ...first, place: "Porto" }, first) });
  expect(readDraft("ana", "event", "a", isAny)).toEqual({ fields: { ...first, place: "Porto" }, base: start });
  // A new event: back in its form, unless another is there by now.
  const add = { kind: "addEvent", id: "new", event: fields("New", 4) } as const;
  const none = { title: "", notes: "" };
  await refuse({ ...add, draft: draft({ ...none, title: "one" }, none, "new") });
  await refuse({ ...add, draft: draft({ ...none, title: "two" }, none, "new") });
  expect(readDraft("ana", "event", "new", isAny)?.fields.title).toBe("one");
  // From an older release's form, which is gone: nothing is kept for it.
  await refuse({ ...add, draft: draft({ text: "one", keep: [] }, { text: "", keep: [] }, "new", "quick-event") });
  expect(readDraft("ana", "quick-event", "new", isAny)).toBeNull();
  // Moved without its form, there is nothing typed to keep.
  await refuse({ ...edit, id: "moved" });
  expect(readDraft("ana", "event", "moved", isAny)).toBeNull();
  client.clear();
});

test("the other dates of a repeating event know at once of one changed or deleted on its own", () => {
  const own = "0b7d6c1e-3f52-4a8b-9d10-5e6f7a8b9c0d";
  const series = (day: string) => ({ id: own, day, startsAt: at(1), endsAt: at(1, 10), skips: [] });
  const dates = ["01", "02", "03"].map((day) =>
    event(`${own}_2027-03-${day}`, Number(day), { series: series(`2027-03-${day}`) }),
  );
  const skips = (events: CalendarEvent[]) => events.map((each) => each.series?.skips);
  const changed = {
    kind: "updateEvent",
    id: dates[0].id,
    event: fields("Moved", 1),
    was: fields(dates[0].id, 1),
    series: dates[0].series,
    scope: "this",
  } as const;
  expect(skips(applyEventChange(dates, changed, firstWeek)).slice(1)).toEqual([["2027-03-01"], ["2027-03-01"]]);
  const deleted = applyEventChange(dates, { kind: "deleteEvent", id: dates[0].id, scope: "this" }, firstWeek);
  expect(skips(deleted)).toEqual([["2027-03-01"], ["2027-03-01"]]);
});
