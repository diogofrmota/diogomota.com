import type { Locator, Page } from "@playwright/test";
import { datePlus, localParts } from "../lib/calendar";
import { checkView } from "./checks";
import { withDatabase } from "./db";
import { expect, test } from "./fixtures";
import {
  card,
  completedEnded,
  completedMore,
  grid,
  libraryRows,
  mockBase,
  openShows,
  otherPerson,
  section,
  tab,
  typeSwitch,
  userId,
  wholeCard,
} from "./shows";

// Shows' newer features: genres and More like this on a title, the friends who
// have it, what you both planned, your friends'
// activity, the TMDB notice, and Discover remembering TV Shows or Movies.

type Title = { type: "tv" | "movie"; tmdbId: number };
const harbor: Title = { type: "tv", tmdbId: mockBase + 101 }; // Harbor Lights, 2021
const orchard: Title = { type: "tv", tmdbId: mockBase + 1 }; // The Quiet Orchard, 2016

async function add(page: Page, title: Title, status: "watching" | "planned" | "completed") {
  expect((await page.request.post("/api/shows/library", { data: { ...title, status } })).status()).toBe(201);
}

/** Sends a friend request through the API (the other one then accepts it). */
async function befriend(page: Page, other: { user: { username: string } }) {
  expect((await page.request.post("/api/social/friends", { data: { username: other.user.username } })).status()).toBe(
    201,
  );
}

test("a library title's mobile popup fits its controls with wider font metrics", async ({ page }) => {
  await openShows(page);
  await add(page, harbor, "watching");
  await page.goto(`/shows?p=title:tv:${harbor.tmdbId}`);
  const panel = page.getByRole("dialog", { name: "Harbor Lights" });
  await expect(panel.getByRole("group", { name: "Progress", exact: true })).toBeVisible();
  // The Linux CI font is wider than Windows' system font. Exercise a wider
  // fallback too, so the test does not depend on the host's font metrics.
  await page.addStyleTag({ content: "[data-theme] { font-family: Verdana, sans-serif; }" });
  await panel.getByText("Set the episode").click();
  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await panel.evaluate((dialog) => {
        const body = dialog.firstElementChild!;
        return body.scrollWidth - body.clientWidth;
      }),
      `popup overflow at ${width}px`,
    ).toBeLessThanOrEqual(1);
    for (const button of await panel.getByRole("group", { name: "Status", exact: true }).getByRole("button").all()) {
      expect(await button.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    }
    await panel.getByLabel("Season", { exact: true }).selectOption("2");
    await panel.getByLabel("Episode", { exact: true }).selectOption("7");
    await expect(panel.getByLabel("Episode", { exact: true })).toHaveValue("7");
  }
  // Text twice as large: the poster over the title, the statuses two and two; nothing sideways, no word cut in two.
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  const box = async (locator: Locator) => (await locator.boundingBox())!;
  const status = panel.getByRole("group", { name: "Status", exact: true }).getByRole("button");
  await expect.poll(async () => (await box(status.nth(2))).y - (await box(status.nth(0))).y).toBeGreaterThan(40);
  expect((await box(status.nth(1))).y).toBe((await box(status.nth(0))).y);
  expect((await box(panel.getByRole("heading", { level: 2 }))).width).toBeGreaterThan(300);
  expect(await panel.evaluate(({ firstElementChild: body }) => body!.scrollWidth - body!.clientWidth)).toBe(0);
});

