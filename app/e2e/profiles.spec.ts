import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, test, newUser, signUp } from "./fixtures";
import { exportedData } from "./export";
import { mockBase, otherPerson, userId } from "./shows";
import { withDatabase } from "./db";

test.beforeEach(() => test.slow());

const state = async (page: Page) => (await (await page.request.get("/api/social/friends")).json()).data;
const profile = (page: Page, id: string) => page.request.get(`/api/social/profiles/${id}`);
const appTab = (page: Page, app: "Movies & TV Shows" | "Books", name: string) =>
  page.getByRole("navigation", { name: app, exact: true }).getByRole("button", { name, exact: true });
// Friends, profiles and friends' activity are in the Profile tab of Shows and of Books.
async function openProfile(page: Page, app: "shows" | "books" = "books") {
  const me = newUser();
  await signUp(page, me, `/signup?next=/${app}/profile`);
  await expect(page).toHaveURL(`/${app}/profile`, { timeout: 30000 });
  return { ...me, id: await userId(me.username) };
}
async function book(
  page: Page,
  title: string,
  shelf = "want-to-read",
  pagesRead = 0,
  totalPages: number | null = 200,
  coverId: number | null = null,
) {
  const response = await page.request.post("/api/books", {
    data: { title, shelf, pagesRead, totalPages, coverId, author: "A. Reader" },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).data;
}

test("friend lifecycle in the Books profile: requests, decline, cancellation, crossed requests and removal with Undo", async ({
  page,
  browser,
}) => {
  const me = await openProfile(page);
  const friend = await otherPerson(browser);
  try {
    await page.getByLabel("Add a friend").fill(friend.user.username);
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByRole("list", { name: "Sent requests" })).toContainText(friend.user.username);
    expect((await profile(page, friend.id)).status()).toBe(404);
    expect((await friend.page.request.post(`/api/social/friends/${me.id}/decline`, { data: {} })).status()).toBe(200);
    expect((await state(page)).outgoing).toEqual([]);
    // Declined: not again for a month.
    const again = await page.request.post("/api/social/friends", { data: { username: friend.user.username } });
    expect(again.status()).toBe(409);
    expect((await again.json()).error).toContain("You can ask again from");
    await withDatabase((db) =>
      db.query("UPDATE declined_requests SET declined_at = now() - interval '31 days' WHERE user_id = $1", [me.id]),
    );
    expect(
      (await page.request.post("/api/social/friends", { data: { username: friend.user.username } })).status(),
    ).toBe(201);
    await page.reload();
    await page.getByRole("button", { name: `Cancel request to ${friend.user.username}` }).click();
    await expect(page.getByRole("list", { name: "Sent requests" })).toHaveCount(0);
    expect((await friend.page.request.post("/api/social/friends", { data: { username: me.username } })).status()).toBe(
      201,
    );
    await page.reload();
    await page.getByRole("button", { name: `Accept ${friend.user.username}` }).click();
    await expect(page.getByRole("list", { name: "Your friends" })).toContainText(friend.user.username);
    const remove = page.getByRole("button", { name: `Remove ${friend.user.username}` });
    await expect(remove).toHaveCount(0);
    await page.getByRole("button", { name: "Edit friends" }).click();
    await remove.click();
    // The row went with its button: the focus goes on from there, and back to it with the friend.
    await expect(page.getByRole("heading", { name: "Friends", exact: true })).toBeFocused();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(remove).toBeFocused();
    expect((await profile(page, friend.id)).status()).toBe(200);
    await remove.click();
    await page.mouse.move(0, 0);
    await expect.poll(async () => (await profile(page, friend.id)).status(), { timeout: 15000 }).toBe(404);
    expect((await profile(friend.page, me.id)).status()).toBe(404);
    // Asking simultaneously becomes a single accepted friendship.
    await Promise.all([
      page.request.post("/api/social/friends", { data: { username: friend.user.username } }),
      friend.page.request.post("/api/social/friends", { data: { username: me.username } }),
    ]);
    expect((await state(page)).friends.map((p: { id: string }) => p.id)).toEqual([friend.id]);
    expect((await page.request.post("/api/social/friends", { data: { username: me.username } })).status()).toBe(400);
    expect((await page.request.post(`/api/social/friends/${friend.id}/accept`, { data: {} })).status()).toBe(404);
    expect(
      (
        await page.request.delete(`/api/social/friends/${friend.id}`, { headers: { Origin: "https://evil.example" } })
      ).status(),
    ).toBe(403);
  } finally {
    await friend.context.close();
  }
});

