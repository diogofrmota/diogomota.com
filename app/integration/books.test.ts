import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { assertTestIsolation } from "../e2e/isolation";

const session = vi.hoisted(() => ({ id: "" }));
vi.mock("@/auth", () => ({ getSession: async () => ({ user: { id: session.id } }) }));
import { PATCH } from "../app/api/books/[id]/route";
import { GET, POST } from "../app/api/books/route";
import type { Book } from "../lib/book-types";
import { localParts } from "../lib/calendar";
import { getPool } from "../lib/db";
import { readSocialProfile } from "../lib/social";

assertTestIsolation();
afterAll(() => getPool().end());

beforeEach(async () => {
  session.id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    session.id,
    `test_${session.id.replaceAll("-", "").slice(0, 12)}`,
    `${session.id}@example.test`,
  ]);
});

const url = "http://localhost:3000/api/books";
const request = (method: string, body?: object) =>
  new Request(url, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
async function add(book: object): Promise<Book> {
  const response = await POST(request("POST", book), { params: Promise.resolve({}) });
  expect(response.status).toBe(201);
  return (await response.json()).data;
}
async function save(book: object & { id: string }, changes: object): Promise<Book> {
  const response = await PATCH(request("PATCH", { ...book, ...changes }), { params: Promise.resolve({ id: book.id }) });
  expect(response.status).toBe(200);
  return (await response.json()).data;
}
const today = () => localParts(new Date()).date;
/** As a page from before these were there sends it. */
const asBefore = (book: Book) => ({ ...book, percentRead: undefined, finishedOn: undefined });

it("Stopped keeps the page, says nothing to friends, and isn't counted as finished", async () => {
  const book = await add({ title: "Dune", totalPages: 400, pagesRead: 120, shelf: "currently-reading" });
  const stopped = await save(book, { shelf: "stopped" });
  expect(stopped).toMatchObject({ shelf: "stopped", pagesRead: 120, finishedOn: null });
  const { rows } = await getPool().query("SELECT kind FROM activity WHERE user_id = $1", [session.id]);
  expect(rows).toEqual([{ kind: "book-reading" }]);
  const { books } = await readSocialProfile(session.id);
  expect(books.stats).toMatchObject({ finished: 0, currentlyReading: 0 });
  expect(books.items[0]).not.toHaveProperty("finishedOn");
});

it("the finish date: the day it moves to Finished, not made up for one added there, set right or cleared", async () => {
  const old = await add({ title: "Read long ago", shelf: "finished" });
  expect(old.finishedOn).toBeNull();
  // Saved again from an older page: still not known.
  expect((await save(asBefore(old), { author: "Someone" })).finishedOn).toBeNull();
  expect((await save(old, { finishedOn: "2019-08-01" })).finishedOn).toBe("2019-08-01");
  expect((await save(old, { finishedOn: null })).finishedOn).toBeNull();

  const book = await add({ title: "Dune", totalPages: 400, pagesRead: 120, shelf: "currently-reading" });
  const finished = await save(asBefore(book), { pagesRead: 400 });
  expect(finished).toMatchObject({ shelf: "finished", finishedOn: today() });
  // The day it was finished offline, not the day that was sent.
  expect((await save(book, { shelf: "finished", finishedOn: "2026-01-02" })).finishedOn).toBe("2026-01-02");
  expect((await save(book, { finishedOn: "2026-01-02" })).finishedOn).toBeNull();
  const listed = await (await GET(request("GET"), { params: Promise.resolve({}) })).json();
  expect(listed.data.map((entry: Book) => entry.finishedOn)).toEqual([null, null]);
});

it("progress by percentage is kept for the book, also by a page that doesn't know of it", async () => {
  const book = await add({ title: "An audiobook", shelf: "currently-reading", percentRead: 38 });
  expect(book).toMatchObject({ percentRead: 38, pagesRead: 0 });
  expect((await save(asBefore(book), { author: "A. Reader" })).percentRead).toBe(38);
  const counted = await save(book, { totalPages: 200 });
  expect(counted).toMatchObject({ percentRead: 38, pagesRead: 76 });
  expect(await save(asBefore(counted), { pagesRead: 100 })).toMatchObject({ percentRead: 50, pagesRead: 100 });
  const finished = await save(counted, { percentRead: 100, finishedOn: undefined });
  expect(finished).toMatchObject({ shelf: "finished", pagesRead: 200, finishedOn: today() });
  expect(await save(asBefore(finished), { shelf: "currently-reading", pagesRead: 0 })).toMatchObject({
    shelf: "currently-reading",
    percentRead: 0,
  });
  // Back to pages.
  expect((await save(counted, { percentRead: null, pagesRead: 80 })).percentRead).toBeNull();
});

it("the previous release, brought back, can still save a book on any shelf it knows", async () => {
  const { id } = await add({ title: "Dune", totalPages: 400, percentRead: 30, shelf: "currently-reading" });
  await save({ id, title: "Dune", totalPages: 400 } as Book, { shelf: "stopped", pagesRead: 120 });
  for (const [shelf, pages] of [
    ["currently-reading", 200],
    ["finished", 400],
    ["want-to-read", 0],
  ])
    await getPool().query("UPDATE books SET shelf = $2, pages_read = $3 WHERE id = $1", [id, shelf, pages]);
});
