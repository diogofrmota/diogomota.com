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
  userId,
  wholeCard,
} from "./shows";

// What brings one back to Trackers (docs/decisions/0046): the streak, the goals for the
// year, what a tick reached and how it was, looking back, Pick for me and the friends' cheers.

const harbor = mockBase + 101; // Harbor Lights: 10 and 8 episodes, ended
const orchard = mockBase + 1; // The Quiet Orchard
const today = () => localParts(new Date()).date;

const add = async (page: Page, tmdbId: number, status: string, type = "tv") =>
  expect((await page.request.post("/api/shows/library", { data: { type, tmdbId, status } })).status()).toBe(201);
const progress = async (page: Page, tmdbId: number, currentSeason: number, currentEpisode: number) =>
  expect(
    (await page.request.patch(`/api/shows/library/tv/${tmdbId}`, { data: { currentSeason, currentEpisode } })).ok(),
  ).toBe(true);
const strip = (page: Page) => page.getByRole("main").getByRole("button", { name: /streak|in a row|^\d+ days?/ });

test("a tick starts the streak, which its sheet explains; a goal for the year is set and counts what is finished", async ({
  page,
  isMobile,
}) => {
  await openShows(page);
  await add(page, harbor, "watching");
  await page.reload();
  await expect(strip(page)).toContainText("Start a streak");
  const tick = (episode: string) => page.getByRole("button", { name: `Mark ${episode} of Harbor Lights as watched` });
  await tick("S1 E1").click();
  await expect(strip(page)).toContainText("1 day");
  await checkView(page, "Library, with a streak");

  await strip(page).click();
  const streak = page.getByRole("dialog", { name: "Your streak" });
  await expect(streak).toContainText("Free this week");
  await expect(streak.getByRole("switch", { name: /Evening reminder/ })).not.toBeChecked();
  await checkView(page, "Your streak");
  await streak.getByRole("button", { name: /^Goals for/ }).click();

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
  await page.goto("/shows");
  const goal = page.getByRole("main").getByRole("button", { name: /0 of 1/ });
  await expect(goal).toBeVisible();

  // The last episode: the goal is reached, and said; the show is asked about where it was.
  await progress(page, harbor, 2, 7);
  await page.reload();
  await tick("S2 E8").click();
  await expect(page.getByTestId("celebration")).toContainText("Harbor Lights");
  // No confetti with reduced motion, as here (celebrations.spec.ts has it).
  await expect(page.getByTestId("confetti")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Harbor Lights." })).toHaveCount(1);
  await expect(page.getByRole("main").getByRole("button", { name: /1 of 1/ })).toBeVisible();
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

test("a streak goes back over the days before, a day off a week with them, and home shows it by the next episode, ticked there with Undo", async ({
  page,
}) => {
  const user = await openShows(page);
  await add(page, harbor, "watching");
  await progress(page, harbor, 1, 3);
  const entry = (await withDatabase((client) =>
    client.query("SELECT us.id FROM user_shows us JOIN users u ON u.id = us.user_id WHERE u.username = $1", [
      user.username,
    ]),
  )) as { rows: { id: string }[] };
  await withDatabase((client) =>
    client.query(
      `INSERT INTO episode_watches (user_show_id, season, episode, watched_on)
       SELECT $1, 1, n, $2::date - n FROM generate_series(1, 3) n
       ON CONFLICT (user_show_id, season, episode) DO UPDATE SET watched_on = EXCLUDED.watched_on`,
      [entry.rows[0].id, today()],
    ),
  );
  await page.goto("/");
  const next = page.getByRole("region", { name: "Watch next" });
  const streak = next.getByRole("link", { name: /-day streak/ });
  await expect(streak).toHaveText("3-day streak");
  const episode = async () => (await libraryRows(user.username))[0].current_episode;
  await next.getByRole("button", { name: "Mark S1 E4 of Harbor Lights as watched" }).click();
  await expect(next.getByRole("status")).toHaveText("Watched S1 E4");
  await expect(streak).toHaveText("4-day streak");
  expect(await episode()).toBe(4);
  await checkView(page, "home, an episode ticked");
  await next.getByRole("button", { name: "Undo: watched S1 E4 of Harbor Lights" }).click();
  await expect(next.getByRole("button", { name: "Mark S1 E4 of Harbor Lights as watched" })).toBeVisible();
  await expect(streak).toHaveText("3-day streak");
  expect(await episode()).toBe(3);
  await streak.click();
  await expect(page.getByRole("dialog", { name: "Your streak" })).toContainText("3");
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

  test("the strip and every sheet of it fit, with a finger's room for what is pressed", async ({ page }) => {
    test.slow();
    await openShows(page);
    await add(page, harbor, "planned");
    await add(page, orchard, "planned");
    await add(page, mockBase + 401, "watching");
    await page.reload();
    await page.getByRole("button", { name: /^Mark S1 E1 of Glass Meridian as watched/ }).click();
    await expect(strip(page)).toContainText("1 day");
    await checkView(page, "Library on a phone");
    const month = today().slice(0, 7);
    for (const [panel, name] of [
      ["streak", "Your streak"],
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
    await expect(page.getByRole("region", { name: /^Your progress/ })).toContainText("1 day");
    await checkView(page, "Profile on a phone");
    await page.goto("/");
    await expect(page.getByRole("region", { name: "Watch next" })).toContainText("Glass Meridian");
    await checkView(page, "home on a phone");
  });
});
