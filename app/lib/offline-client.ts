import "./before-leaving";
import type { OfflineNotice } from "./offline-notice";
import { QueryClient, onlineManager, type Query, type Mutation } from "@tanstack/react-query";
import { persistQueryClient, persistQueryClientSave, type Persister } from "@tanstack/react-query-persist-client";
import { offlineFormat, offlineKey, offlinePersister } from "./offline-storage";
import { keepTrying } from "./offline-retry";

export const offlineDehydrateOptions = {
  shouldDehydrateQuery: (query: Query) => query.meta?.persist === true && query.state.status === "success",
  shouldDehydrateMutation: (mutation: Mutation) => mutation.state.status === "pending",
};

const mutationsOf = (client: QueryClient) => client.getMutationCache().getAll();

/** Resolves once `done` is true, asked again after every change to `client`'s mutations. */
const settled = (client: QueryClient, done: () => boolean) =>
  new Promise<void>((resolve) => {
    const check = () => {
      if (!done()) return;
      stop();
      resolve();
    };
    const stop = client.getMutationCache().subscribe(check);
    check();
  });

// Home sending what an app left (no `opened`), which that app waits for, but not
// for long, when it is opened from there: else it would open without those changes.
let handover: Promise<unknown> = Promise.resolve();
const handoverMs = 2000;

/**
 * The browser's data for one app: `opened` gets its client, with what was kept on
 * this device and the changes not sent yet, which go out as soon as they can.
 *
 * Each tab has a journal of its own, held with a Web Lock, so one change is never
 * sent by two tabs at once; a tab also sends what the journals nobody holds have
 * (a tab closed before its changes went out). A lock is held until the request
 * under way is answered, so a closing tab doesn't race the next owner. Changes are
 * never copied from one journal to another.
 *
 * Without `opened`, only sends what closed tabs left. Returns how to close it,
 * which resolves once every journal is let go.
 */
