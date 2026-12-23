import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "@/lib/api-request";
import { keepTrying } from "@/lib/offline-retry";
import { pauseLoading } from "@/lib/refetch-after-changes";

const key = ["recipes", "change"];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** A client whose changes are sent by `send`, and what is asked of it. */
function trying(send: () => Promise<unknown>, active = () => true) {
  const client = new QueryClient();
  client.setMutationDefaults(key, { mutationFn: send, scope: { id: "recipes" } });
  const onLoggedOut = vi.fn();
  const sending = keepTrying(client, { user: "ana", active, onLoggedOut });
  const change = client.getMutationCache().build(client, { mutationKey: key });
  void change.execute({ kind: "delete", id: "1" }).catch(() => {});
  return { client, change, sending, onLoggedOut };
}
const refuse = (status: number) => () => Promise.reject(new ApiError("No.", status));

test("a change waits while the app is down, less and less often, and is saved once it's back", async () => {
  let up = false;
  const send = vi.fn(() => (up ? Promise.resolve("saved") : refuse(502)()));
  const { change, sending } = trying(send);
  await vi.advanceTimersByTimeAsync(10 * 60_000);
  expect(change.state.status).toBe("pending");
  expect(sending.waiting()).toBe(true);
  // 1, 2, 4, 8 and 16 s, then every 30 s.
  expect(send.mock.calls.length).toBeLessThan(26);
  up = true;
  await vi.advanceTimersByTimeAsync(30_000);
  expect(change.state).toMatchObject({ status: "success", data: "saved" });
});

test.each([400, 403, 404, 409, 500])("a %i is an answer: the change is refused, at once", async (status) => {
  const send = vi.fn(refuse(status));
  const { change } = trying(send);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(change.state.status).toBe("error");
  expect(send).toHaveBeenCalledOnce();
});

test("changes past the rate limit wait as long as the server asks, then go out, all of them and in order", async () => {
  // As the server counts them: 2 a minute, from the first.
  let count = 0;
  let resetAt = 0;
  const saved: string[] = [];
  const send = vi.fn(async (change: string) => {
    if (Date.now() >= resetAt) [count, resetAt] = [0, Date.now() + 60_000];
    if (++count > 2) throw new ApiError("Too many requests.", 429, resetAt - Date.now());
    saved.push(change);
  });
  const client = new QueryClient();
  client.setMutationDefaults(key, { mutationFn: send, scope: { id: "recipes" } });
  const sending = keepTrying(client, { user: "ana", active: () => true, onLoggedOut: vi.fn() });
  const changes = ["1", "2", "3", "4", "5"].map((change) => {
    const mutation = client.getMutationCache().build(client, { mutationKey: key });
    void mutation.execute(change).catch(() => {});
    return mutation;
  });
  await vi.advanceTimersByTimeAsync(30_000);
  expect(saved).toEqual(["1", "2"]);
  // Asked once, not again and again meanwhile, and the ones behind it wait.
  expect(send).toHaveBeenCalledTimes(3);
  expect(sending.waiting()).toBe(true);
  expect(changes.map((change) => change.state.status)).toEqual(["success", "success", "pending", "pending", "pending"]);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(saved).toEqual(["1", "2", "3", "4", "5"]);
});

test("a 429 that doesn't say how long is tried again less and less often", async () => {
  const send = vi.fn(refuse(429));
  const { change } = trying(send);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(change.state.status).toBe("pending");
  expect(send).toHaveBeenCalledTimes(4);
});

test("once the login has expired, a change is kept but never sent again from this page", async () => {
  const send = vi.fn(refuse(401));
  const { change, sending, onLoggedOut } = trying(send);
  await vi.advanceTimersByTimeAsync(7 * 86_400_000);
  expect(change.state.status).toBe("pending");
  expect(sending.waiting()).toBe(true);
  expect(send).toHaveBeenCalledOnce();
  expect(onLoggedOut).toHaveBeenCalled();
});

test("a change waiting for its next try isn't sent once somebody else logs in, or its journal is let go", async () => {
  let active = true;
  const send = vi.fn(refuse(502));
  const { sending } = trying(send, () => active);
  await vi.advanceTimersByTimeAsync(500);
  active = false;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(send).toHaveBeenCalledOnce();
  active = true;
  const other = trying(send);
  await vi.advanceTimersByTimeAsync(500);
  other.sending.release();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(send).toHaveBeenCalledTimes(2);
  expect(sending.waiting()).toBe(true);
});

test("a load that a change's answer stopped runs again once the last change is done", async () => {
  const client = new QueryClient();
  const load = vi.fn(async ({ signal }: { signal: AbortSignal }) => {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    signal.throwIfAborted();
    return "new";
  });
  client.setQueryData(["recipes", "/"], "old");
  client.setMutationDefaults(key, {
    mutationFn: () => new Promise((resolve) => setTimeout(resolve, 1000)),
    scope: { id: "recipes" },
    onSuccess: () => pauseLoading(client, ["recipes", "/"], key),
  });
  const stop = new QueryObserver(client, { queryKey: ["recipes", "/"], queryFn: load }).subscribe(() => {});
  await vi.advanceTimersByTimeAsync(100);
  expect(load).toHaveBeenCalledOnce();
  for (let i = 0; i < 2; i++) void client.getMutationCache().build(client, { mutationKey: key }).execute(undefined);
  // The first is done and stopped it; the second is still on its way.
  await vi.advanceTimersByTimeAsync(1500);
  expect(load).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1000);
  expect(load).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(client.getQueryData(["recipes", "/"])).toBe("new");
  stop();
  client.clear();
});