test("a title fills the screen, with Favourite by its progress, and More like this after the seasons", async ({
  page,
}) => {
  await openShows(page);
  await add(page, harbor, "watching");
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/shows?p=title:tv:${harbor.tmdbId}`);
    const panel = page.getByRole("dialog", { name: "Harbor Lights" });
    const similar = panel.getByRole("list", { name: "More like this", exact: true });
    await expect(similar.getByRole("listitem").first()).toBeVisible();
    // A page of its own: the whole screen, nothing of the view under it showing.
    // (Measured once it has grown in.)
    await expect
      .poll(async () => {
        const box = (await panel.boundingBox())!;
        return [box.x, box.y, box.width, box.height].map(Math.round);
      })
      .toEqual([0, 0, width, 844]);
    expect(
      await panel.evaluate((element) =>
        [...element.querySelectorAll("h3")]
          .map((node) => node.textContent?.trim())
          .filter((text) => ["Seasons", "More like this"].includes(text ?? "")),
      ),
    ).toEqual(["Seasons", "More like this"]);
    await expect(panel.getByRole("button", { name: "Recommend to a friend" })).toHaveCount(0);
    await expect(similar).toHaveCSS("scrollbar-width", "thin");
    await expect(panel.getByRole("button", { name: /^Scroll (left|right)$/ })).toHaveCount(0);
    // Favourite is right under the progress, in a row of its own kind.
    const favourite = (await panel.getByRole("button", { name: "Favourite" }).boundingBox())!;
    const recommend = (await panel.getByRole("button", { name: "Recommend", exact: true }).boundingBox())!;
    expect(Math.abs(favourite.y - recommend.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(favourite.width - recommend.width)).toBeLessThanOrEqual(1);
    // Pulled past its top, no bare panel shows: it doesn't bounce, and where a browser bounces
    // anyway, the poster's blur reaches above the top. TMDB's notice right under More like this,
    // with no line between them.
    const top = await panel.evaluate((element) => {
      const body = element.querySelector("[class*='dialogBody']")!;
      const backdrop = element.querySelector("[class*='titleBackdrop']")!;
      const footer = element.querySelector("footer")!;
      const more = [...element.querySelectorAll("section")].find(
        (x) => x.querySelector("h3")?.textContent === "More like this",
      )!;
      return {
        overscroll: getComputedStyle(body).overscrollBehaviorY,
        above: body.getBoundingClientRect().top - backdrop.getBoundingClientRect().top,
        border: getComputedStyle(footer).borderTopWidth,
        gap: footer.getBoundingClientRect().top - more.getBoundingClientRect().bottom,
      };
    });
    expect(top.overscroll).toBe("none");
    expect(top.above).toBeGreaterThanOrEqual(300);
    expect(top.border).toBe("0px");
    expect(top.gap).toBeLessThanOrEqual(24);
    await page.keyboard.press("Escape");
  }
});

test("a title's panel: its genres, the friends who have it, More like this and TMDB's notice; a friend's recommendation in Discover", async ({
  page,
  browser,
}) => {
  const me = await openShows(page);
  const ana = await otherPerson(browser);
  try {
    await befriend(page, ana);
    const meId = await userId(me.username);
    expect((await ana.page.request.post(`/api/social/friends/${meId}/accept`, { data: {} })).ok()).toBe(true);
    await add(ana.page, harbor, "watching");

    await page.goto(`/shows/discover?p=title:tv:${harbor.tmdbId}`);
    const panel = page.getByRole("dialog", { name: "Harbor Lights" });
    await expect(panel).toBeVisible();
    // Genres, under the facts.
    await expect(panel).toContainText("Drama · Mystery");
    // The friends who have it, and how far they are.
    const friends = panel.getByRole("region", { name: "Friends" });
    await expect(friends).toContainText(ana.user.name);
    await expect(friends).toContainText("Watching");
    // More like this: posters that open their own panel.
    const more = panel.getByRole("region", { name: "More like this" });
    await expect(more.getByRole("listitem").first()).toBeVisible();
    // TMDB's logo and notice.
    await expect(panel.getByRole("link", { name: "TMDB", exact: true })).toHaveAttribute(
      "href",
      "https://www.themoviedb.org/",
    );
    await expect(panel).toContainText("This product uses the TMDB API but is not endorsed or certified by TMDB.");

    // Recommended to Ana, with a note: it shows in her Discover, from me, until she adds it.
    await panel.getByRole("button", { name: "Recommend", exact: true }).click();
    await panel.getByRole("button", { name: "Send", exact: true }).click();
    await expect(panel.getByRole("alert")).toHaveText("Choose who to send it to.");
    await panel.getByRole("checkbox", { name: ana.user.name }).check();
    await panel.getByRole("textbox", { name: "Note (optional)" }).fill("Watch it with the lights off");
    await panel.getByRole("button", { name: "Send", exact: true }).click();
    await expect(panel.getByText(`Sent to ${ana.user.name}.`)).toBeVisible();

    await add(page, orchard, "watching");
    await ana.page.request.delete(`/api/shows/library/tv/${harbor.tmdbId}`);
    await ana.page.goto("/shows/discover");
    const recommended = section(ana.page, "Recommended by Friends");
    await expect(card(recommended, "Harbor Lights")).toBeVisible();
    await expect(recommended).toContainText(`From ${me.name}`);

    // Her Profile has what her friends did: I started watching The Quiet Orchard, and recommended Harbor Lights.
    await ana.page.goto("/shows/profile");
    const activity = section(ana.page, "Friends’ activity");
    await expect(activity).toContainText(`${me.name} started watching The Quiet Orchard`);
    // Recommended to her: "to you", in her own feed.
    await expect(activity).toContainText(`${me.name} recommended Harbor Lights to you`);
    await expect(activity).toContainText("“Watch it with the lights off”");
    await activity.getByRole("button", { name: "The Quiet Orchard" }).click();
    await expect(ana.page.getByRole("dialog", { name: "The Quiet Orchard" })).toBeVisible();
  } finally {
    await ana.context.close();
  }
});

test("a thumb is shown to friends, and a title hidden from them isn't", async ({ page, browser }) => {
  const me = await openShows(page);
  const ana = await otherPerson(browser);
  try {
    await befriend(page, ana);
    const meId = await userId(me.username);
    expect((await ana.page.request.post(`/api/social/friends/${meId}/accept`, { data: {} })).ok()).toBe(true);
    await add(page, harbor, "watching");
    await page.goto(`/shows?p=title:tv:${harbor.tmdbId}`);
    const panel = page.getByRole("dialog", { name: "Harbor Lights" });
    const liked = panel.getByRole("button", { name: "I liked it" });
    await liked.click();
    await expect(liked).toHaveAttribute("aria-pressed", "true");
    const seen = async () =>
      (await (await ana.page.request.get(`/api/social/profiles/${meId}`)).json()).data.shows.items.map(
        (item: { library: { thumb: number | null } }) => item.library.thumb,
      );
    await expect.poll(seen).toEqual([1]);
    await ana.page.goto(`/shows/discover?p=title:tv:${harbor.tmdbId}`);
    await expect(ana.page.getByRole("region", { name: "Friends", exact: true })).toContainText("Watching, liked it");

    await panel.getByRole("button", { name: "Hide from friends" }).click();
    await expect.poll(seen).toEqual([]);
    await ana.page.goto("/shows/profile");
    await expect(section(ana.page, "Friends’ activity")).toContainText("Nothing yet.");
    // On your own profile it stays, marked.
    await page.goto("/shows/profile");
    await expect(section(page, "Watching & Reading")).toContainText("Hidden from friends");
  } finally {
    await ana.context.close();
  }
});

test("a title's page has × at its top right corner and, in the library, the trash at the corner with × on its left", async ({
  page,
}) => {
  await openShows(page);
  await add(page, harbor, "watching");
  for (const width of [390, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/shows?p=title:tv:${harbor.tmdbId}`);
    const panel = page.getByRole("dialog", { name: "Harbor Lights" });
    const close = panel.getByRole("button", { name: "Close", exact: true });
    const remove = panel.getByRole("button", { name: "Remove from library" });
    await expect(panel.getByRole("list", { name: "More like this", exact: true })).toBeVisible();
    // Measured once it has grown in: the two side by side, as high, and how far from the corner the last one ends.
    const corner = async () => {
      const [x, trash] = [(await close.boundingBox())!, (await remove.boundingBox())!];
      const inset = Math.round(width - trash.x - trash.width);
      return {
        apart: Math.round(trash.x - x.x),
        lower: Math.round(trash.y - x.y),
        atCorner: inset <= 36 && trash.y < 20,
      };
    };
    await expect.poll(corner).toEqual({ apart: 44, lower: 0, atCorner: true });
    // There however far the page is scrolled.
    await panel.evaluate(({ firstElementChild: body }) => body!.scrollTo({ top: body!.scrollHeight }));
    await expect.poll(corner).toEqual({ apart: 44, lower: 0, atCorner: true });
    // Removed: × stays where it was, so a second tap at the corner doesn't close the page before its Undo is seen.
    const at = (await remove.boundingBox())!;
    const before = (await close.boundingBox())!.x;
    await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
    const removed = panel.getByRole("status").filter({ hasText: "Removed from your library." });
    await expect(removed).toBeVisible();
    await expect(remove).toHaveCount(0);
    expect((await close.boundingBox())!.x).toBe(before);
    await removed.getByRole("button", { name: "Undo" }).click();
    await expect(remove).toBeVisible();

    // One that isn't in the library: only ×, at the corner.
    await page.goto(`/shows/discover?p=title:tv:${orchard.tmdbId}`);
    const other = page.getByRole("dialog", { name: "The Quiet Orchard" });
    await expect(other.getByRole("group", { name: "Add to Library" })).toBeVisible();
    await expect(other.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
    await expect
      .poll(async () => {
        const x = (await other.getByRole("button", { name: "Close", exact: true }).boundingBox())!;
        return width - x.x - x.width <= 36 && x.y < 20;
      })
      .toBe(true);
  }
});