export function openOfflineClient({
  user,
  app,
  version,
  setup,
  opened,
  warn,
  validSession,
  takeInitialClient,
}: {
  user: string;
  app: string;
  version: string;
  setup?: (client: QueryClient) => void;
  opened?: (owner: { client: QueryClient; persister: Persister }) => void;
  warn: (notice: OfflineNotice) => void;
  /** Whether the login this was opened with is still the device's. */
  validSession: () => boolean;
  takeInitialClient?: () => QueryClient | undefined;
}) {
  // v5 starts online=true and only observes future events. An offline document
  // reload must establish its current state before any restored mutation runs.
  onlineManager.setOnline(navigator.onLine);
  let disposed = false;
  // The page is going: nothing more is saved or waited for.
  let abandoned = false;
  let primary: QueryClient | undefined;
  const close = new Set<() => void>();
  const held = new Set<string>();
  let finished!: () => void;
  const completion = new Promise<void>((resolve) => {
    finished = resolve;
  });
  const base = offlineKey(user, app);
  const slots = () => [
    "",
    ...Object.keys(localStorage)
      .filter((key) => key.startsWith(`${base}:tab:`) && key.endsWith(":pending"))
      .map((key) => key.slice(`${base}:tab:`.length, -":pending".length)),
  ];
  const pending = (slot: string) => {
    try {
      return (
        JSON.parse(localStorage.getItem(`${offlineKey(user, app, slot)}:pending`) ?? "null")?.mutations?.length > 0
      );
    } catch {
      warn({
        message: "An older offline journal needs recovery and has been retained unchanged.",
        offerRecovery: true,
      });
      return false;
    }
  };

  /** Holds a journal until this is closed or, not the `main` one, its changes are sent. */
  async function hold(slot: string, main: boolean, claimed: (value: boolean) => void) {
    let writable = true;
    let release!: () => void;
    const closed = new Promise<void>((resolve) => {
      release = resolve;
    });
    close.add(release);
    const client = (main ? takeInitialClient?.() : undefined) ?? new QueryClient();
    client.setDefaultOptions({
      queries: { retry: 1, refetchOnWindowFocus: true, gcTime: 7 * 86400_000 },
    });
    setup?.(client);
    const sending = keepTrying(client, {
      user,
      active: validSession,
      onLoggedOut: () =>
        warn({
          message: "You've been logged out. Your changes are kept on this device: log in again to save them.",
        }),
    });
    // Keep reconnect handling while an unmounted view drains a request
    // already in flight. The React provider may have unsubscribed.
    client.mount();
    const persister = offlinePersister(
      localStorage,
      user,
      app,
      version,
      (key) => !!client.getMutationDefaults(key).mutationFn,
      warn,
      () => writable && !abandoned && validSession(),
      slot,
      // Only sending: the views kept there are the app's own to replace.
      opened ? undefined : null,
    );
    const kept = {
      queryClient: client,
      persister,
      buster: offlineFormat,
      dehydrateOptions: offlineDehydrateOptions,
    };
    const [unsubscribe, restored] = persistQueryClient({ ...kept, maxAge: Infinity });
    if (main) {
      primary = client;
      await restored;
      if (disposed || !validSession()) claimed(false);
      else {
        opened?.({ client, persister });
        claimed(true);
        void client.resumePausedMutations();
      }
      await closed;
    } else {
      claimed(true);
      // A change nobody is looking at: refused, it would be gone without a word.
      const refusals = client.getMutationCache().subscribe((event) => {
        if (event.type === "updated" && event.action.type === "error")
          warn({
            message: `A change made here earlier couldn't be saved. ${event.action.error?.message ?? ""}`.trim(),
          });
      });
      const sent = restored.then(() => {
        if (disposed) return;
        // It resolves at once while offline: the journal is held until they are really done.
        void client.resumePausedMutations();
        return settled(client, () => !mutationsOf(client).some((mutation) => mutation.state.status === "pending"));
      });
      await Promise.race([closed, sent]).catch(() => {});
      refusals();
    }
    const cancelled = client.cancelQueries();
    if (!abandoned) await cancelled;
    // Requests already sent may still succeed after the view is gone: their
    // answers are saved before another owner takes over. One only waiting for its
    // next try (the server is down, or the login has expired) isn't waited for.
    await settled(
      client,
      () =>
        abandoned ||
        !mutationsOf(client).some(({ state }) => state.status === "pending" && !state.isPaused && !sending.waiting()),
    );
    sending.release();
    if (!abandoned && validSession()) await persistQueryClientSave(kept);
    writable = false;
    client.unmount();
    unsubscribe();
    client.clear();
    close.delete(release);
    if (!main && !disposed) void primary?.invalidateQueries();
  }

  /** Takes a journal nobody holds, and resolves to whether it did (once it is restored, for the main one). */
  function claim(slot: string, main: boolean): Promise<boolean> {
    if (disposed || held.has(slot)) return Promise.resolve(false);
    held.add(slot);
    return new Promise((claimed) => {
      void navigator.locks
        .request(offlineKey(user, app, slot), { ifAvailable: true }, async (lock) => {
          if (!lock || disposed || !validSession()) claimed(false);
          else await hold(slot, main, claimed);
        })
        .catch(() => {
          claimed(false);
          warn({ message: "Offline storage could not start. Reload to try again." });
        })
        .finally(() => {
          held.delete(slot);
          if (disposed && held.size === 0) {
            window.removeEventListener("pagehide", hide);
            finished();
          }
        });
    });
  }
  async function scan() {
    if (disposed || (opened && !primary) || !validSession()) return;
    for (const slot of slots()) if (!held.has(slot) && pending(slot)) await claim(slot, false);
  }
  async function open() {
    if (opened) {
      await Promise.race([handover, new Promise((resolve) => setTimeout(resolve, handoverMs))]);
      // One with changes in it first: they are to show on this page.
      const all = slots();
      const candidates = [...all.filter(pending), ...all.filter((slot) => !pending(slot)), crypto.randomUUID()];
      for (const slot of candidates) if (await claim(slot, true)) break;
    }
    await scan();
  }
  void open().catch(() =>
    warn({
      message: "Offline storage is unavailable. Editing is paused to protect your changes.",
      pauseEditing: true,
      offerRecovery: true,
    }),
  );
  const changed = () => {
    void scan();
  };
  window.addEventListener("storage", changed);
  window.addEventListener("online", changed);
  const timer = setInterval(changed, 5000);
  const show = (event: PageTransitionEvent) => {
    if (event.persisted && opened) window.location.reload();
  };
  const hide = () => {
    abandoned = true;
    primary?.unmount();
    dispose();
  };
  window.addEventListener("pagehide", hide);
  window.addEventListener("pageshow", show);
  function dispose() {
    disposed = true;
    clearInterval(timer);
    window.removeEventListener("storage", changed);
    window.removeEventListener("online", changed);
    if (held.size === 0) window.removeEventListener("pagehide", hide);
    if (!abandoned) window.removeEventListener("pageshow", show);
    for (const release of close) release();
    if (held.size === 0) finished();
    if (!opened) handover = completion;
    return completion;
  }
  return dispose;
}