test("friend requests are over what you watch on your profile, and counted on its tab in all of Trackers until answered", async ({
  page,
  browser,
}) => {
  const me = await openProfile(page, "shows");
  const [first, second] = [await otherPerson(browser), await otherPerson(browser)];
  try {
    const profileTab = page.locator("[data-tab=profile]");
    await expect(profileTab).toHaveAccessibleName("Profile");
    for (const { page: theirs } of [first, second])
      expect((await theirs.request.post("/api/social/friends", { data: { username: me.username } })).status()).toBe(
        201,
      );
    for (const path of ["/movies", "/books", "/shows"]) {
      await page.goto(path);
      await expect(profileTab).toHaveAccessibleName("Profile (2 friend requests)");
    }

    await profileTab.click();
    const requests = page.getByRole("region", { name: "Friend requests", exact: true });
    const friends = page.getByRole("region", { name: "Friends", exact: true });
    await expect(requests.getByRole("listitem")).toHaveCount(2);
    expect((await requests.boundingBox())!.y).toBeLessThan((await friends.boundingBox())!.y);

    // Answered here, the count follows without a reload, and Friends has the new one.
    await requests.getByRole("button", { name: `Accept ${first.user.username}` }).click();
    await expect(requests).toContainText(`You and ${first.user.username} are now friends.`);
    await expect(profileTab).toHaveAccessibleName("Profile (1 friend request)");
    await expect(page.getByRole("list", { name: "Your friends" })).toContainText(first.user.username);
    await requests.getByRole("button", { name: `Decline ${second.user.username}` }).click();
    await expect(requests).toContainText(`Declined ${second.user.username}'s friend request.`);
    await expect(profileTab).toHaveAccessibleName("Profile");
    await page.reload();
    await expect(page.getByRole("list", { name: "Your friends" })).toBeVisible();
    await expect(requests).toHaveCount(0);
  } finally {
    await first.context.close();
    await second.context.close();
  }
});

