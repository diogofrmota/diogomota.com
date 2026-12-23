"use client";

import { QueryClient, QueryClientProvider, IsRestoringProvider, MutationCache, dehydrate } from "@tanstack/react-query";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { OfflineNotice } from "@/lib/offline-notice";
import { offlinePersister } from "@/lib/offline-storage";
import { defaultTheme, type Theme } from "@/lib/themes";

import { openOfflineClient } from "@/lib/offline-client";
import { clearOfflineQueryCache } from "@/lib/offline-query-cache";
import { AppFrame } from "./AppShell";
import { InFrame, NoticeContext, OfflineNotice as NoticeMessage } from "./OfflineNotice";

const transitionKey = "diogomota-session-transition";
const stopWriters = new Set<() => void>();
let clientSequence = 0;

function recoveryCopy(userId: string, client?: QueryClient) {
  const prefix = `diogomota-cache:${userId}`;
  const entries = Object.fromEntries(
    Object.keys(localStorage)
      .filter((key) => key === prefix || key.startsWith(`${prefix}:`))
      .map((key) => [key, localStorage.getItem(key)]),
  );
  const contents = {
    format: "diogomota-recovery-v1",
    userId,
    savedAt: new Date().toISOString(),
    entries,
    live: client
      ? dehydrate(client, {
          shouldDehydrateQuery: () => false,
          shouldDehydrateMutation: (mutation) =>
            mutation.state.status === "pending" || mutation.state.status === "error",
        })
      : undefined,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(contents, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "diogomota-pending-changes.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Await successful local session transitions before navigating away. */
export async function clearOfflineData(preservePending = false) {
  for (const stop of stopWriters) stop();
  localStorage.setItem(transitionKey, crypto.randomUUID());
  for (const key of Object.keys(localStorage))
    if (!preservePending && key.startsWith("diogomota-cache:")) localStorage.removeItem(key);
  await clearOfflineQueryCache();
  if ("serviceWorker" in navigator) {
    // The worker acknowledges once its pending cache writes are done and its caches are gone (public/sw.js).
    const worker = (await navigator.serviceWorker.getRegistration())?.active;
    if (worker)
      await new Promise<void>((resolve, reject) => {
        const channel = new MessageChannel();
        const timeout = setTimeout(() => {
          channel.port1.close();
          reject(new Error("Worker cleanup timed out"));
        }, 10000);
        channel.port1.onmessage = () => {
          clearTimeout(timeout);
          channel.port1.close();
          resolve();
        };
        worker.postMessage({ type: "CLEAR_ACCOUNT" }, [channel.port2]);
      });
  }
  if (typeof caches !== "undefined")
    await Promise.all(
      (await caches.keys()).filter((key) => key.startsWith("diogomota-")).map((key) => caches.delete(key)),
    );
}

export function QueryProvider({
  userId,
  app,
  version,
  setup,
  theme,
  children,
}: {
  userId: string;
  app: string;
  version: string;
  setup?: (client: QueryClient) => void;
  /** The user's, for the page that takes the app's place when its changes can't be kept (not needed inside AppFrame). */
  theme?: Theme;
  children: React.ReactNode;
}) {
  const handoff = useRef<Promise<void>>(Promise.resolve());
  // Preserve the server-rendered shell/theme before scripts or storage leases
  // are ready. Until ownership, it cannot fetch, persist or accept mutations.
  const [{ client: preview, setEditable }] = useState(() => {
    let editable = false;
    const client = new QueryClient({
      mutationCache: new MutationCache({
        onMutate: () => {
          if (!editable) throw new Error("Offline storage is opening. Try your change again in a moment.");
        },
      }),
    });
    setup?.(client);
    return {
      client,
      setEditable: (value: boolean) => {
        editable = value;
      },
    };
  });
  const [owner, setOwner] = useState<{
    id: number;
    client: QueryClient;
    persister?: ReturnType<typeof offlinePersister>;
  }>();
  const [notice, setNotice] = useState<OfflineNotice>();
  const [stopped, setStopped] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setEditable(false);
    let active = true;
    let visible = true;
    let dispose: (() => void | Promise<void>) | undefined;
    queueMicrotask(() => {
      if (visible) setReady(false);
    });
    let generation: string | null = null;
    let canPersist = !!navigator.locks;
    try {
      generation = localStorage.getItem(transitionKey);
    } catch {
      canPersist = false;
    }
    const stop = () => {
      active = false;
      setStopped(true);
      dispose?.();
    };
    stopWriters.add(stop);
    const transition = (event: StorageEvent) => {
      if (event.key === transitionKey) {
        stop();
        window.location.replace("/login");
      }
    };
    window.addEventListener("storage", transition);
    void handoff.current.then(() => {
      if (!visible || !active) return;
      if (!canPersist) {
        // Preserve connected use in older browsers and LAN development, where
        // Web Locks may be unavailable. Never hydrate or overwrite their queues.
        const client = new QueryClient({
          mutationCache: new MutationCache({
            onMutate: () => {
              if (!navigator.onLine)
                throw new Error("Reconnect before changing data: offline saving is unavailable in this browser.");
            },
          }),
          defaultOptions: { mutations: { networkMode: "always", retry: 0 } },
        });
        setup?.(client);
        dispose = () => client.clear();
        queueMicrotask(() => {
          if (!visible || !active) return;
          setEditable(true);
          setReady(true);
          setOwner({ id: ++clientSequence, client });
          setNotice({
            message:
              "Offline saving is unavailable in this browser. Changes require a connection; existing pending changes have been retained.",
          });
        });
      } else {
        dispose = openOfflineClient(
          userId,
          app,
          version,
          setup,
          (value) => {
            setEditable(true);
            setReady(true);
            setOwner({ ...value, id: value.client === preview ? 0 : ++clientSequence });
          },
          setNotice,
          () => active && localStorage.getItem(transitionKey) === generation,
          () => preview,
        );
      }
    });
    return () => {
      visible = false;
      setEditable(false);
      if (dispose) handoff.current = Promise.resolve(dispose());
      stopWriters.delete(stop);
      window.removeEventListener("storage", transition);
    };
  }, [userId, app, version, setup, preview, setEditable]);

  const inFrame = useContext(InFrame);
  const client = owner?.client;
  const shown = useMemo(
    () => notice && { notice, download: () => recoveryCopy(userId, client) },
    [notice, userId, client],
  );

  // In the app's place, with ‹ Home to leave it.
  const alone = (content: React.ReactNode) =>
    inFrame ? (
      content
    ) : (
      <AppFrame theme={theme ?? defaultTheme} username={null}>
        {content}
      </AppFrame>
    );
  if (stopped) return alone(<p role="status">Session ended. Clearing this device&apos;s data…</p>);
  if (shown?.notice.pauseEditing)
    return <NoticeContext value={shown}>{alone(inFrame && <NoticeMessage />)}</NoticeContext>;
  return (
    <NoticeContext value={shown ?? null}>
      {inFrame && <NoticeMessage />}
      <QueryClientProvider key={owner?.id ?? 0} client={owner?.client ?? preview}>
        <IsRestoringProvider value={!ready}>
          <fieldset disabled={!ready} style={{ display: "contents" }}>
            {children}
          </fieldset>
        </IsRestoringProvider>
      </QueryClientProvider>
    </NoticeContext>
  );
}