test("a Letterboxd file is looked up, chosen from and added once, leaving what is there as it is", async ({ page }) => {
  await openShows(page);
  await page.goto("/shows/profile");
  await page.getByRole("link", { name: /Letterboxd/ }).click();
  await expect(page).toHaveURL("/shows/import");
  const file = {
    name: "watched.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Date,Name,Year,Letterboxd URI\n2021-03-01,Paper Moons,1994,https://boxd.it/1\n2021-03-02,Zzyzx Nowhere,1901,https://boxd.it/2\n",
    ),
  };
  const choose = page.getByLabel("Choose the zip file, or the CSV files in it");
  await choose.setInputFiles({ name: "notes.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") });
  await expect(page.getByRole("main").getByRole("alert")).toContainText("No movies found in it.");
  await choose.setInputFiles(file);
  await expect(page.getByRole("region", { name: "Found (1)" })).toContainText("Paper Moons (1994)");
  await page.getByText("Not found (1)").click();
  await expect(page.getByText("Zzyzx Nowhere (1901)")).toBeVisible();
  await page.getByRole("button", { name: "Add 1 movie" }).click();
  await expect(page.getByText("Added 1 movie to your library.")).toBeVisible();

  await page.goto("/shows/import");
  await choose.setInputFiles(file);
  await expect(page.getByText("1 movie already in your library, left as they are.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Nothing chosen" })).toBeDisabled();
});

