import type { Page } from "@playwright/test";
import { expect, newUser, signUp, test } from "./fixtures";
import { card, mockBase, openShows } from "./shows";

// Confetti for something finished (docs/decisions/0048; components/common/confetti.ts), with
// motion on: every other spec runs with reduced motion, where there is none (trackers.spec.ts).
test.use({ reducedMotion: "no-preference" });

const paperMoons = mockBase + 201; // Paper Moons, a movie
const harbor = mockBase + 101; // Harbor Lights: 10 and 8 episodes, ended

const confetti = (page: Page) => page.getByTestId("confetti");
const said = (page: Page) => page.getByTestId("celebration");
const add = async (page: Page, type: "movie" | "tv", tmdbId: number, status: string) =>
  expect((await page.request.post("/api/shows/library", { data: { type, tmdbId, status } })).status()).toBe(201);

test("a movie completed throws confetti over everything, once, and takes no taps", async ({ page }) => {
  await openShows(page);
  await add(page, "movie", paperMoons, "planned");
  await page.goto("/movies");
  await card(page.getByRole("main"), "Paper Moons").click();
  const dialog = page.getByRole("dialog", { name: "Paper Moons" });
  const completed = dialog.getByRole("button", { name: "Completed", exact: true });
  await completed.click();
  await expect(confetti(page)).toBeVisible();
  await expect(confetti(page)).toHaveCSS("pointer-events", "none");
  await expect(said(page)).toContainText("Paper Moons");
  await expect(said(page)).toContainText("Your first movie this year");
  await expect(completed).toHaveAttribute("aria-pressed", "true");
  // It goes by itself, and the same one isn't celebrated twice.
  await expect(confetti(page)).toHaveCount(0, { timeout: 15_000 });
  await expect(said(page)).toHaveCount(0, { timeout: 15_000 });
  await dialog.getByRole("button", { name: "Planned", exact: true }).click();
  await completed.click();
  await expect(completed).toHaveAttribute("aria-pressed", "true");
  await expect(confetti(page)).toHaveCount(0);
});

test("so does a show's last episode, and not the ones before it", async ({ page }) => {
  await openShows(page);
  await add(page, "tv", harbor, "watching");
  const progress = { currentSeason: 2, currentEpisode: 6 };
  expect((await page.request.patch(`/api/shows/library/tv/${harbor}`, { data: progress })).ok()).toBe(true);
  await page.reload();
  const tick = (episode: string) =>
    page.getByRole("button", { name: `Mark ${episode} of Harbor Lights as watched` }).click();
  await tick("S2 E7");
  await expect(page.getByRole("button", { name: "Mark S2 E8 of Harbor Lights as watched" })).toBeVisible();
  await expect(confetti(page)).toHaveCount(0);
  // Loaded again: a tick right after another, in the same place, is taken for the same tap.
  await page.reload();
  await tick("S2 E8");
  await expect(confetti(page)).toBeVisible();
  await expect(said(page)).toContainText("Harbor Lights");
  await expect(said(page)).toContainText("Your first TV show this year");
});

test("so does a book finished", async ({ page }) => {
  await signUp(page, newUser(), "/signup?next=%2Fbooks");
  await expect(page).toHaveURL("/books");
  const book = { title: "A reading journey", author: "A. Reader", shelf: "currently-reading" };
  const added = await page.request.post("/api/books", { data: { ...book, totalPages: 200, pagesRead: 150 } });
  expect(added.status(), await added.text()).toBe(201);
  await page.reload();
  await page.getByRole("button", { name: "Update your place in A reading journey" }).click();
  const actions = page.getByRole("dialog", { name: "A reading journey" });
  await actions.getByLabel("Pages read").fill("200");
  await actions.getByRole("button", { name: "Save", exact: true }).click();
  await expect(confetti(page)).toBeVisible();
  await expect(said(page)).toContainText("A reading journey");
});
