import { describe, expect, test } from "vitest";
import { groupActivity, type ActivityItem } from "@/lib/activity-types";
import { apps, appsOf, homeApps } from "@/lib/apps";
import { dayOfEvent, layoutWeek, type CalendarEvent } from "@/lib/calendar";
import { initials } from "@/lib/names";
import { authHref, homeWithNext } from "@/lib/next-path";

describe("home (docs/decisions/0014)", () => {
  test("a logged-out visitor is sent home, which sends them on after logging in", () => {
    expect(homeWithNext("/shows/discover?p=search")).toBe("/?next=%2Fshows%2Fdiscover%3Fp%3Dsearch");
    expect(authHref("/login", "/calendar")).toBe("/login?next=%2Fcalendar");
  });

  test("every app is in one home app (docs/decisions/0025), in the order of the apps", () => {
    expect(homeApps.flatMap(appsOf)).toEqual(apps);
    expect(homeApps.map((app) => app.name)).toEqual(["Planner", "Trackers", "Fitness"]);
    expect(appsOf(homeApps[0]).map((app) => app.name)).toEqual(["Calendar", "Tasks", "Recipes"]);
    // Trackers opens on Movies, with TV Shows and Books its other tabs; Books isn't an app of its own on home.
    expect(appsOf(homeApps[1]).map((app) => app.name)).toEqual(["Movies & TV Shows", "Books"]);
    expect(homeApps[1].sections?.map((section) => section.name)).toEqual(["Movies", "TV Shows", "Books"]);
    expect(homeApps[1].href).toBe("/movies");
    // Only Planner is the group's: a lock on its page.
    expect(homeApps.filter((app) => app.private).map((app) => app.id)).toEqual(["planner"]);
  });
});

describe("avatars without a picture", () => {
  test("the first letters of the first and last words of the name, or the username's first", () => {
    expect(initials("diogofrmota", "Diogo Mota")).toBe("DM");
    expect(initials("rita", "Rita")).toBe("R");
    expect(initials("ana", "Ana Maria da Silva")).toBe("AS");
    expect(initials("e2e_123", null)).toBe("E");
    expect(initials("joao", "  joão   pereira ")).toBe("JP");
  });
});

const event = (id: string, startsAt: string, endsAt: string, allDay = false): CalendarEvent =>
  ({ id, title: id, startsAt, endsAt, allDay, isGroup: true, assigneeIds: [] }) as unknown as CalendarEvent;

describe("the month's lanes", () => {
  // Monday 16 to Sunday 22 November 2026, Lisbon time (UTC in November).
  const week = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"];

  test("an event of several days is one bar across them, first, and the others keep clear of it", () => {
    const trip = event("trip", "2026-11-17T00:00:00.000Z", "2026-11-19T00:00:00.000Z", true);
    const dentist = event("dentist", "2026-11-18T09:00:00.000Z", "2026-11-18T10:00:00.000Z");
    const yoga = event("yoga", "2026-11-16T18:00:00.000Z", "2026-11-16T19:00:00.000Z");
    const placed = layoutWeek(week, [dentist, yoga, trip]);
    const byId = Object.fromEntries(placed.map((item) => [item.event.id, item]));
    expect(byId.trip).toMatchObject({ col: 1, span: 2, lane: 0 });
    // The trip takes lane 0 on Wednesday: the dentist goes under it.
    expect(byId.dentist).toMatchObject({ col: 2, span: 1, lane: 1 });
    // Monday has nothing over it.
    expect(byId.yoga).toMatchObject({ col: 0, span: 1, lane: 0 });
  });

  test("an event that started before the week, or ends after it, is cut at the week's edges", () => {
    const long = event("long", "2026-11-14T00:00:00.000Z", "2026-11-25T00:00:00.000Z", true);
    expect(layoutWeek(week, [long])).toEqual([expect.objectContaining({ col: 0, span: 7, lane: 0 })]);
    expect(layoutWeek(week, [event("before", "2026-11-10T09:00:00.000Z", "2026-11-10T10:00:00.000Z")])).toEqual([]);
  });

  test("which of its days the agenda is on, for an event of several", () => {
    const trip = event("trip", "2026-11-17T00:00:00.000Z", "2026-11-19T00:00:00.000Z", true);
    expect(dayOfEvent(trip, "2026-11-17")).toBe("day 1 of 2");
    expect(dayOfEvent(trip, "2026-11-18")).toBe("day 2 of 2");
    expect(dayOfEvent(event("one", "2026-11-18T09:00:00.000Z", "2026-11-18T10:00:00.000Z"), "2026-11-18")).toBeNull();
  });
});

describe("the activity feed", () => {
  const person = (id: string) => ({ id, username: id, name: null, avatarUrl: null });
  const task = (id: string, by: string, at: string, list = "Home"): ActivityItem => ({
    id,
    kind: "task-added",
    data: { title: id, list },
    createdAt: at,
    person: person(by),
    title: null,
  });

  test("a run of one thing by one person is one line; someone else, or another thing, starts another", () => {
    const items: ActivityItem[] = [
      task("a", "diogo", "2026-11-14T10:05:00Z", "Groceries"),
      task("b", "diogo", "2026-11-14T10:04:00Z"),
      task("c", "diogo", "2026-11-14T10:03:00Z"),
      task("d", "rita", "2026-11-14T10:02:00Z"),
      { ...task("e", "diogo", "2026-11-14T10:01:00Z"), kind: "joined", data: {} } as ActivityItem,
    ];
    expect(groupActivity(items).map((line) => line.map((item) => item.id))).toEqual([["a", "b", "c"], ["d"], ["e"]]);
  });

  test("not across more than an hour; in Trackers, past what came between", () => {
    const items = [task("a", "diogo", "2026-11-14T12:00:00Z"), task("b", "diogo", "2026-11-14T10:00:00Z")];
    expect(groupActivity(items)).toHaveLength(2);
    const did = (id: string, kind: "watching" | "planned", at: string, by = "diogo"): ActivityItem => ({
      id,
      kind,
      data: {},
      createdAt: `2026-11-14T${at}:00Z`,
      person: person(by),
      title: null,
    });
    const feed = [
      did("a", "watching", "12:00"),
      did("b", "planned", "11:58"),
      did("c", "watching", "11:57", "rita"),
      did("d", "watching", "11:50"),
      did("e", "watching", "10:30"),
    ];
    expect(groupActivity(feed).map((line) => line.map((item) => item.id).join(""))).toEqual(["ad", "b", "c", "e"]);
  });
});