test("a friend's profile has what you both want to watch, and its page says that they do", async ({
  page,
  browser,
}) => {
  const me = await openShows(page);
  const ana = await otherPerson(browser);
  try {
    await befriend(page, ana);
    expect(
      (await ana.page.request.post(`/api/social/friends/${await userId(me.username)}/accept`, { data: {} })).ok(),
    ).toBe(true);
    await add(page, harbor, "planned");
    await add(ana.page, harbor, "planned");
    await add(page, orchard, "planned");
    await page.goto(`/shows/profile?p=friend:${ana.id}`);
    const together = page.getByRole("region", { name: "You both want to watch" });
    await expect(together.getByRole("link", { name: "Harbor Lights" })).toBeVisible();
    await expect(together.getByRole("link", { name: "The Quiet Orchard" })).toHaveCount(0);
    await page.goto(`/shows/discover?p=title:tv:${harbor.tmdbId}`);
    const friends = page.getByRole("dialog", { name: "Harbor Lights" }).getByRole("region", { name: "Friends" });
    await expect(friends.getByRole("listitem")).toContainText(`(@${ana.user.username})Wants to watch it`);
  } finally {
    await ana.context.close();
  }
});

test("Movies and TV Shows are Trackers' tabs, in the URL, and Discover loads its sections as they come near", async ({
  page,
}) => {
  await openShows(page);
  // With a title, so the Library shows its sections (and not the guide).
  await add(page, harbor, "watching");
  await tab(page, "Discover").click();
  await typeSwitch(page, "Movies").click();
  await expect(page).toHaveURL("/movies/discover");
  // The tab bar's views are the app's: Books opens on Discover too, and so back.
  const books = page.getByRole("navigation", { name: "Trackers" }).getByRole("link", { name: "Books", exact: true });
  await books.click();
  await expect(page).toHaveURL("/books/discover");
  await typeSwitch(page, "Movies").click();
  await expect(page).toHaveURL("/movies/discover");
  await page.reload();
  await expect(typeSwitch(page, "Movies")).toHaveAttribute("aria-current", "page");
  // Its Library is of movies. A movie is mostly watched in one go: no Watching section unless one is being
  // watched (Watching is still one of a movie's statuses).
  await tab(page, "Library").click();
  await expect(page).toHaveURL("/movies");
  await expect(page.getByRole("main").getByRole("heading", { name: "No movies yet" })).toBeVisible();
  await expect(section(page, "Watching")).toHaveCount(0);
  await add(page, { type: "movie", tmdbId: mockBase + 201 }, "watching");
  await page.reload();
  await expect(section(page, "Watching").getByRole("listitem")).toHaveCount(1);
  await page.request.delete(`/api/shows/library/movie/${mockBase + 201}`);
  await page.reload();
  await expect(section(page, "Planned")).toBeVisible();
  await expect(section(page, "Watching")).toHaveCount(0);
  // The last section only loads once scrolled to.
  await tab(page, "Discover").click();
  const last = section(page, "Science Fiction");
  await last.scrollIntoViewIfNeeded();
  await expect(last.getByRole("list", { name: "Science Fiction movies" }).getByRole("listitem").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "TMDB" })).toBeVisible();
});

