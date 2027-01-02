import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, newUser, test, type TestUser } from "./fixtures";
import { mockBase, openShows, otherPerson, section, userId } from "./shows";
const orchard = { type: "tv", tmdbId: mockBase + 1 } as const;
async function addTitle(
  page: Page,
  title: { type: "tv" | "movie"; tmdbId: number },
  status: "watching" | "planned",
  ...changes: object[]
) {
  expect((await page.request.post("/api/shows/library", { data: { ...title, status } })).status()).toBe(201);
  for (const data of changes)
    expect((await page.request.patch(`/api/shows/library/${title.type}/${title.tmdbId}`, { data })).status()).toBe(200);
}
const named = (id: string, user: TestUser) => ({ id, username: user.username, avatarUrl: null, name: user.name });
const friendsState = async (page: Page) => (await (await page.request.get("/api/social/friends")).json()).data;
test("only accepted friends can read a library through the API, and every friends request is checked @smoke", async ({
  page,
  browser,
  baseURL,
  playwright,
}) => {
  test.slow();
  const me = await openShows(page);
  const meId = await userId(me.username);
  const friend = await otherPerson(browser);
  const stranger = await otherPerson(browser);
  await addTitle(friend.page, orchard, "watching", { currentSeason: 1, currentEpisode: 2 }); // 2 × 45 minutes
  const profileOf = (from: Page, id: string) => from.request.get(`/api/social/profiles/${id}`);
  const post = (from: Page, path: string, data: object = {}, headers: Record<string, string> = {}) =>
    from.request.post(`/api/social/friends${path}`, { data, headers });
  const remove = (from: Page, id: string) => from.request.delete(`/api/social/friends/${id}`);
  const person = (who: { id: string; user: TestUser }) => named(who.id, who.user);
  const noOne = { friends: [], incoming: [], outgoing: [], blocked: [], cheers: 0 };
  const noBooks = { stats: { wantToRead: 0, currentlyReading: 0, finished: 0, pagesRead: 0 }, items: [] };

  // Nobody's library before a request is accepted, and never a stranger's or
  // that of an id nobody has; my own profile is mine.
  for (const id of [friend.id, stranger.id, randomUUID(), "not-an-id"]) {
    const response = await profileOf(page, id);
    expect(response.status(), id).toBe(404);
    expect((await response.json()).error).toBe("Profile not found.");
  }
  expect((await profileOf(page, meId)).status()).toBe(200);

  // A request: still not.
  const request = await post(page, "", { username: friend.user.username });
  expect(request.status()).toBe(201);
  expect((await request.json()).data).toEqual({ ...noOne, outgoing: [person(friend)] });
  expect((await profileOf(page, friend.id)).status()).toBe(404);
  expect((await profileOf(friend.page, meId)).status()).toBe(404);
  // Only the person asked accepts or declines; only the one who asked cancels.
  for (const [from, path] of [
    [page, `/${friend.id}/accept`],
    [page, `/${friend.id}/decline`],
    [friend.page, `/${meId}/cancel`],
    [stranger.page, `/${meId}/accept`],
    [stranger.page, `/${friend.id}/accept`],
    [stranger.page, `/${meId}/cancel`],
  ] as const) {
    const response = await post(from, path);
    expect(response.status(), path).toBe(404);
    expect((await response.json()).error).toBe("This friend request isn't there anymore.");
  }
  expect((await remove(friend.page, meId)).status()).toBe(404);
  expect(await friendsState(friend.page)).toEqual({ ...noOne, incoming: [named(meId, me)] });

  // Accepted: we see each other's libraries; the stranger still sees neither.
  const accepted = await post(friend.page, `/${meId}/accept`);
  expect(accepted.status()).toBe(200);
  expect((await accepted.json()).data).toEqual({ ...noOne, friends: [named(meId, me)] });
  const friendProfile = await profileOf(page, friend.id);
  expect(friendProfile.status()).toBe(200);
  expect((await friendProfile.json()).data).toMatchObject({
    ...person(friend),
    shows: {
      stats: { tvCompleted: 0, moviesCompleted: 0, episodesWatched: 2, minutesWatched: 90 },
      items: [{ title: "The Quiet Orchard", library: { status: "watching", currentSeason: 1, currentEpisode: 2 } }],
    },
  });
  expect((await (await profileOf(friend.page, meId)).json()).data).toEqual({
    ...named(meId, me),
    shows: { stats: { tvCompleted: 0, moviesCompleted: 0, episodesWatched: 0, minutesWatched: 0 }, items: [] },
    books: noBooks,
    inProgress: [],
    // What both have Planned, what they loved that isn't here, and what both did: nothing here.
    bothPlanned: [],
    theyLoved: { titles: [], books: [] },
    bothLoved: { titles: [], books: [] },
  });
  expect((await profileOf(stranger.page, friend.id)).status()).toBe(404);
  expect((await profileOf(stranger.page, meId)).status()).toBe(404);
  expect((await (await stranger.page.request.get("/api/shows/discover/tv/friends")).json()).data).toEqual([]);
  expect(
    (await (await page.request.get("/api/shows/discover/tv/friends")).json()).data.map(
      (title: { title: string }) => title.title,
    ),
  ).toEqual(["The Quiet Orchard"]);
  // And the stranger can't end it.
  for (const id of [friend.id, meId]) expect((await remove(stranger.page, id)).status()).toBe(404);
  expect((await post(stranger.page, `/${friend.id}/decline`)).status()).toBe(404);
  expect((await profileOf(page, friend.id)).status()).toBe(200);

  // Removed: not anymore, for either of us.
  const removed = await remove(page, friend.id);
  expect(removed.status()).toBe(200);
  expect((await removed.json()).data).toEqual(noOne);
  const again = await remove(page, friend.id);
  expect(again.status()).toBe(404);
  expect((await again.json()).error).toBe("You aren't friends with this person.");
  expect((await profileOf(page, friend.id)).status()).toBe(404);
  expect((await profileOf(friend.page, meId)).status()).toBe(404);
  expect(await friendsState(friend.page)).toEqual(noOne);

  // Asking each other at the same moment makes friends.
  const both = await Promise.all([
    post(page, "", { username: stranger.user.username }),
    post(stranger.page, "", { username: me.username }),
  ]);
  expect(both.map((response) => response.status())).toEqual([201, 201]);
  expect((await friendsState(page)).friends).toEqual([person(stranger)]);
  expect((await friendsState(stranger.page)).friends).toEqual([named(meId, me)]);

  // Refused requests.
  expect((await post(page, "", { username: friend.user.username })).status()).toBe(201);
  const refused: [object, number, string][] = [
    [{}, 400, "Enter a username."],
    [{ username: "   " }, 400, "Enter a username."],
    [{ username: 42 }, 400, "Enter a username."],
    [{ username: "no such user" }, 400, "Usernames have 3-20 characters: a-z, 0-9 and _."],
    [{ username: newUser().username }, 404, "No account has the username"],
    [{ username: me.username.toUpperCase() }, 400, "That's your own username."],
    [{ username: friend.user.username }, 409, `You've already sent ${friend.user.username} a friend request.`],
    [{ username: stranger.user.username }, 409, `You're already friends with ${stranger.user.username}.`],
  ];
  for (const [data, status, error] of refused) {
    const response = await post(page, "", data);
    expect(response.status(), JSON.stringify(data)).toBe(status);
    expect((await response.json()).error).toContain(error);
  }
  // Unknown endpoints, other sites and bodies that aren't JSON.
  expect((await post(page, `/${friend.id}/befriend`)).status()).toBe(404);
  // A friend is removed (DELETE), not posted to; their profile is /api/social/profiles.
  expect((await post(page, `/${friend.id}`)).status()).toBe(405);
  expect((await page.request.get(`/api/social/friends/${friend.id}/library`)).status()).toBe(404);
  // The list is read and posted to, not deleted.
  expect((await page.request.delete("/api/social/friends")).status()).toBe(405);
  expect((await post(page, "", { username: friend.user.username }, { Origin: "https://evil.example" })).status()).toBe(
    403,
  );
  expect((await post(page, `/${meId}/accept`, {}, { Origin: "https://evil.example" })).status()).toBe(403);
  expect(
    (
      await page.request.delete(`/api/social/friends/${stranger.id}`, { headers: { Origin: "https://evil.example" } })
    ).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post("/api/social/friends", { data: "username=x", headers: { "Content-Type": "text/plain" } })
    ).status(),
  ).toBe(415);
  expect((await friendsState(page)).friends).toEqual([person(stranger)]);

  // Logged out: 401.
  const anonymous = await playwright.request.newContext({ baseURL });
  expect((await anonymous.get("/api/social/friends")).status()).toBe(401);
  expect((await anonymous.get(`/api/social/profiles/${friend.id}`)).status()).toBe(401);
  expect((await anonymous.post("/api/social/friends", { data: { username: friend.user.username } })).status()).toBe(
    401,
  );
  expect((await anonymous.delete(`/api/social/friends/${friend.id}`)).status()).toBe(401);
  await anonymous.dispose();

  // Each request says whether a username exists: at most 20 per 15 minutes.
  for (let i = 0; i < 20; i++)
    expect((await post(friend.page, "", { username: newUser().username })).status()).toBe(404);
  const limited = await post(friend.page, "", { username: me.username });
  expect(limited.status()).toBe(429);
  expect((await limited.json()).error).toBe("Too many friend requests. Try again later.");
  await friend.context.close();
  await stranger.context.close();
});