test("Trackers' profile shares planned shows, shelves, stats and progress only with accepted friends", async ({
  page,
  browser,
  playwright,
}) => {
  const me = await openProfile(page);
  const friend = await otherPerson(browser);
  const stranger = await otherPerson(browser);
  try {
    await book(friend.page, "Reading now", "currently-reading", 40);
    await book(friend.page, "Read next");
    await book(friend.page, "Already read", "finished", 0, 300);
    await book(friend.page, "Unknown length", "finished", 70, null);
    for (const status of ["watching", "planned", "completed"] as const) {
      const tmdbId = mockBase + (status === "watching" ? 101 : status === "planned" ? 1 : 2);
      expect(
        (await friend.page.request.post("/api/shows/library", { data: { type: "tv", tmdbId, status } })).status(),
      ).toBe(201);
    }
    await friend.page.request.patch(`/api/shows/library/tv/${mockBase + 101}`, {
      data: { currentSeason: 1, currentEpisode: 2, isFavourite: true },
    });
    expect((await profile(page, friend.id)).status()).toBe(404);
    expect((await page.goto(`/shows/profile/${friend.id}`))?.status()).toBe(404);
    expect((await page.goto(`/books/profile/${friend.id}`))?.status()).toBe(404);
    await page.request.post("/api/social/friends", { data: { username: friend.user.username } });
    expect((await profile(page, friend.id)).status()).toBe(404);
    await friend.page.request.post(`/api/social/friends/${me.id}/accept`, { data: {} });
    const response = await profile(page, friend.id);
    expect(response.headers()["cache-control"]).toBe("no-store");
    const data = (await response.json()).data;
    expect(data.books.stats).toEqual({ wantToRead: 1, currentlyReading: 1, finished: 2, pagesRead: 410 });
    expect(data.shows.stats).toEqual({ tvCompleted: 1, moviesCompleted: 0, episodesWatched: 20, minutesWatched: 914 });
    expect(data.shows.items.map((item: { library: { status: string } }) => item.library.status).sort()).toEqual([
      "completed",
      "planned",
      "watching",
    ]);
    expect(data.shows.items[0].library).not.toHaveProperty("id");
    expect(data.books.items[0]).not.toHaveProperty("updatedAt");
    expect(
      (await page.request.patch(`/api/books/${data.books.items[0].id}`, { data: data.books.items[0] })).status(),
    ).toBe(404);
    const own = await friend.page.request.get("/api/social/profile");
    expect((await own.json()).data.books).toEqual(data.books);
    expect((await profile(stranger.page, friend.id)).status()).toBe(404);
    expect((await profile(page, randomUUID())).status()).toBe(404);
    expect((await profile(page, "not-an-id")).status()).toBe(404);
    const anonymous = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
    expect((await anonymous.get(`/api/social/profiles/${friend.id}`)).status()).toBe(401);
    await anonymous.dispose();
    // Old links (a friend's panel in Shows, and Social's pages) open the Shows profile.
    await page.goto(`/shows/profile?p=friend:${friend.id}`);
    await expect(page).toHaveURL(`/shows/profile/${friend.id}`);
    await page.goto(`/social/profile/${friend.id}`);
    await expect(page).toHaveURL(`/shows/profile/${friend.id}`);
    await expect(page.getByRole("heading", { name: friend.user.name, level: 1 })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("shows-profile.png"), fullPage: true });
    // One profile for all of Trackers: the numbers of it all, then rows of their shows and books together, by
    // where they are with them.
    const region = (name: string) => page.getByRole("region", { name, exact: true });
    const stats = page.getByRole("definition");
    await expect(page.getByRole("term")).toHaveText([
      "TV shows completed",
      "Movies watched",
      "Books finished",
      "Episodes watched",
      "Hours watched",
      "Pages read",
    ]);
    await expect(stats).toHaveText(["1", "0", "2", "20", "15.2", "410"]);
    // Each shelf's heading, then how many it has.
    await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
      /^Watching & Reading\s*2$/,
      // What they loved that isn't in one's own library.
      /^Loved, and new to you\s*1$/,
      /^Favourites\s*1$/,
      /^Up next\s*2$/,
      /^Finished\s*3$/,
    ]);
    await expect(region("Watching & Reading").getByRole("listitem")).toHaveText([
      /Harbor Lights.*TV show · S1 E2/,
      /Reading now.*Book · 40 \/ 200 pages/,
    ]);
    await expect(region("Favourites").getByRole("listitem")).toHaveText([/Harbor Lights/]);
    await expect(region("Up next").getByRole("listitem")).toHaveText([/The Quiet Orchard/, /Read next/]);
    await expect(region("Finished").getByRole("listitem")).toHaveCount(3);
    await expect(region("Up next").getByRole("link", { name: /The Quiet Orchard/ })).toBeVisible();
    // Trackers' tabs aren't over it: it's all of them.
    await expect(page.getByRole("navigation", { name: "Trackers" })).toHaveCount(0);
    await region("Watching & Reading")
      .getByRole("link", { name: /Harbor Lights/ })
      .click();
    const panel = page.getByRole("dialog", { name: "Harbor Lights" });
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/shows/profile/${friend.id}\\?p=`));
    // Closed, it's back on their profile; a book of theirs opens there too.
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL(`/shows/profile/${friend.id}`);
    await region("Up next")
      .getByRole("link", { name: /Read next/ })
      .click();
    const theirBook = page.getByRole("dialog", { name: "Read next" });
    await theirBook.getByRole("button", { name: "Want to Read" }).click();
    await expect(theirBook.getByText("On your shelves: Want to Read")).toBeVisible();
    await page.goBack();
    await expect(theirBook).toHaveCount(0);
    await expect(page).toHaveURL(`/shows/profile/${friend.id}`);
    await appTab(page, "Movies & TV Shows", "Profile").click();
    await expect(page).toHaveURL("/shows/profile");
    await expect(page.getByRole("heading", { name: me.name, level: 1 })).toBeVisible();
    await page.goto("/social");
    await expect(page).toHaveURL("/shows/profile");

    // From Books, the same profile.
    await page.goto(`/books/profile/${friend.id}`);
    await expect(page.getByRole("heading", { name: friend.user.name, level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Watching & Reading", exact: true })).toContainText("40 / 200 pages");
    await expect(page.getByRole("progressbar", { name: "Reading progress for Reading now" })).toHaveAttribute(
      "value",
      "20",
    );
    await expect(page.getByRole("region", { name: "Up next", exact: true })).toContainText("The Quiet Orchard");
    await appTab(page, "Books", "Profile").click();
    await expect(page).toHaveURL("/books/profile");
    await expect(page.getByRole("heading", { name: me.name, level: 1 })).toBeVisible();
    // Profiles are never kept for offline use.
    expect(await page.evaluate(() => Object.values(localStorage).some((value) => value.includes("Reading now")))).toBe(
      false,
    );
    await page.goto(`/books/profile/${friend.id}`);
    await expect(page.getByRole("region", { name: "Watching & Reading", exact: true })).toContainText("Reading now");
    await friend.page.request.delete(`/api/social/friends/${me.id}`);
    const revoked = page.waitForResponse(
      (response) => response.url().endsWith(`/api/social/profiles/${friend.id}`) && response.status() === 404,
    );
    await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
    await revoked;
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Profile not found.");
    await expect(page.getByRole("region", { name: "Watching & Reading", exact: true })).toHaveCount(0);
  } finally {
    await friend.context.close();
    await stranger.context.close();
  }
});

test("Watching & Reading has titles and books together by the last progress, also once a panel over your profile closes", async ({
  page,
}) => {
  await openProfile(page, "shows");
  for (const tmdbId of [mockBase + 101, mockBase + 1])
    expect(
      (await page.request.post("/api/shows/library", { data: { type: "tv", tmdbId, status: "watching" } })).status(),
    ).toBe(201);
  await book(page, "Reading now", "currently-reading", 40);
  await page.reload();
  const row = page.getByRole("region", { name: "Watching & Reading", exact: true }).getByRole("listitem");
  await expect(row).toHaveText([/Reading now/, /The Quiet Orchard/, /Harbor Lights/]);
  await expect(
    page.getByRole("link", { name: "Bring your movies and shows from Letterboxd", exact: true }),
  ).toBeVisible();

  // A show's panel.
  await row.getByRole("link", { name: /Harbor Lights/ }).click();
  const show = page.getByRole("dialog", { name: "Harbor Lights" });
  const watched = page.waitForResponse((r) => r.url().includes("/library/tv/") && r.request().method() === "PATCH");
  await show.getByRole("button", { name: "Mark S1 E1 watched" }).click();
  expect((await watched).ok()).toBe(true);
  await show.getByRole("button", { name: "Close", exact: true }).click();
  await expect(row).toHaveText([/Harbor Lights.*S1 E1/, /Reading now/, /The Quiet Orchard/]);
  // And a book's, which is Books' over Shows' profile.
  await row.getByRole("link", { name: /Reading now/ }).click();
  const reading = page.getByRole("dialog", { name: "Reading now" });
  const read = page.waitForResponse((r) => r.url().includes("/api/books/") && r.request().method() === "PATCH");
  await reading.getByRole("button", { name: "+10 pages" }).click();
  expect((await read).ok()).toBe(true);
  await reading.getByRole("button", { name: "Close", exact: true }).click();
  await expect(row).toHaveText([/Reading now.*50 \/ 200 pages/, /Harbor Lights/, /The Quiet Orchard/]);
});

test("Books activity follows shelf changes, stays private, exports, and cascades on deletion", async ({
  page,
  browser,
}) => {
  const me = await openProfile(page);
  const friend = await otherPerson(browser);
  try {
    const saved = await book(friend.page, "Feed book", "want-to-read", 0, 200, 8231856);
    const feed = async () => (await (await page.request.get("/api/social/activity")).json()).data;
    expect(await feed()).toEqual([]);
    await page.request.post("/api/social/friends", { data: { username: friend.user.username } });
    await friend.page.request.post(`/api/social/friends/${me.id}/accept`, { data: {} });
    expect((await feed()).map((item: { kind: string }) => item.kind)).toEqual(["book-planned"]);
    expect((await feed())[0].data).toEqual({ title: "Feed book", coverId: 8231856 });
    // A private Planner-style activity row must never appear in friends' activity.
    await withDatabase((db) =>
      db.query("INSERT INTO activity (user_id, kind, data) VALUES ($1, 'event-added', $2)", [
        friend.id,
        { title: "Private event" },
      ]),
    );
    const patch = (change: object) =>
      friend.page.request.patch(`/api/books/${saved.id}`, { data: { ...saved, ...change } });
    expect((await patch({ shelf: "currently-reading", pagesRead: 10 })).ok()).toBe(true);
    expect((await feed()).map((item: { kind: string }) => item.kind)).toEqual(["book-reading"]);
    const before = (await feed())[0];
    expect((await patch({ shelf: "currently-reading", pagesRead: 30 })).ok()).toBe(true);
    expect((await feed())[0].id).toBe(before.id);
    expect((await patch({ shelf: "finished" })).ok()).toBe(true);
    expect((await feed()).map((item: { kind: string }) => item.kind)).toEqual(["book-finished"]);
    await page.reload();
    await expect(page.getByRole("region", { name: "Friends’ activity", exact: true })).toContainText(
      `${friend.user.name} finished reading Feed book`,
    );
    // The same in Shows' profile: friends' activity is their watching and their reading.
    await page.goto("/shows/profile");
    await expect(page.getByRole("region", { name: "Friends’ activity", exact: true })).toContainText(
      `${friend.user.name} finished reading Feed book`,
    );
    await page.goto("/books/profile");
    await page.getByRole("link", { name: "Feed book", exact: true }).click();
    await expect(page).toHaveURL(`/books/profile/${friend.id}`);
    await expect(page.getByRole("region", { name: "Finished", exact: true })).toContainText("Feed book");
    const archive = await exportedData(friend.page.request);
    expect(archive.activity).toContainEqual(
      expect.objectContaining({ kind: "book-finished", bookId: saved.id, data: { title: "Feed book" } }),
    );
    expect(archive.social.friends[0].username).toBe(me.username);
    expect((await friend.page.request.delete(`/api/books/${saved.id}`)).ok()).toBe(true);
    expect(await feed()).toEqual([]);
    await page.request.delete(`/api/social/friends/${friend.id}`);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Finished", exact: true })).toHaveCount(0);
  } finally {
    await friend.context.close();
  }
});

test("a failed Books activity write rolls back the shelf change and preserves earlier activity", async ({ page }) => {
  const me = await openProfile(page);
  const saved = await book(page, "Keep my shelf");
  const suffix = randomUUID().replaceAll("-", "");
  const trigger = `e2e_social_${suffix}`;
  // The trigger affects this test's account only, never concurrent test accounts.
  await withDatabase(async (db) => {
    await db.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.user_id = '${me.id}'::uuid AND NEW.book_id IS NOT NULL THEN
        RAISE EXCEPTION 'Simulated activity write failure'; END IF; RETURN NEW; END $$`);
    await db.query(`CREATE TRIGGER ${trigger} BEFORE INSERT ON activity FOR EACH ROW EXECUTE FUNCTION ${trigger}()`);
  });
  try {
    const failed = await page.request.patch(`/api/books/${saved.id}`, { data: { ...saved, shelf: "finished" } });
    expect(failed.status()).toBe(500);
    const books = (await (await page.request.get("/api/books")).json()).data;
    expect(books[0]).toMatchObject({ id: saved.id, shelf: "want-to-read", pagesRead: 0 });
    const { rows } = await withDatabase((db) => db.query("SELECT kind FROM activity WHERE book_id=$1", [saved.id]));
    expect(rows).toEqual([{ kind: "book-planned" }]);
    const insertion = await page.request.post("/api/books", { data: { title: "Must roll back too" } });
    expect(insertion.status()).toBe(500);
    expect((await (await page.request.get("/api/books")).json()).data).toHaveLength(1);
  } finally {
    await withDatabase(async (db) => {
      await db.query(`DROP TRIGGER IF EXISTS ${trigger} ON activity`);
      await db.query(`DROP FUNCTION IF EXISTS ${trigger}()`);
    });
  }
});