test("each status has its own colour, and adding, starting and finishing a title each play their move", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openShows(page);
  await page.goto(`/shows?p=title:tv:${harbor.tmdbId}`);
  const panel = page.getByRole("dialog", { name: "Harbor Lights" });
  const status = panel.getByRole("group", { name: "Status", exact: true });
  /** Whether the status's icon is moving (its celebration, LibraryControls.tsx). */
  const moving = (name: string) =>
    status.getByRole("button", { name }).evaluate((button) => button.querySelector("svg")!.getAnimations().length > 0);

  // Planned, from Add to Library: its bookmark drops in as the status appears.
  await panel.getByRole("group", { name: "Add to Library" }).getByRole("button", { name: "Planned" }).click();
  await expect(status.getByRole("button", { name: "Planned" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => moving("Planned")).toBe(true);
  const colours = new Set<string>();
  colours.add(await status.getByRole("button", { name: "Planned" }).evaluate((b) => getComputedStyle(b).color));

  // Watching, Completed, then Stopped: each with its own move and colour.
  for (const name of ["Watching", "Completed", "Stopped"]) {
    await status.getByRole("button", { name }).click();
    await expect(status.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => moving(name)).toBe(true);
    colours.add(await status.getByRole("button", { name }).evaluate((b) => getComputedStyle(b).color));
  }
  expect(colours.size).toBe(4);
});

test("a card's tick marks the next episode watched, with Undo; the last completes the show", async ({ page }) => {
  const user = await openShows(page);
  await add(page, harbor, "watching");
  await page.reload();
  const watching = section(page, "Watching");
  const harborCard = wholeCard(card(watching, "Harbor Lights"));
  const tick = (what: string) => harborCard.getByRole("button", { name: `Mark ${what} as watched`, exact: true });
  const progress = async () => {
    const [{ current_season, current_episode }] = await libraryRows(user.username);
    return [current_season, current_episode];
  };
  const box = (await tick("S1 E1 of Harbor Lights").boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  await tick("S1 E1 of Harbor Lights").click();
  await expect(harborCard).toContainText("2021 · S1 E1");
  await expect(tick("S1 E2 of Harbor Lights")).toBeVisible();
  await expect.poll(progress).toEqual([1, 1]);
  // The day it was watched is kept, and Undo takes it all back.
  const days = async () =>
    (
      await withDatabase((client) =>
        client.query(
          `SELECT w.season, w.episode FROM episode_watches w JOIN user_shows us ON us.id = w.user_show_id
           JOIN users u ON u.id = us.user_id WHERE u.username = $1`,
          [user.username],
        ),
      )
    ).rows;
  await expect.poll(days).toEqual([{ season: 1, episode: 1 }]);
  const toast = page.getByRole("status").filter({ hasText: "Watched S1 E1 of “Harbor Lights”" });
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(tick("S1 E1 of Harbor Lights")).toBeVisible();
  await expect.poll(progress).toEqual([null, null]);
  await expect.poll(days).toEqual([]);

  // The last episode completes the show, with Undo.
  await page.request.patch(`/api/shows/library/tv/${harbor.tmdbId}`, { data: { currentSeason: 2, currentEpisode: 7 } });
  await page.reload();
  await tick("S2 E8 of Harbor Lights").click();
  await expect(card(section(page, completedEnded), "Harbor Lights")).toBeVisible();
  await expect.poll(async () => (await libraryRows(user.username))[0].status).toBe("completed");
  const finished = page.getByRole("status").filter({ hasText: "Completed “Harbor Lights”" });
  await finished.getByRole("button", { name: "Undo" }).click();
  await expect(tick("S2 E8 of Harbor Lights")).toBeVisible();
  await expect.poll(progress).toEqual([2, 7]);
  await expect.poll(async () => (await libraryRows(user.username))[0].status).toBe("watching");
  // One left at its end by an earlier release: the show itself.
  await page.request.patch(`/api/shows/library/tv/${harbor.tmdbId}`, { data: { currentSeason: 2, currentEpisode: 8 } });
  await page.reload();
  await harborCard.getByRole("button", { name: "Mark Harbor Lights as completed" }).click();
  await expect(card(section(page, completedEnded), "Harbor Lights")).toBeVisible();
  await expect.poll(async () => (await libraryRows(user.username))[0].status).toBe("completed");
  // Its finish date is today's, and can be cleared.
  await card(section(page, completedEnded), "Harbor Lights").click();
  const panel = page.getByRole("dialog", { name: "Harbor Lights" });
  await panel.getByRole("button", { name: "Change the finish date" }).click();
  await panel.getByLabel("Finish date", { exact: true }).fill("");
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel).toContainText("Finish date Not known");

  // A movie being watched has one too, for the whole of it, with Undo.
  await add(page, { type: "movie", tmdbId: mockBase + 201 }, "watching");
  await page.goto("/movies");
  await section(page, "Watching").getByRole("button", { name: "Mark Paper Moons as completed" }).click();
  await expect(card(section(page, "Completed"), "Paper Moons")).toBeVisible();
  await page
    .getByRole("status")
    .filter({ hasText: "Completed “Paper Moons”" })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect(card(section(page, "Watching"), "Paper Moons")).toBeVisible();
});

test("a tick leaves its show where it is: the next tap in the same place is for the same show", async ({ page }) => {
  const user = await openShows(page);
  await add(page, harbor, "watching");
  await add(page, orchard, "watching");
  await page.reload();
  const cards = grid(section(page, "Watching"), "Watching TV shows").getByRole("listitem");
  // Last changed first.
  await expect(cards).toHaveText([/^The Quiet Orchard/, /^Harbor Lights/]);
  const second = cards.nth(1);
  await second.getByRole("button", { name: "Mark S1 E1 of Harbor Lights as watched" }).click();
  await expect(second).toContainText("2021 · S1 E1");
  // Longer than a double tap (library.tsx, sameTapMs).
  await page.waitForTimeout(700);
  await second.getByRole("button", { name: /^Mark / }).click();
  await expect(second).toContainText("2021 · S1 E2");
  await expect(cards).toHaveText([/^The Quiet Orchard/, /^Harbor Lights/]);
  await expect
    .poll(async () => (await libraryRows(user.username)).map((title) => title.current_episode))
    .toEqual([null, 2]);
  // Back from another view, it is the last one changed.
  await tab(page, "Discover").click();
  await tab(page, "Library").click();
  await expect(cards).toHaveText([/^Harbor Lights/, /^The Quiet Orchard/]);
});

test("progress from a show's page or its quick actions puts it first in Watching once they close; a favourite doesn't", async ({
  page,
}) => {
  await openShows(page);
  // Weekly Signal waits for its next episode (lib/tmdb-mock.ts): in its place by its last change, as any other.
  const signal: Title = { type: "tv", tmdbId: mockBase + 1302 };
  for (const title of [harbor, orchard, signal]) await add(page, title, "watching");
  await page.request.patch(`/api/shows/library/tv/${signal.tmdbId}`, { data: { currentSeason: 2, currentEpisode: 5 } });
  await page.reload();
  const cards = grid(section(page, "Watching"), "Watching TV shows").getByRole("listitem");
  await expect(cards).toHaveText([/^Weekly Signal/, /^The Quiet Orchard/, /^Harbor Lights/]);

  // From its page.
  await card(section(page, "Watching"), "Harbor Lights").click();
  const panel = page.getByRole("dialog", { name: "Harbor Lights" });
  await panel.getByRole("button", { name: "Mark S1 E1 watched" }).click();
  await expect(panel.getByRole("button", { name: "Mark S1 E2 watched" })).toBeVisible();
  await panel.getByRole("button", { name: "Close", exact: true }).click();
  await expect(panel).toBeHidden();
  await expect(cards).toHaveText([/^Harbor Lights/, /^Weekly Signal/, /^The Quiet Orchard/]);

  // From its quick actions, which a right click opens, and after them a favourite.
  await card(section(page, "Watching"), "The Quiet Orchard").click({ button: "right" });
  const menu = page.getByRole("dialog", { name: "The Quiet Orchard" });
  await menu.getByRole("button", { name: "Mark S1 E1 watched" }).click();
  await expect(menu.getByRole("button", { name: "Mark S1 E2 watched" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(cards).toHaveText([/^The Quiet Orchard/, /^Harbor Lights/, /^Weekly Signal/]);
  await card(section(page, "Watching"), "Weekly Signal").click();
  const waiting = page.getByRole("dialog", { name: "Weekly Signal" });
  const saved = page.waitForResponse((r) => r.url().includes("/library/tv/") && r.request().method() === "PATCH");
  await waiting.getByRole("button", { name: "Favourite" }).click();
  expect((await saved).ok()).toBe(true);
  await waiting.getByRole("button", { name: "Close", exact: true }).click();
  await expect(waiting).toBeHidden();
  const order = [/^The Quiet Orchard/, /^Harbor Lights/, /^Weekly Signal/];
  await expect(cards).toHaveText(order);
  // The server has them in the same order.
  await page.reload();
  await expect(cards).toHaveText(order);
});

test("a show on air says when its next episode is, rather than offering it", async ({ page }) => {
  await openShows(page);
  // Weekly Signal: season 2's sixth episode airs in three days (lib/tmdb-mock.ts).
  const signal: Title = { type: "tv", tmdbId: mockBase + 1302 };
  await add(page, signal, "watching");
  await page.request.patch(`/api/shows/library/tv/${signal.tmdbId}`, { data: { currentSeason: 2, currentEpisode: 4 } });
  await page.reload();
  const signalCard = wholeCard(card(section(page, "Watching"), "Weekly Signal"));
  await signalCard.getByRole("button", { name: "Mark S2 E5 of Weekly Signal as watched" }).click();
  await expect(signalCard).toContainText(/2025 · S2 E5 · next \d+ \w+/);
  await expect(signalCard.getByRole("button", { name: /^Mark / })).toHaveCount(0);
  await card(section(page, "Watching"), "Weekly Signal").click();
  const progress = page.getByRole("dialog", { name: "Weekly Signal" }).getByRole("group", { name: "Progress" });
  await expect(progress).toContainText(/S2 E6 airs on \w+day \d+ \w+/);
  await expect(progress.getByRole("button", { name: /^Mark S\d+ E\d+ watched$/ })).toHaveCount(0);
});

test("completed shows with more seasons to come are apart from the ones that have ended", async ({ page }) => {
  await openShows(page);
  // Starbound goes on at TMDB, with no date yet; Harbor Lights has ended.
  const starbound: Title = { type: "tv", tmdbId: mockBase + 1301 };
  await add(page, starbound, "completed");
  await add(page, harbor, "completed");
  await page.reload();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 2 })).toHaveText([
    "Watching",
    "Planned",
    completedMore,
    completedEnded,
  ]);
  await expect(card(section(page, completedEnded), "Harbor Lights")).toHaveAccessibleName(/, Completed, ended$/);
  const more = card(section(page, completedMore), "Starbound");
  await expect(more).toHaveAccessibleName(/, Completed, more to come$/);
  await more.click();
  const panel = page.getByRole("dialog", { name: "Starbound" });
  await expect(panel).toContainText("More seasons can still come.");
  await page.keyboard.press("Escape");

  // The next season has a date: the card and its page say it.
  const back = datePlus(localParts(new Date()).date, 40);
  await withDatabase((client) =>
    client.query("UPDATE shows SET upcoming_episodes = $2 WHERE tmdb_id = $1", [
      starbound.tmdbId,
      JSON.stringify([{ season: 3, episode: 1, airDate: back }]),
    ]),
  );
  await page.reload();
  await expect(wholeCard(more)).toContainText(/back \d+ \w+/);
  await more.click();
  await expect(panel).toContainText(/Season 3 starts on \w+day \d+ \w+/);
  await checkView(page, "a completed show with more to come");
});

test("a stopped title has its own section, last, and a sort leaves Watching by its last change", async ({ page }) => {
  await openShows(page);
  await add(page, harbor, "watching");
  await add(page, orchard, "watching");
  await page.reload();
  const main = page.getByRole("main");
  await expect(section(page, "Stopped")).toHaveCount(0);
  await card(section(page, "Watching"), "Harbor Lights").click();
  const panel = page.getByRole("dialog", { name: "Harbor Lights" });
  await panel.getByRole("group", { name: "Status", exact: true }).getByRole("button", { name: "Stopped" }).click();
  await page.keyboard.press("Escape");
  await expect(card(grid(section(page, "Stopped"), "Stopped TV shows"), "Harbor Lights")).toBeVisible();
  await expect(main.getByRole("heading", { level: 2 })).toHaveText(["Watching", "Planned", "Completed", "Stopped"]);

  // Nothing to search in it with, nor to be picked from it.
  await expect(main.getByRole("searchbox")).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Pick for me" })).toHaveCount(0);
  await add(page, { type: "tv", tmdbId: mockBase + 2 }, "watching");
  for (const tmdbId of [mockBase + 401, mockBase + 1301]) await add(page, { type: "tv", tmdbId }, "planned");
  await page.reload();
  const watching = grid(section(page, "Watching"), "Watching TV shows").getByRole("listitem");
  const planned = grid(section(page, "Planned"), "Planned TV shows").getByRole("listitem");
  await expect(watching).toHaveText([/Top Rated Series 2/, /The Quiet Orchard/]);
  await expect(planned).toHaveText([/Starbound/, /Glass Meridian/]);
  await main.getByRole("combobox", { name: "Sort by" }).selectOption({ label: "Title" });
  await expect(planned).toHaveText([/Glass Meridian/, /Starbound/]);
  await expect(watching).toHaveText([/Top Rated Series 2/, /The Quiet Orchard/]);
});

test("a title says where to watch it in Portugal", async ({ page }) => {
  await openShows(page);
  await page.goto(`/shows/discover?p=title:tv:${harbor.tmdbId}`);
  const places = page.getByRole("dialog", { name: "Harbor Lights" }).getByRole("region", {
    name: "Where to watch in Portugal",
  });
  await expect(places.getByRole("list", { name: "Stream" }).getByRole("listitem")).toHaveText([
    "Streamly",
    "Canal Mock",
  ]);
  await expect(places.getByRole("list", { name: "Rent or buy" }).getByRole("listitem")).toHaveText(["Rentals"]);
  await expect(places).toContainText("From JustWatch.");
  await page.goto(`/movies/discover?p=title:movie:${mockBase + 201}`);
  await expect(page.getByRole("dialog", { name: "Paper Moons" })).toContainText(
    "Not on any service in Portugal right now.",
  );
});

test("a removed title's Undo is still there once its panel closes", async ({ page }) => {
  await openShows(page);
  await add(page, harbor, "planned");
  await page.goto(`/shows?p=title:tv:${harbor.tmdbId}`);
  const panel = page.getByRole("dialog", { name: "Harbor Lights" });
  await panel.getByRole("button", { name: "Remove from library" }).click();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await page
    .getByRole("status")
    .filter({ hasText: "Removed “Harbor Lights”" })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect(card(section(page, "Planned"), "Harbor Lights")).toBeVisible();
});