test("a friend is added by their exact username or their link, and nothing else finds them", async ({
  page,
  browser,
}) => {
  const me = await openShows(page);
  const bob = await otherPerson(browser);
  try {
    await page.goto("/shows/profile");
    const friends = section(page, "Friends");
    const field = friends.getByRole("textbox", { name: "Add a friend" });
    const send = friends.getByRole("button", { name: "Send request" });

    // Part of it finds nobody, and says so as for one nobody has.
    const part = bob.user.username.slice(0, -1);
    await field.fill(part);
    await send.click();
    await expect(friends.getByRole("alert")).toHaveText(`No account has the username ${part}.`);
    await expect(field).toHaveValue(part);
    await field.fill("@no spaces");
    await send.click();
    await expect(friends.getByText("Usernames have 3-20 characters: a-z, 0-9 and _.")).toBeVisible();

    await field.fill(`https://diogomota.com/friends/${bob.user.username}`);
    await send.click();
    await expect(friends.getByRole("status")).toHaveText(`Friend request sent to ${bob.user.username}.`);
    await expect(field).toHaveValue("");

    // Their own link, which asks nothing by itself; accepted there.
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await friends.getByRole("button", { name: "Copy my link" }).click();
    await expect(friends.getByText("Link copied.")).toBeVisible();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(new URL(link).pathname).toBe(`/friends/${me.username}`);
    await bob.page.goto(new URL(link).pathname);
    await expect(bob.page.getByText("They sent you a friend request.")).toBeVisible();
    expect((await friendsState(bob.page)).friends).toEqual([]);
    await bob.page.getByRole("button", { name: "Accept friend request" }).click();
    await expect(bob.page.getByRole("status")).toHaveText(`You and ${me.username} are now friends.`);
    await bob.page.goto(`/friends/${newUser().username}`);
    await expect(bob.page.getByRole("heading", { name: "No one found" })).toBeVisible();
  } finally {
    await bob.context.close();
  }
});