test("your profile opened offline says so, and loads by itself once connected", async ({ page }) => {
  const me = await openProfile(page, "shows");
  await expect(page.getByRole("heading", { name: me.name, level: 1 })).toBeVisible();
  await appTab(page, "Movies & TV Shows", "Library").click();
  await expect(page).toHaveURL("/shows");
  await page.context().setOffline(true);
  await appTab(page, "Movies & TV Shows", "Profile").click();
  await expect(page.getByText("You’re offline. This loads once you’re connected.")).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByRole("heading", { name: me.name, level: 1 })).toBeVisible();
});

test("Shows refreshes friend discovery after friendships change", async ({ page, browser }) => {
  const me = await openProfile(page);
  const friend = await otherPerson(browser);
  try {
    await friend.page.request.post("/api/shows/library", {
      data: { type: "tv", tmdbId: mockBase + 101, status: "watching" },
    });
    await page.goto("/shows/discover");
    const added = page.getByRole("region", { name: "Added by Friends", exact: true });
    await added.scrollIntoViewIfNeeded();
    await expect(added).toContainText("No TV shows from friends yet.");
    await friend.page.request.post("/api/social/friends", { data: { username: me.username } });
    await page.request.post(`/api/social/friends/${friend.id}/accept`, { data: {} });
    const shows = page.getByRole("navigation", { name: "Movies & TV Shows", exact: true });
    await shows.getByRole("button", { name: "Library", exact: true }).click();
    await shows.getByRole("button", { name: "Discover", exact: true }).click();
    await added.scrollIntoViewIfNeeded();
    await expect(added.getByRole("button", { name: /^Harbor Lights,/ })).toBeVisible();
    await page.request.delete(`/api/social/friends/${friend.id}`);
    await shows.getByRole("button", { name: "Library", exact: true }).click();
    await shows.getByRole("button", { name: "Discover", exact: true }).click();
    await added.scrollIntoViewIfNeeded();
    await expect(added).toContainText("No TV shows from friends yet.");
  } finally {
    await friend.context.close();
  }
});

