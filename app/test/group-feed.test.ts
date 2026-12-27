import { describe, expect, test } from "vitest";
import { changeHref, shortNames } from "@/components/planner/ChangeRow";
import { isInviteCode } from "@/components/planner/InviteCodeField";
import { helloText } from "@/components/planner/JoinedHello";
import { changeWords, dayHeading, runWords } from "@/lib/activity-text";
import type { ActivityData, ActivityItem } from "@/lib/activity-types";
import type { Group } from "@/lib/group-types";

const today = "2026-12-24";
let made = 0;
const did = <Kind extends keyof ActivityData>(kind: Kind, data: ActivityData[Kind]) =>
  ({
    id: `i${++made}`,
    kind,
    data,
    createdAt: "2026-12-24T10:00:00Z",
    person: { id: "rui", username: "rui", name: "Rui Tavares", avatarUrl: null },
    title: null,
  }) as ActivityItem;
const words = (item: ActivityItem) => {
  const { did, detail } = changeWords(item, today);
  return [did, detail];
};

describe("a change in two lines", () => {
  const dinner = { title: "Dinner", startsAt: "2027-01-15T20:00:00Z", allDay: false };

  test("an event added, with its day as Planner writes them", () => {
    expect(words(did("event-added", { ...dinner, startsAt: "2026-12-25T20:00:00Z" }))).toEqual([
      "added Dinner",
      "25 Dec (Fri), 20:00",
    ]);
    // Another year says so; all day has no time; one that repeats says from when.
    expect(words(did("event-added", { ...dinner, allDay: true }))[1]).toBe("15 Jan 2027 (Fri)");
    expect(words(did("event-added", { ...dinner, dates: "all" }))[1]).toBe("Repeats from 15 Jan 2027 (Fri), 20:00");
  });

  test("an event moved: only the times on the same day, both days otherwise", () => {
    const at = (startsAt: string) => ({ startsAt, allDay: false });
    const now = { ...dinner, startsAt: "2026-12-25T21:00:00Z" };
    expect(words(did("event-changed", { ...now, was: at("2026-12-25T20:00:00Z") }))).toEqual([
      "moved Dinner",
      "25 Dec (Fri), 20:00 to 21:00",
    ]);
    expect(words(did("event-changed", { ...now, was: at("2026-12-24T20:00:00Z") }))[1]).toBe(
      "24 Dec (Thu), 20:00 to 25 Dec (Fri), 21:00",
    );
    expect(words(did("event-changed", now))[0]).toBe("changed Dinner");
  });

  test("what was deleted says when it was, and how much went", () => {
    const { title } = dinner;
    expect(words(did("event-deleted", { title }))).toEqual(["deleted Dinner", ""]);
    expect(words(did("event-deleted", { title, startsAt: "2026-12-25T20:00:00Z" }))[1]).toBe(
      "Was on 25 Dec (Fri), 20:00",
    );
    expect(words(did("list-deleted", { name: "Home", tasks: 1 }))).toEqual(["deleted the list Home", "With 1 task"]);
  });

  test("tasks say their list", () => {
    expect(words(did("task-added", { title: "Milk", list: "Groceries" }))).toEqual(["added Milk", "Groceries"]);
    expect(words(did("task-changed", { title: "Milk", list: "Groceries", due: "2026-12-26" }))).toEqual([
      "moved Milk",
      "To 26 Dec (Sat), Groceries",
    ]);
  });
});

describe("a run of changes as one", () => {
  const added = (title: string) => did("event-added", { title, startsAt: "2026-12-25T20:00:00Z", allDay: false });

  test("two are both named, and of more, how many more", () => {
    expect(runWords(["Dinner", "Cinema"].map(added), today)).toMatchObject({
      did: "added 2 events",
      detail: "Dinner and Cinema",
    });
    expect(runWords(["Dinner", "Cinema", "Yoga", "Lunch"].map(added), today).detail).toBe("Dinner, Cinema and 2 more");
  });

  test("things of the same name each count, so the two lines add up", () => {
    const run = ["Dinner", "Dinner", "Cinema", "Yoga", "Yoga"].map(added);
    expect(runWords(run, today)).toMatchObject({ did: "added 5 events", detail: "Dinner, Cinema and 3 more" });
    expect(runWords(run.slice(0, 3), today)).toMatchObject({
      did: "added 3 events",
      detail: "Dinner, Cinema and 1 more",
    });
  });

  test("the same thing again and again is one thing", () => {
    const changed = did("event-changed", { title: "Dinner", startsAt: "2026-12-25T20:00:00Z", allDay: false });
    expect(runWords([changed, changed, changed], today)).toMatchObject({ did: "changed Dinner", detail: "3 times" });
  });
});

