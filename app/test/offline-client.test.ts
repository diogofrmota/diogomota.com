import { onlineManager, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError, apiRequest, userHeader } from "@/lib/api-request";
import { openOfflineClient } from "@/lib/offline-client";

// A browser with what the journals need: storage that lists its keys, and locks held until let go.
class FakeStorage {
  getItem(key: string) {
    return (this as unknown as Record<string, string>)[key] ?? null;
  }
  setItem(key: string, value: string) {
    (this as unknown as Record<string, string>)[key] = value;
  }
  removeItem(key: string) {
    delete (this as unknown as Record<string, string>)[key];
  }
}
function fakeLocks() {
  const held = new Set<string>();
  return {
    held,
    request: async (name: string, _options: object, run: (lock: object | null) => Promise<void>) => {
      if (held.has(name)) return run(null);
      held.add(name);
      try {
        await run({ name });
      } finally {
        held.delete(name);
      }
    },
  };
}

let storage: FakeStorage;
let locks: ReturnType<typeof fakeLocks>;
let browser: EventTarget;
beforeEach(() => {
  storage = new FakeStorage();
  locks = fakeLocks();
  browser = new EventTarget();
  vi.stubGlobal("window", browser);
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", { onLine: true, locks });
});
const closing: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of closing.splice(0)) await close();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

const key = (slot = "") => `diogomota-cache:ana:fitness:v1${slot && `:tab:${slot}`}:pending`;
/** A journal with changes, as a closed tab left it: one of them on its way as it was closed. */
const journal = (...changes: string[]) =>
  JSON.stringify({
    format: "operations-v1",
    mutations: changes.map((variables, i) => ({
      mutationKey: ["fitness", "change"],
      scope: { id: "fitness" },
      state: { status: "pending", isPaused: i > 0, variables, failureCount: 0, submittedAt: i },
    })),
  });
const waiting = (slot?: string) =>
  JSON.parse(storage.getItem(key(slot)) ?? '{"mutations":[]}').mutations.map(
    (mutation: { state: { variables: string } }) => mutation.state.variables,
  );
function open(send: (change: string) => Promise<unknown>, options: { sendOnly?: boolean; valid?: () => boolean } = {}) {
  const opened = vi.fn<(owner: { client: QueryClient }) => void>();
  const warn = vi.fn();
  const close = openOfflineClient({
    user: "ana",
    app: "fitness",
    version: "1",
    setup: (client) =>
      client.setMutationDefaults(["fitness", "change"], { mutationFn: send, scope: { id: "fitness" } }),
    opened: options.sendOnly ? undefined : opened,
    warn,
    validSession: options.valid ?? (() => true),
  });
  closing.push(close);
  return { opened, warn, close };
}

test("what closed pages left goes out from another page, in order, and leaves its journal", async () => {
  storage.setItem(key(), journal("1", "2", "3"));
  storage.setItem(key("x"), journal("4"));
  const sent: string[] = [];
  open(async (change) => sent.push(change), { sendOnly: true });
  await vi.waitFor(() => expect([...sent].sort()).toEqual(["1", "2", "3", "4"]));
  expect(sent.filter((change) => change !== "4")).toEqual(["1", "2", "3"]);
  await vi.waitFor(() => expect([waiting(), waiting("x"), locks.held.size]).toEqual([[], [], 0]));
});

test("one of them the server refuses says so; one it can't take now stays, with those after it", async () => {
  storage.setItem(key(), journal("refused", "busy", "after"));
  const { warn } = open(
    async (change) => {
      throw change === "refused" ? new ApiError("That run is gone.", 404) : new ApiError("Too many.", 429, 60_000);
    },
    { sendOnly: true },
  );
  await vi.waitFor(() => expect(waiting()).toEqual(["busy", "after"]));
  expect(warn).toHaveBeenCalledWith({ message: "A change made here earlier couldn't be saved. That run is gone." });
});

test("the app opens with the journal that has changes, not an empty one", async () => {
  storage.setItem(key(), journal());
  storage.setItem(key("x"), journal("1"));
  vi.stubGlobal("navigator", { onLine: false, locks });
  const { opened } = open(async () => {});
  await vi.waitFor(() => expect(opened).toHaveBeenCalled());
  const { client } = opened.mock.calls[0][0];
  expect(
    client
      .getMutationCache()
      .getAll()
      .map((mutation) => mutation.state.variables),
  ).toEqual(["1"]);
});

test("an app opened from home waits for home to let its changes go, so they show in it", async () => {
  storage.setItem(key(), journal("1"));
  vi.stubGlobal("navigator", { onLine: false, locks });
  const { close } = open(async () => {}, { sendOnly: true });
  await vi.waitFor(() => expect(locks.held.size).toBe(1));
  void close();
  const { opened } = open(async () => {});
  await vi.waitFor(() => expect(opened).toHaveBeenCalled());
  expect(opened.mock.calls[0][0].client.getMutationCache().getAll()).toHaveLength(1);
});

test("nothing is sent once somebody else logs in", async () => {
  storage.setItem(key(), journal("1"));
  const send = vi.fn(async () => {});
  open(send, { sendOnly: true, valid: () => false });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(send).not.toHaveBeenCalled();
  expect(waiting()).toEqual(["1"]);
});

test("a waiting change says whose it is, and stays for them when someone else is logged in", async () => {
  storage.setItem(key(), journal("1"));
  const fetched = vi.fn<(url: string, init: { headers: Record<string, string> }) => Promise<Response>>(async () =>
    Response.json({ error: "Please log in again." }, { status: 401 }),
  );
  vi.stubGlobal("fetch", fetched);
  open((change) => apiRequest("/api/fitness/goals", { method: "PATCH", body: { change }, fallback: "No." }), {
    sendOnly: true,
  });
  await vi.waitFor(() => expect(fetched).toHaveBeenCalledOnce());
  expect(fetched.mock.calls[0][1].headers[userHeader]).toBe("ana");
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(waiting()).toEqual(["1"]);
  // Not a request of anything else on the page.
  await apiRequest("/api/fitness", { fallback: "No." }).catch(() => {});
  expect(fetched.mock.calls[1][1].headers).not.toHaveProperty(userHeader);
});
