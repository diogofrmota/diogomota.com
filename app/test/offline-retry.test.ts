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
  const sending = keepTrying(client, { active, onLoggedOut });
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

test.each([400, 403, 404, 409, 429, 500])("a %i is an answer: the change is refused, at once", async (status) => {
  const send = vi.fn(refuse(status));
  const { change } = trying(send);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(change.state.status).toBe("error");
  expect(send).toHaveBeenCalledOnce();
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