test("‹ Back on a friend's profile goes back to where it was opened from, or to your profile when it was loaded there", async ({
  page,
  browser,
}) => {
  const me = await openProfile(page, "shows");
  const friend = await otherPerson(browser);
  try {
    await page.request.post("/api/social/friends", { data: { username: friend.user.username } });
    await friend.page.request.post(`/api/social/friends/${me.id}/accept`, { data: {} });
    await page.reload();
    const banner = page.getByRole("banner");
    const back = banner.getByRole("link", { name: "Back", exact: true });

    // Opened from the Friends list: Back is the browser's back, no page loaded and no entry added.
    await page.getByRole("list", { name: "Your friends" }).getByRole("link").first().click();
    await expect(page).toHaveURL(`/shows/profile/${friend.id}`);
    await expect(banner).toContainText("Trackers");
    await expect(banner.getByRole("link", { name: "Home", exact: true })).toHaveCount(0);
    await page.evaluate(() => Object.assign(window, { sameDocument: true }));
    const entries = await page.evaluate(() => history.length);
    await back.click();
    await expect(page).toHaveURL("/shows/profile");
    await expect(appTab(page, "Movies & TV Shows", "Profile")).toHaveAttribute("aria-current", "page");
    expect(await page.evaluate(() => "sameDocument" in window)).toBe(true);
    expect(await page.evaluate(() => history.length)).toBe(entries);

    // Loaded there (a link from elsewhere, a reload): Back goes to your profile in Shows.
    await page.goto(`/shows/profile/${friend.id}`);
    await back.click();
    await expect(page).toHaveURL("/shows/profile");
    await expect(appTab(page, "Movies & TV Shows", "Profile")).toHaveAttribute("aria-current", "page");
  } finally {
    await friend.context.close();
  }
});
