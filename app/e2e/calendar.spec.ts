import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { expect, newUser, signUp, test } from "./fixtures";
import { withDatabase } from "./db";
import { allDayInstants, datePlus, localParts, localInstants, dateLabel, type CalendarEvent } from "../lib/calendar";
import type { Group } from "../lib/group-types";

const base = "/api/planner/events";
test.use({ timezoneId: "America/New_York" });
async function setup(page: Page) {
  const user = newUser();
  await signUp(page, user, "/signup?next=/calendar");
  await expect(page.getByRole("region", { name: /^(agenda|month|week|day) calendar$/ })).toBeVisible();
  const group = (await (await page.request.get("/api/planner/spaces")).json()).data as Group;
  // Alone in a group, the first event brings an offer to share it (planner-features.spec.ts): not now, so the grid has the room.
  await page.evaluate((id) => localStorage.setItem(`shared-invite-dismissed:${id}`, "1"), group.id);
  return { user, group };
}
/** The month (the calendar opens on it). */
async function showMonth(page: Page) {
  const toggle = page.getByRole("button", { name: "Month", exact: true });
  await toggle.click();
  await expect(page.getByRole("region", { name: "month calendar", exact: true })).toBeVisible();
}
/** The event form's typed fields: "Start date" and "End date" (dd/mm/yyyy), "Start time" and "End time" (hh:mm). */
type When = "Start date" | "End date" | "Start time" | "End time";
const whenField = (scope: Page | Locator, name: When) => scope.getByLabel(name, { exact: true });
/** "2026-11-15" as the form has it: "15/11/2026". */
const typed = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
const setDate = (scope: Page | Locator, name: "Start date" | "End date", date: string) =>
  whenField(scope, name).fill(typed(date));
const setTime = (scope: Page | Locator, name: "Start time" | "End time", time: string) =>
  whenField(scope, name).fill(time);
const expectTime = (scope: Page | Locator, name: "Start time" | "End time", time: string) =>
  expect(whenField(scope, name)).toHaveValue(time);
/** The whole form for a new event: quick add's More options. */
async function openForm(page: Page) {
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await page.getByRole("dialog", { name: "New event" }).getByRole("button", { name: "More options" }).click();
}
/** Adds an event at 09:30 for `who`: a member's name (the one adding it is chosen already), or All. */
async function add(page: Page, title: string, who: string, date = localParts(new Date()).date) {
  await openForm(page);
  await page.getByLabel("Event title", { exact: true }).fill(title);
  await setDate(page, "Start date", date);
  await setDate(page, "End date", date);
  await setTime(page, "Start time", "09:30");
  await setTime(page, "End time", "10:30");
  if (who === "All") {
    for (const choice of await page.getByRole("group", { name: "Who?" }).getByRole("checkbox").all())
      await choice.check();
  } else await page.getByRole("group", { name: "Who?" }).getByRole("checkbox", { name: who, exact: true }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
/** Repeat, Place, Notes, Link and Time zone are in the form once asked for. */
const addToIt = (form: Page | Locator, name: string) =>
  form.getByRole("group", { name: "Add to it" }).getByRole("button", { name, exact: true }).click();
/** What is behind ⋯ on an event's page: its exports, and Delete event. */
async function openMore(page: Page) {
  await page.getByRole("dialog").getByRole("button", { name: "More", exact: true }).click();
  return page.getByRole("dialog", { name: "More", exact: true });
}
const deleteEvent = async (page: Page) =>
  (await openMore(page)).getByRole("button", { name: "Delete event", exact: true }).click();
/** The Google Calendar link of the event open, its menu closed again. */
async function googleLink(page: Page) {
  const menu = await openMore(page);
  const href = await menu.getByRole("link", { name: "Google Calendar" }).getAttribute("href");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  return new URL(href!);
}
/** What is over today, and the tasks due, are folded: opens them until the row is there. */
async function unfold(row: Locator) {
  const folds = row.page().getByRole("button", { name: /^\d+ (earlier today|tasks? due)$/, expanded: false });
  await expect(async () => {
    if (await folds.count()) await folds.first().click();
    await expect(row.first()).toBeVisible({ timeout: 500 });
  }).toPass();
}
/** Where an event just saved went, when its day isn't on screen. */
const showIt = (page: Page) => page.getByRole("status").getByRole("button", { name: "Show", exact: true }).click();
async function download(page: Page, name: string) {
  const menu = await openMore(page);
  const downloading = page.waitForEvent("download");
  await menu.getByRole("link", { name, exact: true }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/\.ics$/);
  return readFile((await file.path())!, "utf8");
}

test("calendar lifecycle, exports, views and back button", async ({ page }) => {
  const { group } = await setup(page);
  const me = group.members[0];
  // The form: Who?, each member's picture (or initial) and All, any of them; the one adding it chosen.
  await openForm(page);
  const who = page.getByRole("group", { name: "Who?" });
  await expect(who.getByRole("checkbox")).toHaveCount(1);
  await expect(who.getByRole("checkbox", { name: me.name!, exact: true })).toBeChecked();
  await expect(who.getByRole("checkbox", { name: "All", exact: true })).toHaveCount(0);
  // The rest is a button until it is asked for: the time zone is Lisbon's, and it doesn't repeat.
  const extras = page.getByRole("group", { name: "Add to it" });
  await expect(extras.getByRole("button")).toHaveText(["Repeat", "Place", "Notes", "Link", "Time zone"]);
  await expect(page.getByRole("dialog").getByRole("combobox")).toHaveCount(0);
  await extras.getByRole("button", { name: "Time zone" }).click();
  await expect(page.getByLabel("Time zone")).toHaveValue("Europe/Lisbon");
  await extras.getByRole("button", { name: "Repeat" }).click();
  await expect(page.getByLabel("Repeat?")).toHaveValue("");
  await page.keyboard.press("Escape");
  await add(page, "Morning walk", me.name!);
  await add(page, "Dinner together", "All");
  const personal = page.getByRole("button", { name: /^(?:\d\d:\d\d )?Morning walk,/ });
  const together = page.getByRole("button", { name: /^(?:\d\d:\d\d )?Dinner together,/ });
  // Its title, with its time on a wide month; who it's for is its color, and in its name.
  await expect(personal).toBeVisible();
  await expect(together).toContainText("Dinner together");
  await expect(personal).toHaveAccessibleName(`09:30 Morning walk, ${me.name}`);
  await expect(together).toHaveAccessibleName(`09:30 Dinner together, ${me.name}`);
  const today = localParts(new Date()).date;
  const todayLabel = dateLabel(today, { weekday: "long", day: "numeric", month: "long" });
  // Both fit in their day, under its number: it doesn't scroll.
  const day = page.getByRole("button", { name: `${todayLabel}, 2 events` }).locator("..");
  await expect(day.getByRole("button", { name: /^(?:\d\d:\d\d )?(Morning walk|Dinner together),/ })).toHaveCount(2);
  expect(await day.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  const walk = ((await (await page.request.get(base)).json()).data as CalendarEvent[]).find(
    (e) => e.title === "Morning walk",
  )!;
  await page.reload();

  await expect(personal).toHaveText(/^09:30\s*Morning walk$/);
  await expect(together).toHaveText(/^09:30\s*Dinner together$/);
  // Alone in the group, everything is in the one color.
  const colorOf = (event: Locator) =>
    event.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--member").trim());
  expect(await colorOf(personal)).toMatch(/#[0-9a-f]{6}/);
  expect(await colorOf(together)).toBe(await colorOf(personal));
  for (const view of ["Agenda", "Month"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await expect(page.getByRole("region", { name: view.toLowerCase() + " calendar", exact: true })).toBeVisible();
  }
  await personal.click();
  // Who it's for, by their name.
  await expect(page.getByRole("dialog")).toContainText(me.name!);
  const box = await page.getByRole("dialog").boundingBox();
  expect(box!.width).toBeLessThan(600);
  const ics = await download(page, "Apple or Outlook (.ics)");
  expect(ics).toContain("SUMMARY:Morning walk\r\n");
  expect(ics).toContain(`DESCRIPTION:For: ${me.name}\r\n`);
  const link = await googleLink(page);
  expect(link.searchParams.get("ctz")).toBe("Europe/Lisbon");
  expect(link.searchParams.get("dates")).toMatch(/^\d{8}T\d{6}Z\/\d{8}T\d{6}Z$/);
  expect(link.searchParams.get("details")).toBe(`For: ${me.name}`);
  // The open event is in the URL; Back closes it.
  await expect(page).toHaveURL(`/calendar?p=event%3A${walk.id}`);
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL("/calendar");
  await personal.click();
  await page.getByRole("button", { name: "Edit event", exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Who?" }).getByRole("checkbox", { name: me.name!, exact: true }),
  ).toBeChecked();
  await page.getByLabel("Event title", { exact: true }).fill("Evening walk");
  await setTime(page, "Start time", "18:00");
  await setTime(page, "End time", "19:00");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /^18:00 Evening walk,/ })).toBeVisible();
  // Exports are per event, from its dialog: none for the whole calendar, and no time zone line for one on Lisbon's.
  await expect(page.getByRole("link", { name: /Export calendar/ })).toHaveCount(0);
  await expect(page.getByText("Europe/Lisbon")).toHaveCount(0);
  await page.getByRole("button", { name: /^(?:\d\d:\d\d )?Evening walk,/ }).click();
  const edited = await download(page, "Apple or Outlook (.ics)");
  expect(edited).toContain("SUMMARY:Evening walk");
  expect(edited).not.toContain("SUMMARY:Dinner together");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // Delete event: gone at once, with Undo for a few seconds (no "are you sure?").
  await page.getByRole("button", { name: /^(?:\d\d:\d\d )?Evening walk,/ }).click();
  await deleteEvent(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(?:\d\d:\d\d )?Evening walk,/ })).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Deleted “Evening walk”" })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: /^(?:\d\d:\d\d )?Evening walk,/ })).toBeVisible();
  for (const title of ["Evening walk", "Dinner together"]) {
    await page.getByRole("button", { name: new RegExp(`^(?:\\d\\d:\\d\\d )?${title},`) }).click();
    await deleteEvent(page);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  // The second delete sent the first; the second goes once its Undo has.
  await expect
    .poll(
      () =>
        withDatabase(async (db) => (await db.query("SELECT id FROM events WHERE space_id=$1", [group.id])).rowCount),
      { timeout: 15_000 },
    )
    .toBe(0);
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

/** Four events today, 08:00 to 15:00, for the whole group. */
async function fourToday(page: Page) {
  const today = localParts(new Date()).date;
  for (const [title, hour] of [
    ["Breakfast", 8],
    ["Gym", 10],
    ["Lunch", 12],
    ["Walk", 14],
  ] as const) {
    const at = (h: number) => localInstants(today, `${String(h).padStart(2, "0")}:00`)[0];
    const created = await page.request.post(base, {
      data: { title, startsAt: at(hour), endsAt: at(hour + 1), isGroup: true },
    });
    expect(created.status()).toBe(201);
  }
  return { today, label: dateLabel(today, { weekday: "long", day: "numeric", month: "long" }) };
}

test(`a day of the month shows as many events as fit, then "+2 more", which opens the day`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  const { today, label } = await fourToday(page);
  await page.reload();
  const day = page.getByRole("button", { name: `${label}, 4 events` }).locator("..");
  const first = day.getByRole("button", { name: /^(?:\d\d:\d\d )?Breakfast,/ });
  await expect(first).toBeVisible();
  await expect(day.getByRole("button", { name: /^(?:\d\d:\d\d )?Gym,/ })).toBeVisible();
  await expect(day.getByRole("button", { name: /^(?:\d\d:\d\d )?(Lunch|Walk),/ })).toHaveCount(0);
  // Under the first two: how many more. The day doesn't scroll.
  const more = day.getByRole("button", { name: `+2 more on ${label}`, exact: true });
  await expect(more).toContainText("+2 more");
  const [moreBox, firstBox] = [(await more.boundingBox())!, (await first.boundingBox())!];
  expect(moreBox.y).toBeGreaterThan(firstBox.y + firstBox.height);
  expect(await day.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  // It opens the day, with all four.
  await more.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const grid = page.getByRole("region", { name: "agenda calendar", exact: true });
  await expect(grid).toBeVisible();
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: dateLabel(today, { month: "long", year: "numeric" }),
    }),
  ).toBeVisible();
  await unfold(grid.getByRole("button", { name: /^(?:\d\d:\d\d )?Breakfast,/ }));
  for (const title of ["Breakfast", "Gym", "Lunch", "Walk"])
    await expect(grid.getByRole("button", { name: new RegExp(`^(?:\\d\\d:\\d\\d )?${title},`) })).toBeVisible();
});

test("on a phone, a day of the month has a bar for each event, and a tap on it lists its events under the month", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  const { label } = await fourToday(page);
  const tomorrow = dateLabel(localParts(new Date(Date.now() + 86_400_000)).date, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  await page.reload();
  await showMonth(page);
  // In the month, each event is a bar of its color, without words and not a button of its own: a tap on the day lists them.
  const day = page.getByRole("button", { name: `${label}, 4 events` });
  const cell = day.locator("..");
  const bars = cell.locator("[class*='bar'][aria-hidden]");
  await expect(bars).toHaveCount(4);
  await expect(cell.getByRole("button")).toHaveCount(1);
  // Inside the day: all of them over the cell's bottom edge.
  const box = (await cell.boundingBox())!;
  for (const bar of await bars.all()) {
    const each = (await bar.boundingBox())!;
    expect(each.width).toBeLessThanOrEqual(box.width);
    expect(each.y + each.height).toBeLessThanOrEqual(box.y + box.height);
  }
  // Today is picked to start with: all four under the month, with their times.
  await expect(day).toHaveAttribute("aria-pressed", "true");
  const list = page.getByRole("region", { name: "Today" });
  await unfold(list.getByRole("button", { name: /^(?:\d\d:\d\d )?Breakfast,/ }));
  for (const title of ["Breakfast", "Gym", "Lunch", "Walk"])
    await expect(list.getByRole("button", { name: new RegExp(`^(?:\\d\\d:\\d\\d )?${title},`) })).toBeVisible();
  await expect(list).toContainText("08:00 – 09:00");
  // Another day: picked, and nothing planned on it (unless the month moved past today's).
  const other = page.getByRole("button", { name: new RegExp(`^${tomorrow}, `) });
  if (await other.count()) {
    await other.click();
    await expect(other).toHaveAttribute("aria-pressed", "true");
    await expect(day).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByRole("region", { name: "Tomorrow" })).toContainText("Nothing planned.");
    // One button adds an event, on the day picked unless the words say another.
    await page.getByRole("button", { name: /^Add event/ }).click();
    const sheet = page.getByRole("dialog", { name: "New event" });
    await sheet.getByLabel("The event, in your words").fill("Picnic");
    await expect(sheet.getByRole("list", { name: "When and who" })).toContainText(
      dateLabel(localParts(new Date(Date.now() + 86_400_000)).date, { day: "numeric", month: "short" }),
    );
  }
});