test("a day's heading is Lisbon's, whatever UTC says", () => {
  expect(dayHeading("2026-12-24T00:10:00Z", today)).toBe("Today");
  expect(dayHeading("2026-12-23T12:00:00Z", today)).toBe("Yesterday");
  expect(dayHeading("2026-12-21T12:00:00Z", today)).toBe("21 Dec (Mon)");
  // Summer time: an hour ahead of UTC.
  expect(dayHeading("2026-07-09T23:30:00Z", "2026-07-10")).toBe("Today");
});

describe("where a line leads", () => {
  test("to the event, task or recipe, in its group", () => {
    const at = (kind: ActivityItem["kind"], about: Parameters<typeof changeHref>[0]["about"]) =>
      changeHref({ kind, about }, "g1");
    expect(at("task-added", { app: "tasks", id: "t1" })).toBe("/tasks?group=g1&p=task%3At1");
    expect(at("recipe-added", { app: "recipes", id: "r1" })).toBe("/recipes?group=g1&p=recipe%3Ar1");
    expect(at("event-added", { app: "calendar", id: "e1" })).toBe("/calendar?group=g1&p=event%3Ae1");
    expect(at("event-added", { app: "calendar", id: "e1", day: "2026-12-25" })).toContain("2026-12-25");
  });

  test("a list opens Tasks; what is gone leads nowhere", () => {
    expect(changeHref({ kind: "list-added", about: { app: "tasks", id: "l1" } }, "g1")).toBe("/tasks?group=g1");
    expect(changeHref({ kind: "task-deleted" }, "g1")).toBeNull();
  });
});

describe("people's names", () => {
  const person = (id: string, name: string | null) => ({ id, username: id, name, avatarUrl: null });

  test("first names, and whole ones for two who share theirs", () => {
    const names = shortNames([person("a", "Ana Ribeiro"), person("b", "Ana Costa"), person("c", "Rui Tavares")]);
    expect([...names.values()]).toEqual(["Ana Ribeiro", "Ana Costa", "Rui"]);
  });

  test("the hello after joining says where, and with whom", () => {
    const group = (name: string | null, ...people: string[]) =>
      ({
        id: "g1",
        name,
        ownerId: "0",
        members: people.map((each, i) => ({ ...person(String(i), each), color: "#000000", role: "member" })),
      }) as unknown as Group;
    expect(helloText(group("Casa", "Ana Ribeiro", "Rui Tavares", "Eva Sousa"), "2")).toBe(
      "You’re in Casa, with Ana and Rui.",
    );
    expect(helloText(group(null, "Ana Ribeiro", "Eva Sousa"), "1")).toBe("You’re in, with Ana.");
    // With another group of theirs, where what they had is.
    expect(helloText(group(null, "Ana Ribeiro", "Eva Sousa"), "1", true)).toBe(
      "You’re in, with Ana. Your other things: tap the name at the top.",
    );
    expect(helloText(group("Casa", "A", "B", "C", "D", "E", "Eva"), "5")).toBe(
      "You’re in Casa, with A, B, C and 2 more.",
    );
  });
});

test("a code is eight letters and numbers, however it was typed, or in its link", () => {
  for (const right of ["ABCD2345", "abcd 2345", " abcd-2345 ", "https://example.test/join/ABCD2345?x=1"])
    expect(isInviteCode(right), right).toBe(true);
  for (const wrong of ["", "ABCD234", "ABCD23456", "https://example.test/join/AB"])
    expect(isInviteCode(wrong), wrong).toBe(false);
});
