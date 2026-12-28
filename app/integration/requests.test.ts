import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { assertTestIsolation } from "../e2e/isolation";

const session = vi.hoisted(() => ({ id: "" }));
vi.mock("@/auth", () => ({ getSession: async () => ({ user: { id: session.id } }) }));
import { fromFriends, homeBadges } from "../lib/badges";
import { getPool } from "../lib/db";
import { acceptFriendRequest, removeFriend, sendFriendRequest } from "../lib/friends";
import { apiRoute } from "../lib/http";
import { savedLimit } from "../lib/rate-limit";
import { discoverSection } from "../lib/shows";
import { userHeader } from "../lib/api-request";
import { eventInput, taskCreate } from "../lib/schemas";

assertTestIsolation();
afterAll(() => getPool().end());

async function person() {
  const id = randomUUID();
  const username = `test_${id.replaceAll("-", "").slice(0, 12)}`;
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    username,
    `${id}@example.test`,
  ]);
  return { id, username };
}

it("friend requests are counted until they are answered, and recommendations only while you are friends", async () => {
  const me = await person();
  const friend = await person();
  await sendFriendRequest(friend.id, { username: me.username });
  expect(await fromFriends(me.id)).toEqual({ requests: 1, cheers: 0 });
  expect(await fromFriends(friend.id)).toEqual({ requests: 0, cheers: 0 });
  await acceptFriendRequest(me.id, friend.id);
  expect(await fromFriends(me.id)).toEqual({ requests: 0, cheers: 0 });

  const { rows } = await getPool().query(
    "INSERT INTO shows (type, tmdb_id, title) VALUES ('tv', $1, 'Recommended') RETURNING id",
    [1_900_000_000 + Math.floor(Math.random() * 1_000_000)],
  );
  await getPool().query("INSERT INTO recommendations (from_user, to_user, show_id) VALUES ($1, $2, $3)", [
    friend.id,
    me.id,
    rows[0].id,
  ]);
  const seen = async () => ({
    badge: (await homeBadges(me.id)).shows,
    discover: (await discoverSection(me.id, "tv", "recommended")).length,
  });
  expect(await seen()).toEqual({ badge: 1, discover: 1 });
  await removeFriend(me.id, friend.id);
  expect(await seen()).toEqual({ badge: 0, discover: 0 });
  // Asking again isn't enough; being friends again is, whoever asked.
  await sendFriendRequest(me.id, { username: friend.username });
  expect(await seen()).toEqual({ badge: 0, discover: 0 });
  await acceptFriendRequest(friend.id, me.id);
  expect(await seen()).toEqual({ badge: 1, discover: 1 });
});

it("text with a NUL character is refused with a 400, in a body or in the address", async () => {
  session.id = (await person()).id;
  const context = { params: Promise.resolve({}) };
  const url = "http://localhost:3100/api/test";
  const post = apiRoute({ label: "Test", body: taskCreate }, async ({ body }) => body);
  const send = (task: object) =>
    post(
      new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(task) }),
      context,
    );
  for (const task of [{ title: "a\0b" }, { title: "a", notes: "\0" }]) {
    const response = await send(task);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: expect.stringContaining("can't be saved") });
  }
  // The six characters \u0000, typed, are only text.
  expect((await send({ title: "a\\u0000b" })).status).toBe(200);

  const search = apiRoute({ label: "Test" }, async ({ searchParams }) => searchParams.get("q"));
  expect((await search(new Request(`${url}?q=an%00a`), context)).status).toBe(400);
  expect((await search(new Request(`${url}?q=ana`), context)).status).toBe(200);
});

it("a change made by someone else, sent from a page they left open, isn't saved as the one logged in now", async () => {
  const [ana, rita] = [await person(), await person()];
  session.id = rita.id;
  const saved = vi.fn(async () => null);
  const post = apiRoute({ label: "Test" }, saved);
  const send = (headers: Record<string, string>) =>
    post(
      new Request("http://localhost:3100/api/test", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: "{}",
      }),
      { params: Promise.resolve({}) },
    );
  expect((await send({ [userHeader]: ana.id })).status).toBe(401);
  expect(saved).not.toHaveBeenCalled();
  expect((await send({ [userHeader]: rita.id })).status).toBe(200);
  expect((await send({})).status).toBe(200);
});

it("an event in the year 0, which the database doesn't have, is refused", () => {
  const event = (year: string) => ({
    title: "Old",
    startsAt: `${year}-01-01T10:00:00.000Z`,
    endsAt: `${year}-01-01T11:00:00.000Z`,
    isGroup: true,
  });
  expect(eventInput.safeParse(event("0000")).success).toBe(false);
  expect(eventInput.safeParse(event("2026")).success).toBe(true);
});

it("a route without a limit of its own has the one they share, per user; null is none", async () => {
  const context = { params: Promise.resolve({}) };
  const get = () => new Request("http://localhost:3100/api/test");
  const one = apiRoute({ label: "Test" }, async () => null);
  const other = apiRoute({ label: "Test" }, async () => null);
  const photos = apiRoute({ label: "Test", limit: null }, async () => null);
  session.id = randomUUID();
  for (let i = 0; i < 300; i++)
    for (const route of [one, other]) expect((await route(get(), context)).status).toBe(200);
  const refused = await one(get(), context);
  expect(refused.status).toBe(429);
  expect(Number(refused.headers.get("Retry-After"))).toBeGreaterThan(0);
  expect((await photos(get(), context)).status).toBe(200);
  session.id = randomUUID();
  expect((await one(get(), context)).status).toBe(200);
});

it("changes are refused once a user has saved what they can in a day, theirs only, and reading isn't", async () => {
  const context = { params: Promise.resolve({}) };
  const url = "http://localhost:3100/api/test";
  const route = apiRoute({ label: "Test" }, async () => null);
  const save = (text: string) =>
    route(
      new Request(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      }),
      context,
    );
  session.id = randomUUID();
  // All of a day's but 5 KB: each change counts as what it sends and 1 KB more, so four small ones fit.
  savedLimit(session.id, 100 * 1024 * 1024 - 5 * 1024);
  for (let i = 0; i < 4; i++) expect((await save("small")).status).toBe(200);
  const refused = await save("small");
  expect(refused.status).toBe(429);
  expect(await refused.json()).toEqual({ error: expect.stringContaining("Try again tomorrow") });
  expect(Number(refused.headers.get("Retry-After"))).toBeGreaterThan(80_000);
  expect((await route(new Request(url), context)).status).toBe(200);
  session.id = randomUUID();
  expect((await save("small")).status).toBe(200);
});