test("events and exports are isolated by current group; its members can collaborate @smoke", async ({
  page,
  browser,
  request,
}) => {
  const { group } = await setup(page);
  const payload = {
    title: "Private appointment",
    startsAt: "2026-07-10T08:00:00.000Z",
    endsAt: "2026-07-10T09:00:00.000Z",
    isGroup: false,
    assigneeIds: [group.members[0].id],
  };
  const created = await page.request.post(base, { data: payload });
  expect(created.status()).toBe(201);
  const event: CalendarEvent = (await created.json()).data;
  expect((await request.get(base)).status()).toBe(401);
  const context = await browser.newContext({
    extraHTTPHeaders: { "X-Forwarded-For": `10.${[...randomBytes(3)].join(".")}` },
  });
  try {
    const other = await context.newPage();
    const otherGroup = (await setup(other)).group;
    expect((await (await other.request.get(base)).json()).data).toEqual([]);
    for (const url of [`${base}/${event.id}`, `${base}/${event.id}/export`])
      expect((await other.request.get(url)).status()).toBe(404);
    // A link says which group it is of, as another tab may have opened another: one they aren't in is refused.
    expect((await page.request.get(`${base}/${event.id}/export?group=${group.id}`)).status()).toBe(200);
    for (const p of [page, other])
      expect(
        (await p.request.get(`${base}/${event.id}/export?group=${p === page ? otherGroup.id : group.id}`)).status(),
      ).toBe(403);
    // There is no whole-calendar export, for anyone.
    for (const p of [page, other]) expect((await p.request.get(`${base}/export`)).status()).toBe(404);
    expect((await other.request.patch(`${base}/${event.id}`, { data: payload })).status()).toBe(404);
    expect((await other.request.delete(`${base}/${event.id}`)).status()).toBe(404);
    expect((await other.request.post(base, { data: payload })).status()).toBe(400);
    await other.request.post(`/api/planner/spaces/${otherGroup.id}/leave`, { data: {} });
    const code = (await (await page.request.post(`/api/planner/spaces/${group.id}/invites`, { data: {} })).json()).data
      .code;
    await other.request.post("/api/planner/spaces/join", { data: { code } });
    expect((await (await other.request.get(base)).json()).data).toHaveLength(1);
    const memberGroup: Group = (await (await other.request.get("/api/planner/spaces")).json()).data;
    const member = memberGroup.members.find((m) => m.id !== group.ownerId)!;
    expect(
      (
        await other.request.patch(`${base}/${event.id}`, {
          data: { ...payload, assigneeIds: [group.ownerId, member.id] },
        })
      ).status(),
    ).toBe(200);
    // For both of them now: the owner and the member who joined.
    expect((await (await page.request.get(`${base}/${event.id}`)).json()).data.assigneeIds).toHaveLength(2);
    await other.request.post(`/api/planner/spaces/${group.id}/leave`, { data: {} });
    expect((await other.request.get(`${base}/${event.id}`)).status()).toBe(403);
    // Leaving took the member off it; the owner is still on it.
    expect((await (await page.request.get(`${base}/${event.id}`)).json()).data.assigneeIds).toEqual([group.ownerId]);
    expect(
      (
        await page.request.patch(`${base}/${event.id}`, { data: { ...payload, isGroup: true, assigneeIds: [] } })
      ).status(),
    ).toBe(200);
    // Group events have nobody in particular, and the rest someone.
    expect((await page.request.patch(`${base}/${event.id}`, { data: { ...payload, assigneeIds: [] } })).status()).toBe(
      400,
    );
  } finally {
    await context.close();
  }
});

