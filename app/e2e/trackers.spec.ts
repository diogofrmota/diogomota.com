import type { Page } from "@playwright/test";
import { datePlus, localParts } from "../lib/calendar";
import { checkView } from "./checks";
import { withDatabase } from "./db";
import { expect, test } from "./fixtures";
import {
  card,
  completedEnded,
  libraryRows,
  mockBase,
  openShows,
  otherPerson,
  section,
  tab,
  userId,
  wholeCard,
} from "./shows";

// What brings one back to Trackers (docs/decisions/0046): the goals for the year, on your
// profile, what a tick reached and how it was, looking back, Pick for me and the friends' cheers.

const harbor = mockBase + 101; // Harbor Lights: 10 and 8 episodes, ended
const orchard = mockBase + 1; // The Quiet Orchard
const today = () => localParts(new Date()).date;

const add = async (page: Page, tmdbId: number, status: string, type = "tv") =>
  expect((await page.request.post("/api/shows/library", { data: { type, tmdbId, status } })).status()).toBe(201);
const progress = async (page: Page, tmdbId: number, currentSeason: number, currentEpisode: number) =>
  expect(
    (await page.request.patch(`/api/shows/library/tv/${tmdbId}`, { data: { currentSeason, currentEpisode } })).ok(),
  ).toBe(true);
/** The goals for the year, on your own profile. */
const goalsOf = (page: Page) => page.getByRole("region", { name: /^Your goals/ });
/** Goals for this year, by their names, in their sheet: set behind its back, the page would have its own for a minute. */
async function setGoals(page: Page, goals: Record<string, number>) {
  await page.goto("/shows?p=goals");
  const sheet = page.getByRole("dialog", { name: "Your goals" });
  await expect(sheet.getByLabel("TV shows")).toBeVisible();
  const years = sheet.getByRole("group", { name: "Year" });
  if (await years.isVisible()) await years.getByText(today().slice(0, 4), { exact: true }).click();
  for (const [name, goal] of Object.entries(goals)) await sheet.getByLabel(name).fill(String(goal));
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/trackers/goals"));
  await sheet.getByRole("button", { name: "Save" }).click();
  expect((await saved).ok()).toBe(true);
  await expect(sheet).toBeHidden();
}