test("blocking a friend from their profile, and unblocking them", async ({ page, browser }) => {
  const me = await openShows(page);
  const bob = await otherPerson(browser);
  try {
    await page.request.post("/api/social/friends", { data: { username: bob.user.username } });
    await bob.page.request.post(`/api/social/friends/${await userId(me.username)}/accept`, { data: {} });
    await page.goto(`/shows/profile/${bob.id}`);
    await page.getByRole("button", { name: `Block ${bob.user.username}` }).click();
    await expect(page.getByText(`Block ${bob.user.username}?`)).toBeVisible();
    await page.getByRole("button", { name: "Block", exact: true }).click();
    await expect(page).toHaveURL("/shows/profile");
    const friends = section(page, "Friends");
    await expect(friends).toContainText("No friends yet.");
    // For them, the account isn't there.
    expect((await friendsState(bob.page)).friends).toEqual([]);
    const asked = await bob.page.request.post("/api/social/friends", { data: { username: me.username } });
    expect(asked.status()).toBe(404);
    expect((await bob.page.request.get(`/api/social/profiles/${await userId(me.username)}`)).status()).toBe(404);

    await friends.getByText("Blocked people (1)").click();
    await friends.getByRole("button", { name: `Unblock ${bob.user.username}` }).click();
    await expect(friends.getByText(`Unblocked ${bob.user.username}.`)).toBeVisible();
    expect((await friendsState(page)).blocked).toEqual([]);
  } finally {
    await bob.context.close();
  }
});