test("calendar uses Lisbon in a different browser timezone, stores UTC, rejects DST gaps and chooses repeated times", async ({
  page,
}) => {
  const { group } = await setup(page);
  await add(page, "Summer lunch", "All", "2026-07-10");
  let events: CalendarEvent[] = (await (await page.request.get(base)).json()).data;
  expect(events[0].startsAt).toBe("2026-07-10T08:30:00.000Z");
  await withDatabase(async (db) => {
    const row = (await db.query("SELECT starts_at FROM events WHERE id=$1", [events[0].id])).rows[0];
    expect(row.starts_at.toISOString()).toBe(events[0].startsAt);
  });
  await openForm(page);
  await page.getByLabel("Event title", { exact: true }).fill("Clock change");
  await setDate(page, "Start date", "2026-03-29");
  await setDate(page, "End date", "2026-03-29");
  await setTime(page, "Start time", "01:30");
  await setTime(page, "End time", "03:00");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("does not exist");
  await setDate(page, "Start date", "2026-10-25");
  await setDate(page, "End date", "2026-10-25");
  await page.getByLabel("Start occurrence").selectOption("1");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The calendar stays where it was, and offers to go there.
  await showIt(page);
  events = (await (await page.request.get(base)).json()).data;
  expect(events.find((e) => e.title === "Clock change")!.startsAt).toBe("2026-10-25T01:30:00.000Z");
  await page.getByRole("button", { name: /^(?:\d\d:\d\d )?Clock change,/ }).click();
  await page.getByRole("button", { name: "Edit event", exact: true }).click();
  await expect(page.getByLabel("Start occurrence")).toHaveValue("1");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const invalid = {
    title: "Invalid",
    startsAt: "2026-02-30T08:00:00Z",
    endsAt: "2026-03-03T09:00:00Z",
    isGroup: false,
    assigneeIds: [group.ownerId],
  };
  expect((await page.request.post(base, { data: invalid })).status()).toBe(400);
  expect((await page.request.post(base, { data: { ...invalid, startsAt: "2026-03-04T09:00:00Z" } })).status()).toBe(
    400,
  );
  expect(
    (await page.request.post(base, { data: invalid, headers: { origin: "https://elsewhere.example" } })).status(),
  ).toBe(403);
});