test("a goal for the year is set on your profile, with its bar, and counts what is finished", async ({
  page,
  isMobile,
}) => {
  await openShows(page);
  await add(page, harbor, "watching");
  await page.reload();
  const tick = (episode: string) => page.getByRole("button", { name: `Mark ${episode} of Harbor Lights as watched` });
  await tick("S1 E1").click();
  await expect(tick("S1 E2")).toBeVisible();
  // The Library has nothing of the goals, nor of a streak.
  await expect(page.getByRole("main").getByRole("button", { name: /streak|in a row|goal/i })).toHaveCount(0);

  await tab(page, "Profile").click();
  await expect(goalsOf(page)).toContainText("How many movies, TV shows and books do you want to finish");
  await expect(goalsOf(page).getByRole("progressbar")).toHaveCount(0);
  await checkView(page, "Profile, without goals");
  await goalsOf(page).getByRole("button", { name: "Set a goal" }).click();
  const goals = page.getByRole("dialog", { name: "Your goals" });
  const year = today().slice(0, 4);
  const years = goals.getByRole("group", { name: "Year" });
  if (await years.isVisible()) await years.getByText(year, { exact: true }).click();
  await goals.getByLabel("TV shows").fill("0");
  await goals.getByRole("button", { name: "Save" }).click();
  await expect(goals.getByRole("alert")).toContainText("A goal is a whole number from 1 to");
  await goals.getByLabel("TV shows").fill("1");
  await checkView(page, "Your goals");
  await goals.getByRole("button", { name: "Save" }).click();
  await expect(goals).toBeHidden();
  const bar = goalsOf(page).getByRole("progressbar");
  await expect(bar).toHaveAccessibleName("0 of 1 TV show");
  await expect(bar).toHaveAttribute("aria-valuenow", "0");
  await expect(goalsOf(page).getByRole("button", { name: "Change your goals" })).toBeFocused();

  // The last episode: the goal is reached, and said; the show is asked about where it was.
  await progress(page, harbor, 2, 7);
  // Past the profile, so the goal has loaded before the tick.
  await page.goto("/shows/profile");
  await expect(bar).toHaveAccessibleName("0 of 1 TV show");
  await tab(page, "Library").click();
  await tick("S2 E8").click();
  await expect(page.getByTestId("celebration")).toContainText("Goal reached");
  await expect(page.getByTestId("celebration")).toContainText("Harbor Lights");
  // No confetti with reduced motion, as here (celebrations.spec.ts has it).
  await expect(page.getByTestId("confetti")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Harbor Lights." })).toHaveCount(1);
  const asked = page.getByRole("group", { name: "How was Harbor Lights?" });
  await expect(asked).toBeVisible();
  await expect(card(section(page, completedEnded), "Harbor Lights")).toBeVisible();
  await expect(page.getByTestId("celebration")).toHaveCount(0, { timeout: 15_000 });
  await checkView(page, "Library, how was it");
  await asked.getByRole("button", { name: "I liked it" }).click();
  await expect(asked.getByRole("button", { name: "I liked it" })).toHaveAttribute("aria-pressed", "true");
  await asked.getByRole("button", { name: /^Close/ }).click();
  await expect(asked).toHaveCount(0);

  // Your profile has it all, and looks back.
  await page.goto("/shows/profile");
  await expect(bar).toHaveAccessibleName("1 of 1 TV show");
  await expect(bar).toHaveAttribute("aria-valuenow", "1");
  await expect(goalsOf(page)).toContainText("Reached");
  const mine = page.getByRole("region", { name: /^Your progress/ });
  await expect(mine).toContainText("1 day");
  await expect(mine.getByRole("list", { name: "Badges" }).getByRole("listitem").first()).toBeVisible();
  await checkView(page, "Profile, your progress");
  await page.goto(`/shows/profile?p=recap:${today().slice(0, 7)}`);
  const recap = page.getByRole("dialog", { name: "Looking back" });
  await expect(recap).toContainText("Most watched: Harbor Lights");
  await checkView(page, "Looking back, a month");
  await recap.getByRole("group", { name: "Look back at" }).getByText("Year", { exact: true }).click();
  await expect(recap.getByRole("heading", { name: year })).toBeVisible();
  await expect(recap.getByRole("group", { name: /by month$/ })).toBeVisible();
  await checkView(page, "Looking back, a year");
  if (!isMobile) {
    const download = page.waitForEvent("download");
    await recap.getByRole("button", { name: "Share as a picture" }).click();
    expect((await download).suggestedFilename()).toMatch(/\.png$/);
  }
});

test("the goals are on your profile in each of Trackers' parts, and never on a friend's", async ({ page, browser }) => {
  const user = await openShows(page);
  const friend = await otherPerson(browser);
  expect((await page.request.post("/api/social/friends", { data: { username: friend.user.username } })).ok()).toBe(
    true,
  );
  const me = await userId(user.username);
  expect((await friend.page.request.post(`/api/social/friends/${me}/accept`, { data: {} })).ok()).toBe(true);
  await setGoals(page, { "TV shows": 12, Movies: 30, Books: 1 });
  for (const path of ["/shows", "/movies", "/books"]) {
    await page.goto(`${path}/profile`);
    const bars = goalsOf(page).getByRole("progressbar");
    await expect(bars).toHaveCount(3);
    for (const [i, name] of ["0 of 12 TV shows", "0 of 30 movies", "0 of 1 book"].entries())
      await expect(bars.nth(i)).toHaveAccessibleName(name);
    await goalsOf(page).getByRole("button", { name: "Change your goals" }).click();
    await expect(page.getByRole("dialog", { name: "Your goals" }).getByLabel("Movies")).toHaveValue("30");
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await checkView(page, "Profile, three goals");
  // A link to the streak there was opens the page, with nothing over it.
  await page.goto("/shows?p=streak");
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeAttached();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await friend.page.goto(`/shows/profile/${me}`);
  await expect(friend.page.getByRole("heading", { name: user.name, level: 1 })).toBeVisible();
  await expect(goalsOf(friend.page)).toHaveCount(0);
  const { data } = await (await friend.page.request.get(`/api/social/profiles/${me}`)).json();
  expect(data).not.toHaveProperty("goals");
  await friend.context.close();
});

test("home has the next episode to watch, ticked there with Undo", async ({ page }) => {
  const user = await openShows(page);
  await add(page, harbor, "watching");
  await progress(page, harbor, 1, 3);
  await page.goto("/");
  const next = page.getByRole("region", { name: "Watch next" });
  const episode = async () => (await libraryRows(user.username))[0].current_episode;
  await next.getByRole("button", { name: "Mark S1 E4 of Harbor Lights as watched" }).click();
  await expect(next.getByRole("status")).toHaveText("Watched S1 E4");
  await expect.poll(episode).toBe(4);
  await expect(next.getByText(/streak/)).toHaveCount(0);
  await checkView(page, "home, an episode ticked");
  await next.getByRole("button", { name: "Undo: watched S1 E4 of Harbor Lights" }).click();
  await expect(next.getByRole("button", { name: "Mark S1 E4 of Harbor Lights as watched" })).toBeVisible();
  await expect.poll(episode).toBe(3);
});

test("Pick for me offers what is planned, another, and starts it, with Undo", async ({ page }) => {
  const user = await openShows(page);
  await add(page, harbor, "planned");
  await page.reload();
  // One alone needs no picking.
  await expect(card(section(page, "Planned"), "Harbor Lights")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pick for me" })).toHaveCount(0);
  await add(page, orchard, "planned");
  await page.reload();
  await page.getByRole("button", { name: "Pick for me" }).click();
  const pick = page.getByRole("dialog", { name: "Pick for me" });
  const offered = pick.getByRole("status").locator("strong");
  await expect(offered).toHaveText(/^(Harbor Lights|The Quiet Orchard)$/);
  const first = (await offered.textContent())!;
  await checkView(page, "Pick for me");
  await pick.getByRole("button", { name: "Another one" }).click();
  await expect(offered).not.toHaveText(first);
  const title = (await offered.textContent())!;
  await pick.getByRole("button", { name: "Start watching" }).click();
  await expect(pick).toBeHidden();
  await expect(card(section(page, "Watching"), title)).toBeVisible();
  await page.getByRole("status").filter({ hasText: title }).getByRole("button", { name: "Undo" }).click();
  await expect(card(section(page, "Planned"), title)).toBeVisible();
  await expect
    .poll(async () => (await libraryRows(user.username)).map(({ status }) => status))
    .toEqual(["planned", "planned"]);
});

test("a friend's finished title can be cheered, once, and they see it", async ({ page, browser }) => {
  const user = await openShows(page);
  const friend = await otherPerson(browser);
  expect((await page.request.post("/api/social/friends", { data: { username: friend.user.username } })).ok()).toBe(
    true,
  );
  const me = await userId(user.username);
  expect((await friend.page.request.post(`/api/social/friends/${me}/accept`, { data: {} })).ok()).toBe(true);
  await add(friend.page, harbor, "completed");

  await page.goto("/shows/profile");
  const cheer = page.getByRole("button", { name: `Cheer ${friend.user.name} for finishing Harbor Lights` });
  await cheer.click();
  await expect(cheer).toHaveAttribute("aria-pressed", "true");
  const cheers = async () =>
    (await withDatabase((client) => client.query("SELECT 1 FROM cheers WHERE from_user = $1", [me]))).rows.length;
  await expect.poll(cheers).toBe(1);
  await checkView(page, "Profile, a cheer");

  await friend.page.goto("/shows/profile");
  await expect(friend.page.getByRole("main")).toContainText(`${user.name} cheered you for finishing Harbor Lights`);
  // Taken back.
  await cheer.click();
  await expect.poll(cheers).toBe(0);
  await friend.context.close();
});

test("a card says what is left of its season; a book's pages say when it will be done", async ({ page }) => {
  await openShows(page);
  await add(page, harbor, "watching");
  await progress(page, harbor, 1, 8);
  await page.reload();
  await expect(wholeCard(card(section(page, "Watching"), "Harbor Lights"))).toContainText(/2 left in season 1/);

  const { data } = await (
    await page.request.post("/api/books", {
      data: { title: "Walden", author: "H. D. Thoreau", shelf: "currently-reading", totalPages: 300, pagesRead: 60 },
    })
  ).json();
  const days = [1, 2, 3].map((n) => datePlus(today(), -n));
  await withDatabase((client) =>
    client.query(
      `INSERT INTO reading_days (book_id, read_on, pages) SELECT $1, d::date, 20 FROM unnest($2::text[]) d
       ON CONFLICT DO NOTHING`,
      [data.id, days],
    ),
  );
  await page.goto(`/books?p=book:${data.id}`);
  await expect(page.getByRole("dialog", { name: "Walden" })).toContainText(/pages a day: you’ll finish/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the goals and every sheet fit, with a finger's room for what is pressed", async ({ page }) => {
    test.slow();
    await openShows(page);
    await add(page, harbor, "planned");
    await add(page, orchard, "planned");
    await add(page, mockBase + 401, "watching");
    await page.reload();
    await page.getByRole("button", { name: /^Mark S1 E1 of Glass Meridian as watched/ }).click();
    await expect(page.getByRole("button", { name: /^Mark S1 E2 of Glass Meridian as watched/ })).toBeVisible();
    await checkView(page, "Library on a phone");
    await setGoals(page, { "TV shows": 999, Movies: 999, Books: 999 });
    const month = today().slice(0, 7);
    for (const [panel, name] of [
      ["goals", "Your goals"],
      ["pick", "Pick for me"],
      [`recap:${month}`, "Looking back"],
      [`recap:${month.slice(0, 4)}`, "Looking back"],
    ]) {
      await page.goto(`/shows?p=${panel}`);
      await expect(page.getByRole("dialog", { name })).toBeVisible();
      await expect(page.getByTestId("skeleton").filter({ visible: true })).toHaveCount(0);
      await checkView(page, `${panel} on a phone`);
    }
    await page.goto("/shows/profile");
    await expect(goalsOf(page).getByRole("progressbar")).toHaveCount(3);
    await expect(page.getByRole("region", { name: /^Your progress/ })).toContainText("1 day");
    await checkView(page, "Profile on a phone");
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Watch next" })).toContainText("Glass Meridian");
    await checkView(page, "home on a phone");
  });
});
