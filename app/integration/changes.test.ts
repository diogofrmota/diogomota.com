import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";
import { assertTestIsolation } from "../e2e/isolation";

const session = vi.hoisted(() => ({ id: "" }));
vi.mock("@/auth", () => ({ getSession: async () => ({ user: { id: session.id } }) }));
import { POST } from "../app/api/books/route";
import { getPool } from "../lib/db";

assertTestIsolation();
afterAll(() => getPool().end());

async function logInAsNew() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  session.id = id;
  return id;
}
const add = (book: object) =>
  POST(
    new Request("http://localhost:3000/api/books", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(book),
    }),
    { params: Promise.resolve({}) },
  );

it("a book sent twice, its first answer lost, is there once; its id is nobody else's to use", async () => {
  const user = await logInAsNew();
  const book = { id: randomUUID(), title: "Dune", catalogId: "OL893415W", shelf: "currently-reading", pagesRead: 10 };
  const first = await add(book);
  expect(first.status).toBe(201);
  const { data } = await first.json();
  expect(data).toMatchObject(book);
  const second = await add(book);
  expect(second.status).toBe(201);
  expect((await second.json()).data).toEqual(data);
  // Friends hear of it once.
  const activity = await getPool().query("SELECT 1 FROM activity WHERE user_id = $1", [user]);
  expect(activity.rowCount).toBe(1);
  // The same work again, as a new book, is still refused.
  expect((await add({ ...book, id: randomUUID() })).status).toBe(409);
  await logInAsNew();
  const taken = await add(book);
  expect([taken.status, (await taken.json()).error]).toEqual([409, "Could not save the book. Try again."]);
});

it("past the rate limit, the answer says how long to wait", async () => {
  await logInAsNew();
  let response = await add({});
  for (let i = 0; i < 125 && response.status !== 429; i++) response = await add({});
  expect(response.status).toBe(429);
  const seconds = Number(response.headers.get("Retry-After"));
  expect(seconds).toBeGreaterThan(0);
  expect(seconds).toBeLessThanOrEqual(60);
});