test("a tap on a day or an hour adds an event then; all-day events have no times, and export as dates", async ({
  page,
}) => {
  const { group } = await setup(page);
  const month = localParts(new Date()).date.slice(0, 8);
  const [first, last, after] = [15, 17, 18].map((day) => `${month}${day}`);
  // A tap on a day of the month, away from its number: a new event that day; in the form, at 09:00.
  const cell = page.locator(`[data-cell="${first}"]`);
  await expect(
    cell.getByRole("button", {
      name: `${dateLabel(first, { weekday: "long", day: "numeric", month: "long" })}, add event`,
    }),
  ).toBeVisible();
  const box = (await cell.boundingBox())!;
  await cell.click({ position: { x: box.width / 2, y: box.height - 6 } });
  await page.getByRole("dialog", { name: "New event" }).getByRole("button", { name: "More options" }).click();
  const dialog = page.getByRole("dialog", { name: "New event" });
  // The day tapped, as dd/mm/yyyy, at 09:00 for an hour: text fields, not the browser's date and time ones.
  await expect(whenField(dialog, "Start date")).toHaveValue(typed(first));
  await expect(whenField(dialog, "End date")).toHaveValue(typed(first));
  await expectTime(dialog, "Start time", "09:00");
  await expectTime(dialog, "End time", "10:00");
  for (const name of ["Start date", "End date", "Start time", "End time"] as const) {
    await expect(whenField(dialog, name)).toHaveAttribute("type", "text");
    await expect(whenField(dialog, name)).toHaveAttribute("inputmode", "numeric");
  }

  // A time, typed: a click selects it all, and its blanks fill in as it's typed; the end moves along, keeping the event's length.
  const startTime = whenField(dialog, "Start time");
  await startTime.click();
  await page.keyboard.type("16");
  await expect(startTime).toHaveValue("16:__");
  await expectTime(dialog, "End time", "10:00");
  await page.keyboard.type("45");
  await expect(startTime).toHaveValue("16:45");
  await expectTime(dialog, "End time", "17:45");
  await setTime(dialog, "End time", "18:15");
  await setTime(dialog, "Start time", "17:00");
  await expectTime(dialog, "End time", "18:30");
  // On the 24-hour clock: 25:00 isn't a time, and the form says so.
  await setTime(dialog, "Start time", "25:00");
  await expect(startTime).toHaveValue("25:00");
  await dialog.getByLabel("Event title", { exact: true }).fill("Holiday");
  await expect(startTime).toHaveAttribute("aria-invalid", "true");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => startTime.evaluate((input: HTMLInputElement) => input.validationMessage))
    .toBe("Enter a time from 00:00 to 23:59, as hh:mm.");
  await setTime(dialog, "Start time", "17:00");
  await expect(startTime).not.toHaveAttribute("aria-invalid", "true");

  // A date, typed: dd/mm/yyyy while empty, its blanks once focused; Backspace takes a digit, separators and all.
  const endDate = whenField(dialog, "End date");
  await endDate.click();
  await page.keyboard.press("Backspace");
  await expect(endDate).toHaveValue("__/__/____");
  await page.keyboard.type("1");
  await expect(endDate).toHaveValue("1_/__/____");
  await page.keyboard.type(`${typed(last).slice(1, 2)}${typed(last).slice(3, 5)}`);
  await expect(endDate).toHaveValue(`${typed(last).slice(0, 6)}____`);
  await page.keyboard.press("Backspace");
  await expect(endDate).toHaveValue(`${typed(last).slice(0, 4)}_/____`);
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(endDate).toHaveValue("__/__/____");
  await startTime.focus();
  await expect(endDate).toHaveValue("");
  await expect(endDate).toHaveAttribute("placeholder", "dd/mm/yyyy");
  await expect(endDate).toHaveAttribute("aria-invalid", "true");
  // Not a real date (31 February) isn't one either.
  await endDate.fill(`31/02/${first.slice(0, 4)}`);
  await expect
    .poll(() => endDate.evaluate((input: HTMLInputElement) => input.validationMessage))
    .toBe("Enter a date as dd/mm/yyyy.");

  // All day: no times.
  await dialog.getByRole("switch", { name: "All day" }).check();
  await expect(whenField(dialog, "Start time")).toHaveCount(0);
  await expect(whenField(dialog, "End time")).toHaveCount(0);
  await setDate(dialog, "End date", last);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // One bar across its days (one for each week they're in), as All day; it runs from the first day's
  // midnight to the one after the last.
  const days = [first, `${month}16`, last];
  const mondayOf = (date: string) => {
    const day = new Date(`${date}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
  };
  const weeks = new Set(days.map(mondayOf)).size;
  const bars = page.getByRole("button", { name: /^Holiday, All day, / });
  await expect(bars).toHaveCount(weeks);
  const dayWidth = (await cell.boundingBox())!.width;
  const widest = Math.max(...(await bars.evaluateAll((all) => all.map((bar) => bar.getBoundingClientRect().width))));
  // Days in one week: the bar crosses them all.
  expect(widest).toBeGreaterThan(dayWidth * (weeks === 1 ? 2.5 : 1.5) - 4);
  const events: CalendarEvent[] = (await (await page.request.get(base)).json()).data;
  expect(events).toEqual([
    expect.objectContaining({
      title: "Holiday",
      allDay: true,
      startsAt: localInstants(first, "00:00")[0],
      endsAt: localInstants(after, "00:00")[0],
    }),
  ]);

  // Its dialog: the days and All day; exported as whole days.
  await page
    .getByRole("button", { name: /^Holiday,/ })
    .first()
    .click();
  const event = page.getByRole("dialog", { name: "Holiday" });
  await expect(event).toContainText("All day");
  const ics = await download(page, "Apple or Outlook (.ics)");
  expect(ics).toContain(`DTSTART;VALUE=DATE:${first.replace(/-/g, "")}\r\n`);
  expect(ics).toContain(`DTEND;VALUE=DATE:${after.replace(/-/g, "")}\r\n`);
  const link = await googleLink(page);
  expect(link.searchParams.get("dates")).toBe(`${first.replace(/-/g, "")}/${after.replace(/-/g, "")}`);
  // Its form opens with All day on.
  await event.getByRole("button", { name: "Edit event" }).click();
  const edit = page.getByRole("dialog", { name: "Edit event" });
  await expect(edit.getByRole("switch", { name: "All day" })).toBeChecked();
  await page.goBack();
  await expect(edit).toBeHidden();
  await expect(event).toBeHidden();

  // The API takes all-day events only from midnight to midnight.
  const payload = { title: "Odd", isGroup: false, assigneeIds: [group.members[0].id], allDay: true };
  expect(
    (
      await page.request.post(base, {
        data: { ...payload, startsAt: "2026-07-10T08:00:00.000Z", endsAt: "2026-07-11T08:00:00.000Z" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await page.request.post(base, {
        data: { ...payload, startsAt: "2026-07-09T23:00:00.000Z", endsAt: "2026-07-10T23:00:00.000Z", allDay: "yes" },
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await page.request.post(base, {
        data: { ...payload, startsAt: "2026-07-09T23:00:00.000Z", endsAt: "2026-07-10T23:00:00.000Z" },
      })
    ).status(),
  ).toBe(201);
});

test("the week: events among their hours, side by side where they overlap; a day or more over them; a click at an hour adds an event then", async ({
  page,
}) => {
  const { group } = await setup(page);
  const me = group.members[0];
  const today = localParts(new Date()).date;
  const at = (time: string) => localInstants(today, time)[0];
  for (const data of [
    { title: "Standup", startsAt: at("09:00"), endsAt: at("10:00"), isGroup: true },
    { title: "Dentist", startsAt: at("09:30"), endsAt: at("11:00"), isGroup: false, assigneeIds: [me.id] },
    { title: "Holiday", ...allDayInstants(today, today), allDay: true, isGroup: true },
  ])
    expect((await page.request.post(base, { data })).status()).toBe(201);

  await page.getByRole("button", { name: "Week", exact: true }).click();
  const week = page.getByRole("region", { name: "week calendar", exact: true });
  await expect(week).toBeVisible();
  // Its heading is its days: "14 – 20 December 2026" (or across two months, "28 Dec – 3 Jan 2027").
  const monday = datePlus(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
  await expect(page.getByRole("heading", { level: 2 })).toContainText(
    dateLabel(datePlus(monday, 6), { day: "numeric", month: "long", year: "numeric" }),
  );
  // Two that overlap, side by side and as wide as each other, each as tall as it is long.
  const standup = week.getByRole("button", { name: /^Standup, 09:00 – 10:00, Group/ });
  const dentist = week.getByRole("button", { name: new RegExp(`^Dentist, 09:30 – 11:00, ${me.name}`) });
  await expect(standup).toBeVisible();
  // It opens with now in view, so in the evening these are up under the row of whole days: back to 07:00.
  await week.evaluate((box) => {
    const day = box.querySelector<HTMLElement>("[class*='dayColumn']")!;
    box.scrollTop = (7 * day.offsetHeight) / 24 - 10;
  });
  const [a, b] = [(await standup.boundingBox())!, (await dentist.boundingBox())!];
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width - 1);
  expect(Math.abs(a.width - b.width)).toBeLessThan(2);
  const hour = a.height + 2;
  expect((b.height + 2) / hour).toBeCloseTo(1.5, 1);
  // A whole day's, over the hours, without times.
  const holiday = week.getByRole("button", { name: /^Holiday, All day, Group/ });
  await expect(holiday).toBeVisible();
  expect((await holiday.boundingBox())!.y).toBeLessThan(a.y);

  // A click among the hours, at 14:10: an event that day, from 14:00, unless its words say when.
  await page.mouse.click(a.x + 4, a.y - 1 + 5 * hour + hour / 6);
  const quick = page.getByRole("dialog", { name: "New event" });
  const read = quick.getByRole("list", { name: "When and who" });
  await quick.getByLabel("The event, in your words").fill("Dentist 5pm");
  await expect(read).toContainText("17:00 – 18:00");
  await quick.getByLabel("The event, in your words").fill("Dentist");
  await expect(read).toContainText("14:00 – 15:00");
  await quick.getByRole("button", { name: "More options" }).click();
  const dialog = page.getByRole("dialog", { name: "New event" });
  await expect(whenField(dialog, "Start date")).toHaveValue(typed(today));
  await expectTime(dialog, "Start time", "14:00");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // ‹ and › go a week at a time; Today comes back.
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await expect(standup).toHaveCount(0);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(standup).toBeVisible();
  // The view picked is kept on this device: a reload opens on the week.
  await page.reload();
  await expect(page.getByRole("region", { name: "week calendar", exact: true })).toBeVisible();
});

test("the calendars: one unchecked hides its events in every view, on this device; the small month goes to a day", async ({
  page,
  browser,
}) => {
  const { group } = await setup(page);
  const me = group.members[0];
  // Together is there once there are two.
  await expect(page.getByRole("checkbox", { name: me.name!, exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Together", exact: true })).toHaveCount(0);
  const context = await browser.newContext({
    extraHTTPHeaders: { "X-Forwarded-For": `10.${[...randomBytes(3)].join(".")}` },
  });
  const other = await context.newPage();
  await setup(other);
  const { code } = (await (await page.request.post(`/api/planner/spaces/${group.id}/invites`, { data: {} })).json())
    .data;
  expect((await other.request.post("/api/planner/spaces/join", { data: { code } })).ok()).toBe(true);
  await context.close();
  const today = localParts(new Date()).date;
  const at = (time: string) => localInstants(today, time)[0];
  for (const data of [
    { title: "Morning walk", startsAt: at("08:00"), endsAt: at("09:00"), isGroup: false, assigneeIds: [me.id] },
    { title: "Dinner together", startsAt: at("20:00"), endsAt: at("21:00"), isGroup: true },
  ])
    expect((await page.request.post(base, { data })).status()).toBe(201);
  await page.reload();
  await showMonth(page);
  const sidebar = page.getByRole("complementary", { name: "Days and calendars" });
  const calendars = sidebar.getByRole("group", { name: "Calendars" });
  const walk = page.getByRole("button", { name: /^(?:\d\d:\d\d )?Morning walk,/ });
  const dinner = page.getByRole("button", { name: /^(?:\d\d:\d\d )?Dinner together,/ });
  await expect(walk).toBeVisible();
  await calendars.getByRole("checkbox", { name: me.name!, exact: true }).uncheck();
  await expect(walk).toHaveCount(0);
  await expect(dinner).toBeVisible();
  for (const view of ["Week", "Agenda"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await unfold(dinner);
    await expect(dinner).toBeVisible();
    await expect(walk).toHaveCount(0);
  }
  // Kept on this device.
  await page.reload();
  await expect(calendars.getByRole("checkbox", { name: me.name!, exact: true })).not.toBeChecked();
  await unfold(dinner);
  await expect(dinner).toBeVisible();
  await expect(walk).toHaveCount(0);
  await calendars.getByRole("checkbox", { name: "Together", exact: true }).uncheck();
  await expect(dinner).toHaveCount(0);
  await calendars.getByRole("checkbox", { name: me.name!, exact: true }).check();
  await unfold(walk);
  await expect(walk).toBeVisible();

  // The small month pages on its own; a day picked moves the calendar there (the agenda starts on it).
  const mini = sidebar.getByRole("region", { name: "Go to a day" });
  const next = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  await mini
    .getByRole("button", {
      name: `Show ${dateLabel(next.toISOString().slice(0, 10), { month: "long", year: "numeric" })}`,
    })
    .click();
  const tenth = `${next.toISOString().slice(0, 7)}-10`;
  await mini
    .getByRole("button", {
      name: new RegExp(`^${dateLabel(tenth, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`),
    })
    .click();
  await expect(
    page.getByText(`Nothing planned from ${dateLabel(tenth, { day: "numeric", month: "long", year: "numeric" })} on.`),
  ).toBeVisible();
  await page.getByRole("button", { name: "Month", exact: true }).click();
  await expect(page.getByRole("heading", { level: 2 })).toContainText(
    dateLabel(tenth, { month: "long", year: "numeric" }),
  );
});

test("on a phone, the period's name opens the small month and the calendars in a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { group } = await setup(page);
  const me = group.members[0];
  const today = localParts(new Date()).date;
  expect(
    (
      await page.request.post(base, {
        data: {
          title: "Morning walk",
          startsAt: localInstants(today, "08:00")[0],
          endsAt: localInstants(today, "09:00")[0],
          isGroup: false,
          assigneeIds: [me.id],
        },
      })
    ).status(),
  ).toBe(201);
  await page.reload();
  await showMonth(page);
  // No week on a phone.
  const views = page.getByRole("group", { name: "Calendar view" });
  await expect(views.getByRole("button")).toHaveCount(2);
  await expect(views.getByRole("button", { name: "Week", exact: true })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "Days and calendars" })).toHaveCount(0);
  await page.getByRole("heading", { level: 2 }).getByRole("button").click();
  const sheet = page.getByRole("dialog", { name: "Calendars" });
  await sheet.getByRole("checkbox", { name: me.name!, exact: true }).uncheck();
  await page.goBack();
  await expect(sheet).toBeHidden();
  // A day whose events are hidden isn't a free one, and says so.
  const list = page.getByRole("region", { name: "Today" });
  await expect(list).toContainText("1 is in calendars you’ve hidden.");
  await expect(list).not.toContainText("Nothing planned");
  await expect(page.getByRole("button", { name: /, 1 in hidden calendars$/ })).toBeVisible();
  await page.getByRole("button", { name: "Agenda", exact: true }).click();
  await expect(page.getByText("Nothing showing from today on.")).toBeVisible();
  await page.getByRole("button", { name: "Show all calendars" }).click();
  await unfold(page.getByRole("button", { name: /^(?:\d\d:\d\d )?Morning walk,/ }));
  await expect(page.getByRole("button", { name: /^(?:\d\d:\d\d )?Morning walk,/ })).toBeVisible();
});

test("on a computer too, quick add writes an event, warns of a clash and takes several days, in Portuguese as well", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  const tomorrow = datePlus(localParts(new Date()).date, 1);
  const at = (time: string) => localInstants(tomorrow, time)[0];
  const lunch = { title: "Lunch", startsAt: at("13:00"), endsAt: at("14:00"), isGroup: true };
  expect((await page.request.post(base, { data: lunch })).status()).toBe(201);
  const sheet = page.getByRole("dialog", { name: "New event" });
  const words = sheet.getByLabel("The event, in your words");
  const read = sheet.getByRole("list", { name: "When and who" });
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await words.fill("Dentist tomorrow 1:30pm to 3");
  await expect(read).toContainText("13:30 – 15:00");
  await expect(sheet.getByRole("status")).toHaveText("Clashes with “Lunch”, 13:00 – 14:00");
  await words.fill("Dentista amanhã às 20h30");
  await expect(sheet).toContainText("Title: Dentista");
  await expect(read).toContainText("20:30 – 21:30");
  await expect(sheet.getByRole("status")).toHaveText("You're free then");
  await words.press("Enter");
  await expect(sheet).toBeHidden();

  // Several days in a row are one event, all day.
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await words.fill("Trip 27-30 dec");
  await expect(read).toContainText(/27 Dec .* – 30 Dec /);
  await expect(read).toContainText("All day");
  await words.press("Enter");
  await expect(sheet).toBeHidden();
  const saved = (await (await page.request.get(base)).json()).data as CalendarEvent[];
  const trip = saved.find((event) => event.title === "Trip")!;
  expect(trip.allDay).toBe(true);
  expect(Date.parse(trip.endsAt) - Date.parse(trip.startsAt)).toBeGreaterThan(3 * 86_400_000);
});

test("on a phone, the agenda has the week's days over it, and quick add writes an event as it would be said", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  const today = localParts(new Date()).date;
  const tomorrow = datePlus(today, 1);
  const named = (day: string) =>
    `${dateLabel(day, { weekday: "short" })} ${dateLabel(day, { day: "numeric", month: "long" })}`;
  // A phone opens on it.
  await expect(agendaOf(page)).toBeVisible();
  // The week's days, the agenda's first (today) picked; another starts the agenda on it.
  const strip = page.getByRole("group", { name: "Days of the week" });
  await expect(strip.getByRole("button")).toHaveCount(7);
  await expect(strip.getByRole("button", { name: new RegExp(`^${named(today)}`) })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Quick add: read as it's typed, into its day, its time and who it's for, and whether they're free.
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "New event" });
  const words = sheet.getByLabel("The event, in your words");
  await expect(words).toBeFocused();
  await words.fill("Dentist tomorrow 9:30-10:15");
  const read = sheet.getByRole("list", { name: "When and who" });
  await expect(read).toContainText(dateLabel(tomorrow, { day: "numeric", month: "short" }));
  await expect(read).toContainText("09:30 – 10:15");
  await expect(read).toContainText("You");
  await expect(sheet.getByRole("status")).toHaveText("You're free then");
  await sheet.getByRole("button", { name: "Add event", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: /^(?:Dentist, 09:30|09:30 Dentist,)/ })).toBeVisible();

  // An event of the whole day isn't "free"; how often it repeats is read too.
  const whole = await page.request.post(base, {
    data: { title: "Day off", ...allDayInstants(tomorrow, tomorrow), allDay: true, isGroup: true, assigneeIds: [] },
  });
  expect(whole.status()).toBe(201);
  await page.reload();
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await words.fill("Call tomorrow 8pm");
  await expect(sheet.getByRole("status")).toHaveText("“Day off” is on all that day");
  await words.fill("Yoga every tuesday 6pm");
  await expect(sheet).toContainText("Title: Yoga");
  await expect(read).toContainText("Every week on Tuesday");
  // A tap outside doesn't lose what was typed; the × still closes it.
  await page.mouse.click(195, 5);
  await expect(words).toHaveValue("Yoga every tuesday 6pm");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();
  // Not even that loses it: it is there the next time.
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await expect(words).toHaveValue("Yoga every tuesday 6pm");
  await sheet.getByRole("button", { name: "Start over" }).click();
  await expect(words).toHaveValue("");
  await sheet.getByRole("button", { name: "Close" }).click();
  await expect(sheet).toBeHidden();

  // A word read as a day can be kept in the title instead.
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await words.fill("Buy the cake tomorrow");
  await sheet.getByRole("button", { name: "Keep “tomorrow” in the title" }).click();
  await expect(sheet).toContainText("Title: Buy the cake tomorrow");
  await expect(read).toContainText("All day");
  // More options: the whole form, filled in from it. (Emptied first: the words kept go with the last line.)
  await words.clear();
  await words.fill("Lunch tomorrow 1pm");
  await sheet.getByRole("button", { name: "More options", exact: true }).click();
  const form = page.getByRole("dialog", { name: "New event" });
  await expect(form.getByLabel("Event title", { exact: true })).toHaveValue("Lunch");
  await expectTime(form, "Start time", "13:00");
  await expectTime(form, "End time", "14:00");
  await expect(whenField(form, "Start date")).toHaveValue(typed(tomorrow));
  // In quick add's place: back goes to the agenda.
  await page.goBack();
  await expect(form).toBeHidden();
  await expect(sheet).toBeHidden();
  // Another day, from the strip (when tomorrow is in this week).
  const next = strip.getByRole("button", { name: new RegExp(`^${named(tomorrow)}`) });
  if (await next.count()) {
    await next.click();
    await expect(next).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { level: 3, name: "Tomorrow" })).toBeVisible();
  }
});

test("the agenda: what is on now is on a card with the time left, and the next one says how soon it is", async ({
  page,
}) => {
  await setup(page);
  const at = (time: string) => localInstants("2027-01-12", time)[0];
  for (const data of [
    { title: "On now", startsAt: at("13:30"), endsAt: at("14:30"), isGroup: true },
    { title: "Soon", startsAt: at("16:00"), endsAt: at("17:00"), isGroup: true },
  ])
    expect((await page.request.post(base, { data })).status()).toBe(201);
  await page.clock.install({ time: new Date(at("14:00")) });
  await page.reload();
  await page.getByRole("button", { name: "Agenda", exact: true }).click();
  const today = page.getByRole("region", { name: "Today" });
  await expect(today.getByText("Now", { exact: true })).toBeVisible();
  await expect(today).toContainText(/(29|30) min left/);
  // Only the next one is a row under it.
  await expect(today.getByRole("listitem")).toHaveCount(1);
  await expect(today.getByRole("listitem")).toContainText(/Soon.*in 2 h/);
  // The card opens it, as a row does.
  await today.getByRole("button", { name: /^(?:\d\d:\d\d )?On now,/ }).click();
  await expect(page.getByRole("dialog", { name: "On now" })).toBeVisible();
});

test("a deleted event stays deleted when the page is left; what someone else changed meanwhile isn't undone by Save", async ({
  page,
}) => {
  const { group } = await setup(page);
  const today = localParts(new Date()).date;
  const at = (time: string) => localInstants(today, time)[0];
  const event = { title: "Cinma", startsAt: at("20:00"), endsAt: at("21:00"), allDay: false, isGroup: false };
  const body = { ...event, assigneeIds: [group.members[0].id] };
  const { id } = (await (await page.request.post(base, { data: body })).json()).data as CalendarEvent;
  const now = async () => (await (await page.request.get(`${base}/${id}`)).json()).data as CalendarEvent;
  const dialog = page.getByRole("dialog");
  const edit = async () => {
    await page.goto(`/calendar?p=event:${id}`);
    await dialog.getByRole("button", { name: "Edit event" }).click();
  };

  // The title here and the time there: both stay.
  await edit();
  await dialog.getByLabel("Event title", { exact: true }).fill("Cinema");
  const later = { ...body, startsAt: at("21:30"), endsAt: at("22:30") };
  expect((await page.request.patch(`${base}/${id}`, { data: later })).ok()).toBe(true);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(now).toMatchObject({ title: "Cinema", startsAt: later.startsAt, endsAt: later.endsAt });

  // The time in both: Save says so, and saving again puts this one.
  await edit();
  await setTime(dialog, "Start time", "18:00");
  const earlier = { ...body, title: "Cinema", startsAt: at("19:00"), endsAt: at("20:00") };
  expect((await page.request.patch(`${base}/${id}`, { data: earlier })).ok()).toBe(true);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "The time of this event changed while you were editing it. Save again to put yours",
  );
  expect((await now()).startsAt).toBe(earlier.startsAt);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await now()).startsAt).toBe(at("18:00"));

  // Deleted, and the page left before its Undo has gone.
  await page.goto(`/calendar?p=event:${id}`);
  await deleteEvent(page);
  await expect(page.getByRole("status").filter({ hasText: "Deleted “Cinema”" })).toBeVisible();
  await page.reload();
  await expect.poll(async () => (await page.request.get(`${base}/${id}`)).status()).toBe(404);
});

test("an event whose answer is lost is asked for again and made once; meanwhile the calendar has it and says it waits", async ({
  page,
}) => {
  const { user } = await setup(page);
  let sent = 0;
  await page.route(`**${base}`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    // The server adds it, but its first answers never arrive.
    await route.fetch();
    if (sent++ < 2) await route.abort();
    else await route.continue();
  });
  await add(page, "Dentist", user.name);
  await expect(page.getByRole("button", { name: /^(?:Dentist, 09:30|09:30 Dentist,)/ })).toBeVisible();
  const waiting = page.getByRole("status").filter({ hasText: "1 change waiting to be sent." });
  await expect(waiting).toBeVisible();
  await expect(waiting).toBeHidden();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
  await page.unrouteAll({ behavior: "wait" });
  const events = (await (await page.request.get(base)).json()).data as CalendarEvent[];
  expect(events.map((event) => event.title)).toEqual(["Dentist"]);
});

test("a calendar left open overnight is on the new day: a new event is for today, not yesterday", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date(localInstants("2027-01-12", "21:00")[0]) });
  await page.reload();
  await showMonth(page);
  const day = (label: string) => page.getByRole("button", { name: new RegExp(`^${label}`) });
  await expect(day("Tuesday 12 January")).toHaveAttribute("aria-pressed", "true");
  await page.clock.fastForward("11:00:00");
  await expect(day("Wednesday 13 January")).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await page.getByLabel("The event, in your words").fill("Dentist 10am");
  await expect(page.getByRole("list", { name: "When and who" })).toContainText("13 Jan");
});

test("without a mouse: Skip to content, N adds an event, and the days are one stop with arrow keys", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "for a keyboard");
  await setup(page);
  await showMonth(page);
  await page.goto("/calendar");
  const month = page.getByRole("region", { name: "month calendar", exact: true }).getByRole("grid");
  await expect(month).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "New event" });
  // N is only an n until the focus is in the page.
  await page.keyboard.press("n");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("n");
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("n");
  await expect(dialog).toBeVisible();
  // In a field it is typed.
  const words = dialog.getByLabel("The event, in your words");
  await words.fill("");
  await words.press("n");
  await expect(words).toHaveValue("n");
  await page.goto("/calendar");
  await expect(month).toBeVisible();

  // By Tab alone, the button is a few presses away, before the days.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  const button = page.getByRole("button", { name: "Add event", exact: true });
  let presses = 0;
  while (presses < 12 && !(await button.evaluate((element) => element === document.activeElement))) {
    await page.keyboard.press("Tab");
    presses += 1;
  }
  await expect(button).toBeFocused();

  // The days: one of them for Tab, and the arrows from there.
  const days = month.locator("button[data-day]");
  // The weeks of the month, whole.
  expect([28, 35, 42]).toContain(await days.count());
  await expect(month.locator("button[data-day][tabindex='0']")).toHaveCount(1);
  await days.nth(8).focus();
  await page.keyboard.press("ArrowRight");
  await expect(days.nth(9)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(days.nth(16)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(days.nth(14)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
});

/** A new event from the API, as the form would make it. */
async function make(page: Page, group: Group, data: Partial<CalendarEvent> & { title: string }) {
  const today = localParts(new Date()).date;
  const created = await page.request.post(base, {
    data: {
      startsAt: localInstants(today, "10:00")[0],
      endsAt: localInstants(today, "11:00")[0],
      isGroup: false,
      assigneeIds: [group.members[0].id],
      ...data,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()).data as CalendarEvent;
}
const agendaOf = (page: Page) => page.getByRole("region", { name: "agenda calendar", exact: true });

test("an event repeats: made in the form, one date changed alone, the later ones deleted, with Undo", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Agenda", exact: true }).click();
  await openForm(page);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Event title", { exact: true }).fill("Class");
  await addToIt(dialog, "Repeat");
  await dialog.getByLabel("Repeat?").selectOption("Every week");
  await dialog.getByLabel("Until").selectOption("A date");
  // Four weeks: today's and the three after it.
  await dialog.getByLabel("Last date", { exact: true }).fill(typed(datePlus(localParts(new Date()).date, 21)));
  await expect(dialog).toContainText(/Every week on \w+day, until /);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const classes = agendaOf(page).getByRole("button", { name: /^(?:\d\d:\d\d )?Class,/ });
  // Today's may be over by now, and folded.
  const todays = (name: RegExp) => page.getByRole("region", { name: "Today" }).getByRole("button", { name });
  await unfold(todays(/^(?:\d\d:\d\d )?Class,/));
  await expect(classes).toHaveCount(4);

  // Only the second one.
  await classes.nth(1).click();
  await expect(dialog).toContainText("Every week on");
  await dialog.getByRole("button", { name: "Edit event" }).click();
  const which = dialog.getByLabel("Which ones?");
  await expect(which).toHaveValue("this");
  await expect(dialog.getByLabel("Repeat?")).toHaveCount(0);
  await dialog.getByLabel("Event title", { exact: true }).fill("Exam");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(classes).toHaveCount(3);
  await expect(agendaOf(page).getByRole("button", { name: /^(?:\d\d:\d\d )?Exam,/ })).toHaveCount(1);

  // The third one and the ones after it, from its place on.
  await classes.nth(1).click();
  await deleteEvent(page);
  await dialog.getByRole("button", { name: "This one and the ones after it" }).click();
  await expect(classes).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(classes).toHaveCount(3);

  // All of them, the one changed alone keeping its own title.
  await classes.nth(0).click();
  await dialog.getByRole("button", { name: "Edit event" }).click();
  await which.selectOption("All of them");
  await dialog.getByLabel("Event title", { exact: true }).fill("Yoga");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(agendaOf(page).getByRole("button", { name: /^(?:\d\d:\d\d )?Yoga,/ })).toHaveCount(3);
  await page.reload();
  await expect(agendaOf(page).getByRole("button", { name: /^(?:\d\d:\d\d )?Exam,/ })).toBeVisible();
  await unfold(todays(/^(?:\d\d:\d\d )?Yoga,/));
  await expect(agendaOf(page).getByRole("button", { name: /^(?:\d\d:\d\d )?Yoga,/ })).toHaveCount(3);
  await expect(agendaOf(page).getByRole("button", { name: /^(?:\d\d:\d\d )?Exam,/ })).toHaveCount(1);
});

test("an event has a place, a link, notes and a time zone; its date is picked from a calendar", async ({ page }) => {
  await setup(page);
  await openForm(page);
  const dialog = page.getByRole("dialog", { name: "New event" });
  await dialog.getByLabel("Event title", { exact: true }).fill("Broadway");
  await setDate(dialog, "Start date", "2027-07-05");
  await expect(dialog.getByRole("group", { name: "Starts" })).toContainText("Mon");
  await dialog.getByRole("button", { name: "Pick the start date" }).click();
  const picker = page.getByRole("dialog", { name: "Start date" });
  // Escape closes the calendar alone.
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  await expect(dialog).toBeVisible();
  // From the keyboard: a second click at the same place this soon is taken for a double tap's (second-tap.ts).
  await dialog.getByRole("button", { name: "Pick the start date" }).press("Enter");
  await picker.getByRole("button", { name: "Tuesday, 6 July 2027", exact: true }).click();
  await expect(whenField(dialog, "Start date")).toHaveValue("06/07/2027");
  await expect(whenField(dialog, "End date")).toHaveValue("06/07/2027");
  await setTime(dialog, "Start time", "19:00");
  await addToIt(dialog, "Time zone");
  await dialog.getByLabel("Time zone").selectOption("America/New_York");
  await expect(dialog).toContainText("In Lisbon that is 00:00 – 01:00, the next day.");
  await addToIt(dialog, "Place");
  await expect(dialog.getByLabel("Place", { exact: true })).toBeFocused();
  await dialog.getByLabel("Place", { exact: true }).fill("Pier 3");
  await addToIt(dialog, "Link");
  await dialog.getByLabel("Link", { exact: true }).fill("javascript:alert(1)");
  await addToIt(dialog, "Notes");
  await dialog.getByRole("textbox", { name: "Notes", exact: true }).fill("Seats at https://example.com/seats");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("isn't a website's");
  await dialog.getByLabel("Link", { exact: true }).fill("example.com/tickets");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await showIt(page);
  await page.getByRole("button", { name: /^00:00 Broadway, 19:00 in New York/ }).click();
  const event = page.getByRole("dialog", { name: "Broadway" });
  await expect(event).toContainText("19:00 – 20:00 in New York");
  await expect(event).toContainText("00:00 – 01:00 in Lisbon");
  await expect(event).toContainText("Pier 3");
  await expect(event.getByRole("link", { name: "example.com/tickets" })).toHaveAttribute(
    "href",
    "https://example.com/tickets",
  );
  await expect(event.getByRole("link", { name: "https://example.com/seats" })).toBeVisible();
  const ics = await download(page, "Apple or Outlook (.ics)");
  expect(ics).toContain("LOCATION:Pier 3\r\n");
  expect(ics).toContain("URL:https://example.com/tickets\r\n");
});

test("what is typed in the event form is there again after Escape and a reload, until it is saved or started over", async ({
  page,
}) => {
  await setup(page);
  const dialog = page.getByRole("dialog");
  const title = dialog.getByLabel("Event title", { exact: true });
  await openForm(page);
  await title.fill("Long story");
  await addToIt(dialog, "Notes");
  await dialog.getByRole("textbox", { name: "Notes", exact: true }).fill("Chapter one");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await dialog.getByRole("button", { name: "Carry on with it" }).click();
  await expect(title).toHaveValue("Long story");
  await page.reload();
  await expect(title).toHaveValue("Long story");
  await expect(dialog.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue("Chapter one");
  await expect(dialog).toContainText("Kept from before, not saved yet.");
  await dialog.getByRole("button", { name: "Start over" }).click();
  await expect(title).toHaveValue("");
  await title.fill("Short story");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  // Saved: nothing is left of it.
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Carry on with it" })).toHaveCount(0);
});

test("an open calendar shows what changed elsewhere; a form open on an event deleted there keeps its text", async ({
  page,
}) => {
  test.slow();
  const { group } = await setup(page);
  const { id } = await make(page, group, { title: "Dentist" });
  await page.reload();
  const event = page.getByRole("button", { name: /^(?:\d\d:\d\d )?Dentist,/ });
  await expect(event).toBeVisible();
  // Added by someone else: here within its 20 seconds, without touching the page.
  await make(page, group, { title: "Surprise" });
  await expect(page.getByRole("button", { name: /^(?:\d\d:\d\d )?Surprise,/ })).toBeVisible({ timeout: 45_000 });

  await event.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Edit event" }).click();
  await addToIt(dialog, "Notes");
  await dialog.getByRole("textbox", { name: "Notes", exact: true }).fill("Bring the X-rays");
  expect((await page.request.delete(`${base}/${id}`)).ok()).toBe(true);
  await expect(dialog.getByRole("alert")).toContainText("This event has been deleted.", { timeout: 45_000 });
  await expect(dialog.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue("Bring the X-rays");
  await dialog.getByRole("button", { name: "Save as a new event" }).click();
  await expect(dialog).toHaveCount(0);
  const saved = (await (await page.request.get(base)).json()).data as CalendarEvent[];
  expect(saved.find(({ title }) => title === "Dentist")).toMatchObject({ notes: "Bring the X-rays" });
});

test("search finds past and coming events by title, place or note; Today comes back in every view", async ({
  page,
}) => {
  const { group } = await setup(page);
  const on = (day: string) => ({ startsAt: localInstants(day, "10:00")[0], endsAt: localInstants(day, "11:00")[0] });
  await make(page, group, { title: "Ferry", place: "São Jorge", ...on("2025-03-04") });
  await make(page, group, { title: "Hike on Sao Jorge", ...on("2031-03-04") });
  await page.getByRole("button", { name: "Search events" }).click();
  const search = page.getByRole("dialog", { name: "Search events" });
  await search.getByRole("searchbox").fill("sao jorge");
  await expect(search.getByRole("status")).toHaveText("2 events found.");
  await expect(search.getByRole("region", { name: "To come" }).getByRole("button")).toContainText(["Hike"]);
  await search
    .getByRole("region", { name: "Past" })
    .getByRole("button", { name: /^Ferry/ })
    .click();
  await expect(page.getByRole("dialog", { name: "Ferry" })).toContainText("São Jorge");
  await page.goBack();
  await expect(search.getByRole("status")).toHaveText("2 events found.");
  await page.goBack();
  await expect(search).toBeHidden();

  const heading = page.getByRole("heading", { level: 2 });
  const month = dateLabel(localParts(new Date()).date, { month: "long", year: "numeric" });
  for (const view of ["Month", "Agenda"]) {
    await page.getByRole("button", { name: view, exact: true }).click();
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    await expect(heading).not.toContainText(month);
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(heading).toContainText(month);
  }
});

test("tasks due are on the calendar: opened, ticked off with Undo, and hidden as a calendar is", async ({ page }) => {
  await setup(page);
  const tasks = "/api/planner/tasks";
  const list = (await (await page.request.post(`${tasks}/lists`, { data: { name: "House" } })).json()).data;
  const today = localParts(new Date()).date;
  const created = await page.request.post(`${tasks}/lists/${list.id}/tasks`, {
    data: { title: "Pay rent", dueDate: today },
  });
  expect(created.ok(), await created.text()).toBe(true);
  await page.reload();
  const task = page.getByRole("button", { name: "Pay rent, Due, task in House", exact: true });
  await task.click();
  const dialog = page.getByRole("dialog", { name: "Pay rent" });
  await expect(dialog).toContainText("A task in House");
  await expect(dialog.getByRole("link", { name: "Open in Tasks" })).toHaveAttribute("href", /^\/tasks\?p=task%3A/);
  await dialog.getByRole("button", { name: "Tick off" }).click();
  await expect(task).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(task).toBeVisible();
  await page.getByRole("group", { name: "Calendars" }).getByRole("checkbox", { name: "Tasks due" }).uncheck();
  await expect(task).toHaveCount(0);
});

test("an event opened from search, in a month that isn't on screen, is changed and saved from there", async ({
  page,
}) => {
  const { group } = await setup(page);
  const on = (day: string) => ({ startsAt: localInstants(day, "10:00")[0], endsAt: localInstants(day, "11:00")[0] });
  const { id } = await make(page, group, { title: "Ferry", ...on("2025-03-04") });
  await page.getByRole("button", { name: "Search events" }).click();
  const search = page.getByRole("dialog", { name: "Search events" });
  await search.getByRole("searchbox").fill("ferry");
  await search.getByRole("button", { name: /^Ferry/ }).click();
  const dialog = page.getByRole("dialog", { name: /^(Ferry|Edit event)$/ });
  await dialog.getByRole("button", { name: "Edit event" }).click();
  await dialog.getByLabel("Event title", { exact: true }).fill("Boat");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Saved “Boat”" })).toBeVisible();
  await expect
    .poll(async () => ((await (await page.request.get(`${base}/${id}`)).json()).data as CalendarEvent).title)
    .toBe("Boat");
});

test("Move: another day and time in a few taps, for one date of a repeating event or all of them", async ({ page }) => {
  const { group } = await setup(page);
  const today = localParts(new Date()).date;
  const first = datePlus(today, 1);
  const at = (day: string, time: string) => localInstants(day, time)[0];
  const { id } = await make(page, group, {
    title: "Class",
    startsAt: at(first, "18:00"),
    endsAt: at(first, "19:00"),
    repeat: { every: 1, unit: "week", weekdays: [], monthDay: null, until: datePlus(first, 7) },
  });
  await page.reload();
  await page.getByRole("button", { name: "Agenda", exact: true }).click();
  const classes = agendaOf(page).getByRole("button", { name: /^(?:\d\d:\d\d )?Class,/ });
  await expect(classes).toHaveCount(2);
  await classes.first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await dialog.getByRole("button", { name: "15 minutes later" }).click();
  await dialog.getByLabel("Which ones?").selectOption("All of them");
  await dialog.getByRole("button", { name: "Move it" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Moved to 18:15" })).toBeVisible();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 18:15/ })).toHaveCount(2);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 18:00/ })).toHaveCount(2);

  // Only one: it is on its own from then on, and the other stays.
  await classes.first().click();
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await dialog.getByRole("button", { name: "15 minutes earlier" }).click();
  await dialog.getByRole("button", { name: "Move it" }).click();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 17:45/ })).toHaveCount(1);
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 18:00/ })).toHaveCount(1);
  // Sent when the page is left, as its Undo goes with it.
  await page.reload();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 17:45/ })).toHaveCount(1);
  expect(((await (await page.request.get(`${base}/${id}`)).json()).data as CalendarEvent).startsAt).toBe(
    at(first, "17:45"),
  );

  // On another day, the one changed on its own has no place among them: said before they move.
  await agendaOf(page)
    .getByRole("button", { name: /^Class, 18:00/ })
    .click();
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await dialog.locator(`[data-day="${datePlus(first, 6)}"]`).click();
  await expect(dialog).not.toContainText("on its own");
  await dialog.getByLabel("Which ones?").selectOption("All of them");
  await expect(dialog).toContainText("The days change, so the one changed or deleted on its own starts over.");
  // Closed any other way than by its button, nothing moves.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 17:45/ })).toHaveCount(1);
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 18:00/ })).toHaveCount(1);
  // By its button they all move, and Undo has the one changed on its own back too.
  await agendaOf(page)
    .getByRole("button", { name: /^Class, 18:00/ })
    .click();
  await dialog.getByRole("button", { name: "Move", exact: true }).click();
  await dialog.locator(`[data-day="${datePlus(first, 6)}"]`).click();
  await dialog.getByLabel("Which ones?").selectOption("All of them");
  await dialog.getByRole("button", { name: "Move it" }).click();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 17:45/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 17:45/ })).toHaveCount(1);
  await page.reload();
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 17:45/ })).toHaveCount(1);
  await expect(agendaOf(page).getByRole("button", { name: /^Class, 18:00/ })).toHaveCount(1);
});

test("on a computer, an event is dragged to another day; Escape puts it back, and so does Undo", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { group } = await setup(page);
  const month = localParts(new Date()).date.slice(0, 8);
  const [from, to] = [`${month}14`, `${month}17`];
  const at = (day: string, time: string) => localInstants(day, time)[0];
  const { id } = await make(page, group, {
    title: "Dentist",
    startsAt: at(from, "10:00"),
    endsAt: at(from, "11:00"),
  });
  await page.reload();
  await showMonth(page);
  const cell = (day: string) => page.locator(`[data-cell="${day}"]`);
  const on = (day: string) => cell(day).getByRole("button", { name: /^(?:\d\d:\d\d )?Dentist,/ });
  const stored = async () => ((await (await page.request.get(`${base}/${id}`)).json()).data as CalendarEvent).startsAt;
  const carry = async () => {
    const [event, day] = [(await on(from).boundingBox())!, (await cell(to).boundingBox())!];
    await page.mouse.move(event.x + 20, event.y + 8);
    await page.mouse.down();
    await page.mouse.move(day.x + day.width / 2, day.y + day.height / 2, { steps: 8 });
  };
  await expect(on(from)).toBeVisible();
  await carry();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(on(from)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await carry();
  await page.mouse.up();
  await expect(on(to)).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(on(from)).toBeVisible();
  expect(await stored()).toBe(at(from, "10:00"));

  await carry();
  await page.mouse.up();
  await expect(on(to)).toBeVisible();
  await page.mouse.move(5, 5);
  await expect.poll(stored, { timeout: 15_000 }).toBe(at(to, "10:00"));
});

/** Holds the page's own changes to events back, as a slow connection does; the test's own go through. */
async function holdChanges(page: Page, method: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${base}**`, async (route) => {
    if (route.request().method() === method) await released;
    await route.continue();
  });
  return release;
}

test("a change refused after its form closed keeps what was typed, and opens it with theirs beside yours", async ({
  page,
}) => {
  test.slow();
  const { group } = await setup(page);
  const { id } = await make(page, group, { title: "Dentist" });
  const now = async () => (await (await page.request.get(`${base}/${id}`)).json()).data as CalendarEvent;
  const theirs = async (change: object) => {
    const { title, startsAt, endsAt, allDay, isGroup, assigneeIds } = await now();
    const data = { title, startsAt, endsAt, allDay, isGroup, assigneeIds, ...change };
    expect((await page.request.patch(`${base}/${id}`, { data })).ok()).toBe(true);
  };
  await page.goto(`/calendar?p=event:${id}`);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Edit event" }).click();
  await addToIt(dialog, "Notes");
  await dialog.getByLabel("Notes").fill("Bring the X-rays");
  const release = await holdChanges(page, "PATCH");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  // It took too long: the form closes, and the change waits.
  await expect(dialog).toHaveCount(0, { timeout: 15_000 });
  await theirs({ notes: "At the new clinic" });
  release();
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("What you typed in “Dentist” is kept.");
  await alert.getByRole("button", { name: "Open it" }).click();
  await expect(dialog.getByLabel("Notes")).toHaveValue("Bring the X-rays");
  await expect(dialog.getByText("Notes: someone else’s is")).toBeVisible();
  await expect(dialog.getByText("At the new clinic")).toBeVisible();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect((await now()).notes).toBe("Bring the X-rays");
});

test("a series moved while one of its dates is edited: the change goes to the nearest date, on its new day", async ({
  page,
}) => {
  const { group } = await setup(page);
  const at = (day: string, time: string) => localInstants(day, time)[0];
  const weekly = { every: 1, unit: "week" as const, weekdays: [1], monthDay: null, until: null };
  const times = (day: string) => ({ startsAt: at(day, "19:00"), endsAt: at(day, "20:00") });
  const made = await make(page, group, { title: "Class", ...times("2027-02-01"), repeat: weekly });
  const series = made.series!.id;
  await page.goto(`/calendar?p=event:${series}_2027-02-15`);
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Edit event" }).click();
  await setTime(dialog, "Start time", "20:30");
  const was = {
    title: "Class",
    ...times("2027-02-15"),
    allDay: false,
    isGroup: made.isGroup,
    assigneeIds: made.assigneeIds,
  };
  const tuesdays = { ...was, ...times("2027-02-16"), repeat: { ...weekly, weekdays: [2] } };
  const data = { ...tuesdays, was: { ...was, repeat: weekly }, scope: "all", first: made.series!.startsAt };
  expect((await page.request.patch(`${base}/${series}_2027-02-15`, { data })).ok()).toBe(true);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText(/Save changes the nearest one, on 16 Feb( 2027)? \(Tue\)/);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const range = new URLSearchParams({ from: at("2027-02-01", "00:00"), to: at("2027-03-01", "00:00") });
  const events = (await (await page.request.get(`${base}?${range}`)).json()).data as CalendarEvent[];
  expect(events.map(({ startsAt }) => startsAt.slice(5, 16))).toEqual([
    ...["02-02T19:00", "02-09T19:00", "02-16T20:30", "02-23T19:00"],
  ]);
});

test("quick add opened again while its event is sent doesn't offer it twice, and keeps the next one", async ({
  page,
}) => {
  await setup(page);
  // By its role: the sheet on its way out has a copy, hidden.
  const line = page.getByRole("textbox", { name: "The event, in your words" });
  const release = await holdChanges(page, "POST");
  const dialog = page.getByRole("dialog", { name: "New event" });
  await page.getByRole("button", { name: "Add event", exact: true }).first().click();
  await line.fill("Dentist 9am");
  await dialog.getByRole("button", { name: "Add event", exact: true }).click();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "Add event", exact: true }).first().press("Enter");
  await expect(line).toHaveValue("");
  await line.fill("Lunch 1pm");
  release();
  await expect.poll(async () => (await (await page.request.get(base)).json()).data).toHaveLength(1);
  await page.reload();
  await expect(line).toHaveValue("Lunch 1pm");
});

test("while a month or a week loads, its days show grey shapes, not an empty calendar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await setup(page);
  await showMonth(page);
  const grid = page.getByRole("region", { name: /^(month|week) calendar$/ });
  const shapes = grid.locator("[class*='skeleton']");
  await expect(shapes).toHaveCount(0);
  const release = await holdChanges(page, "GET");
  await page.getByRole("button", { name: "Next month", exact: true }).first().click();
  await expect(shapes).not.toHaveCount(0);
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(shapes).not.toHaveCount(0);
  // Scrolled meanwhile, it stays there.
  await grid.evaluate((box) => (box.scrollTop = 120));
  release();
  await expect(shapes).toHaveCount(0);
  expect(await grid.evaluate((box) => box.scrollTop)).toBe(120);
});
