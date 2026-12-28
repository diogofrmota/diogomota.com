import { onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { answered as whenAnswered, defineChanges, setupChanges, unlessGone } from "@/components/common/changes";
import { ApiError, apiRequest } from "@/lib/api-request";
import { safeToRepeat } from "@/lib/offline-retry";
import { setupBooks } from "@/components/books/books-data";
import { setupFitness } from "@/components/fitness/fitness-data";
import { sendRecipes } from "@/components/recipes/recipes-data";
import { setupPlanner } from "@/components/planner/planner-data";
import { setupShows } from "@/components/shows/library";

afterEach(() => vi.unstubAllGlobals());

type Note = { id: string; text: string };
type Change = { kind: "add"; note: Note } | { kind: "delete"; id: string };
const queryKey = ["notes", "/"];
const changeKey = ["notes", "change"];
function notes(send: (change: Change) => Promise<unknown>, extra = {}) {
  const client = new QueryClient();
  const changes = defineChanges<Note[], Change>({
    queryKey,
    changeKey,
    scope: "notes",
    apply: (list, change) =>
      change.kind === "add" ? [...list, change.note] : list.filter((note) => note.id !== change.id),
    send,
    ...extra,
  });
  setupChanges(client, changes);
  client.setQueryData(queryKey, [{ id: "1", text: "Milk" }]);
  const make = (change: Change) => client.getMutationCache().build(client, { mutationKey: changeKey }).execute(change);
  return { client, make };
}

test("a load that began before a delete doesn't bring back what it deleted", async () => {
  let answer: (notes: Note[]) => void = () => {};
  const load = vi.fn(
    () =>
      new Promise<Note[]>((resolve) => {
        answer = resolve;
      }),
  );
  const { client, make } = notes(async () => null);
  const stop = new QueryObserver(client, { queryKey, queryFn: load }).subscribe(() => {});
  await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
  await make({ kind: "delete", id: "1" });
  answer([{ id: "1", text: "Milk" }]);
  await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  expect(client.getQueryData(queryKey)).toEqual([]);
  answer([]);
  stop();
  client.clear();
});

test("a refused change is told apart from one made elsewhere, which loads the data again", async () => {
  const refusal = { status: 400 };
  const onRefused = vi.fn();
  const { client, make } = notes(() => Promise.reject(new ApiError("No.", refusal.status)), { onRefused });
  const invalidated = () => client.getQueryState(queryKey)?.isInvalidated;
  await expect(make({ kind: "delete", id: "1" })).rejects.toThrow("No.");
  expect(onRefused).toHaveBeenCalledOnce();
  expect(invalidated()).toBe(false);
  refusal.status = 409;
  await expect(make({ kind: "delete", id: "1" })).rejects.toThrow("No.");
  expect(invalidated()).toBe(true);
  expect(client.getQueryData(queryKey)).toHaveLength(1);
});

test("a form hears that its change was saved, refused, or only kept here for later", async () => {
  let send = async (): Promise<unknown> => null;
  const { client, make } = notes(() => send());
  const outcome = () => {
    make({ kind: "delete", id: "1" }).catch(() => {});
    return whenAnswered(client);
  };
  expect(await outcome()).toBe(true);
  send = () => Promise.reject(new ApiError("No.", 409));
  await expect(outcome()).rejects.toThrow("No.");
  onlineManager.setOnline(false);
  expect(await outcome()).toBe(false);
  onlineManager.setOnline(true);
  client.clear();

  // A connection too weak to answer.
  vi.useFakeTimers();
  send = () => new Promise(() => {});
  const weak = outcome();
  await vi.advanceTimersByTimeAsync(5000);
  expect(await weak).toBe(false);
  vi.useRealTimers();
  client.clear();
});

test("deleting what is gone is done; another failure isn't", () => {
  expect(unlessGone(new ApiError("Not found.", 404))).toBeNull();
  expect(() => unlessGone(new ApiError("No.", 500))).toThrow("No.");
});

test("every app's changes are among those that wait rather than fail, under the names devices have kept", () => {
  const client = new QueryClient();
  setupBooks(client);
  setupPlanner(client);
  setupFitness(client);
  setupShows(client);
  sendRecipes(client, "ana");
  const registered = safeToRepeat.filter((key) => client.getMutationDefaults(key).mutationFn);
  expect(registered.map((key) => key.join("/")).sort()).toEqual([
    "books/change",
    "fitness/change",
    "recipes/change",
    "shared/event-change",
    "shared/pin-change",
    "shared/task-change",
    "shows/library-add",
    "shows/library-change",
    "trackers/goals",
  ]);
});

const answered = (response: Response) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => response.clone()),
  );
const send = (body: object = {}) => apiRequest("/api/x", { method: "POST", body, queued: true, fallback: "Failed." });

test("a queued change outlives the page and gives up on a connection that hangs; too large a one only the latter", async () => {
  answered(Response.json({ data: 1 }));
  await send({ text: "é".repeat(20_000) });
  await send({ text: "é".repeat(40_000) });
  const requests = vi.mocked(fetch).mock.calls.map((call) => call[1]!);
  expect(requests.map((init) => init.keepalive)).toEqual([true, false]);
  expect(requests.every((init) => init.signal instanceof AbortSignal)).toBe(true);
});

test("too many requests says how long to wait; an answer that isn't one counts as no connection", async () => {
  answered(Response.json({ error: "Too many." }, { status: 429, headers: { "Retry-After": "42" } }));
  await expect(send()).rejects.toMatchObject({ status: 429, retryAfterMs: 42_000, message: "Too many." });
  answered(new Response("<h1>Welcome to the hotel's wifi</h1>"));
  await expect(send()).rejects.toMatchObject({ status: 0 });
  answered(new Response("<h1>502</h1>", { status: 502 }));
  await expect(send()).rejects.toMatchObject({ status: 502, message: "Failed.", retryAfterMs: undefined });
});
