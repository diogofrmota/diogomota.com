import { randomBytes } from "node:crypto";
import type { Browser, Locator, Page } from "@playwright/test";
import { expect, fakeTmdbImages, newUser, signUp } from "./fixtures";
import { withDatabase } from "./db";

// Helpers for the Shows app tests. The dev server runs with test hooks, so the
// app's server asks a fake TMDB (lib/tmdb-mock.ts) and never the real one;
// fixtures.ts fakes the poster images. The fake's ids start above this
// (lib/tmdb-mock.ts can't be imported here: it is server-only).
export const mockBase = 2_100_000_000;

/** Signs up a new account straight into /shows. */
export async function openShows(page: Page) {
  const user = newUser();
  await signUp(page, user, "/signup?next=/shows");
  await expect(page).toHaveURL("/shows");
  return user;
}

/** Someone else, in a browser context of their own (from their own address), signed up into /shows. */
export async function otherPerson(browser: Browser, options: Parameters<Browser["newContext"]>[0] = {}) {
  const context = await browser.newContext({
    ...options,
    extraHTTPHeaders: { "X-Forwarded-For": `10.${[...randomBytes(3)].join(".")}` },
  });
  await fakeTmdbImages(context);
  const page = await context.newPage();
  const user = await openShows(page);
  return { context, page, user, id: await userId(user.username) };
}

export async function userId(username: string): Promise<string> {
  const { rows } = await withDatabase((client) => client.query("SELECT id FROM users WHERE username = $1", [username]));
  return rows[0].id;
}

export const tab = (page: Page, view: string) =>
  page
    .getByRole("navigation", { name: "Movies & TV Shows", exact: true })
    .getByRole("button", { name: view, exact: true });
export const viewHeading = (page: Page) => page.getByRole("main").getByRole("heading", { level: 1 });
export const section = (scope: Page | Locator, heading: string) =>
  scope.getByRole("region", { name: heading, exact: true });
/** The Library's completed TV shows that are over for good, as the fake TMDB's mostly are (lib/tmdb-mock.ts), and the others. */
export const completedEnded = "Completed · ended";
export const completedMore = "Completed · more to come";
export const grid = (scope: Page | Locator, name: string) => scope.getByRole("list", { name, exact: true });
/**
 * Discover loads a section once it comes near the screen (components/shows/Discover.tsx):
 * this scrolls to each one in turn, so they all load (they stay loaded), and
 * back to the top.
 */
export async function loadSections(page: Page) {
  const sections = page.getByRole("main").getByRole("region");
  await expect(sections.first()).toBeVisible();
  // The lists under the friends' wait to know what the friends' are.
  await expect(page.locator("[data-held]")).toHaveCount(0);
  for (const each of await sections.all()) await each.scrollIntoViewIfNeeded();
  await expect(page.getByTestId("skeleton").filter({ visible: true })).toHaveCount(0);
  await sections.first().scrollIntoViewIfNeeded();
}
/** A card by its title: cards are named "<title>, <year>, ...". */
export const card = (scope: Page | Locator, title: string) =>
  scope.getByRole("button", { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")},`) });
/**
 * The cards of a list of titles, by their buttons (the poster and title): each
 * card in Discover and search also has its + (or tick) button, left out here.
 */
export const cardButtons = (list: Locator) =>
  list.getByRole("listitem").getByRole("button", {
    name: /^(?!Add .* to your library$|Quick actions for |Mark .* as (watched|completed)$)/,
  });
/** All of a card: its button (the poster and title), with its status badge and the facts under it. */
export const wholeCard = (cardButton: Locator) => cardButton.locator("..");
/** Trackers' Movies and TV Shows tabs (SectionTabs), over Shows' views: links to /movies and /shows. */
export const typeSwitch = (page: Page, name: "TV Shows" | "Movies") =>
  page.getByRole("navigation", { name: "Trackers" }).getByRole("link", { name, exact: true });
/** Discover's search field, typed into where it is: its results take the place of the lists. */
export const discoverSearch = (page: Page) =>
  page.getByRole("main").getByRole("searchbox", { name: "Search movies, TV shows and books" });
/** What Discover's search finds in Books too: these, rather than the server asking the real Open Library. */
export const fakeBookSearch = (page: Page, books: object[] = []) =>
  page.route("**/api/books/search?*", (route) => route.fulfill({ json: { data: books } }));

/** The requests the fake TMDB answered for this path, e.g. "/tv/top_rated". */
export async function tmdbRequests(
  page: Page,
  path: string,
): Promise<{ path: string; query: string | null; authorized: boolean }[]> {
  return (await (await page.request.get(`/api/test/tmdb?${new URLSearchParams({ path })}`)).json()).requests;
}

export type LibraryRow = {
  type: "tv" | "movie";
  tmdb_id: number;
  status: string;
  current_season: number | null;
  current_episode: number | null;
  is_favourite: boolean;
};

/** The user's user_shows rows, TV shows first, by TMDB id. */
export async function libraryRows(username: string): Promise<LibraryRow[]> {
  const { rows } = await withDatabase((client) =>
    client.query(
      `SELECT s.type, s.tmdb_id, us.status, us.current_season, us.current_episode, us.is_favourite
     FROM user_shows us JOIN users u ON u.id = us.user_id JOIN shows s ON s.id = us.show_id
     WHERE u.username = $1 ORDER BY s.type DESC, s.tmdb_id`,
      [username],
    ),
  );
  return rows;
}

/** A library row as added from Discover, with `fields` changed. */
export const row = (type: "tv" | "movie", tmdbId: number, fields: Partial<LibraryRow> = {}): LibraryRow => ({
  type,
  tmdb_id: tmdbId,
  status: "watching",
  current_season: null,
  current_episode: null,
  is_favourite: false,
  ...fields,
});

export async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}
