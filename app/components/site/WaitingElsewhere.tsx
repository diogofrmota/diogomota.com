"use client";

import type { QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { WaitingMessage } from "@/components/common/WaitingChanges";
import noticeStyles from "@/components/common/OfflineNotice.module.css";
import { Alert } from "@/components/common/ui";
import { stopWriters, transitionKey } from "@/lib/clear-offline-data";
import { unsentChanges } from "@/lib/offline-journals";

/** How each app's changes are sent, by the name of its journals (QueryProvider's `app`): loaded only when one has some. */
const setups: Record<string, (userId: string) => Promise<(client: QueryClient) => void>> = {
  recipes: async (userId) => {
    const { sendRecipes } = await import("@/components/recipes/recipes-data");
    return (client) => sendRecipes(client, userId);
  },
  // Planner's: Calendar's and Tasks'. No group is shown here, so none of its data is touched.
  shared: async () => (await import("@/components/planner/planner-data")).setupPlanner,
  shows: async () => (await import("@/components/shows/library")).setupShows,
  books: async () => (await import("@/components/books/books-data")).setupBooks,
  fitness: async () => (await import("@/components/fitness/fitness-data")).setupFitness,
};

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * Home sends what the apps couldn't before they were closed (the connection lost,
 * the phone put away), so it isn't left until that app is next opened, and says
 * what is still waiting.
 */
export function WaitingElsewhere({ userId }: { userId: string }) {
  const [waiting, setWaiting] = useState<{ count: number; apps: string[] }>({ count: 0, apps: [] });
  const [refused, setRefused] = useState("");
  useEffect(() => {
    let stopped = false;
    const closing: (() => void)[] = [];
    let session: string | null;
    let left: ReturnType<typeof unsentChanges>;
    try {
      session = localStorage.getItem(transitionKey);
      left = unsentChanges(localStorage, userId);
    } catch {
      return; // No storage in this browser: nothing is waiting in it.
    }
    if (!left.count) return;
    const stop = () => {
      stopped = true;
      for (const close of closing) close();
    };
    // Another login on this device: its journals aren't this user's to send.
    const validSession = () => !stopped && localStorage.getItem(transitionKey) === session;
    stopWriters.add(stop);
    const sending = new Set<string>();
    const send = () => {
      if (!navigator.locks || !navigator.onLine) return;
      for (const app of left.journals) {
        if (sending.has(app) || !setups[app]) continue;
        sending.add(app);
        void setups[app](userId)
          .then(async (setup) => {
            const { openOfflineClient } = await import("@/lib/offline-client");
            if (!validSession()) return;
            const warn = ({ message }: { message: string }) => setRefused(message);
            closing.push(openOfflineClient({ user: userId, app, version: "", setup, warn, validSession }));
          })
          // The app's code didn't load: again with the connection back, or the app sends them once it's opened.
          .catch(() => sending.delete(app));
      }
    };
    send();
    window.addEventListener("online", send);
    // With a connection they are gone in a moment: nothing is said unless they stay.
    const count = () => setWaiting(unsentChanges(localStorage, userId));
    const timer = setInterval(count, 2000);
    if (!navigator.onLine) queueMicrotask(count);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", send);
      stopWriters.delete(stop);
      stop();
    };
  }, [userId]);
  return (
    <>
      {refused && (
        <div className={noticeStyles.notice}>
          <Alert onDismiss={() => setRefused("")}>{refused}</Alert>
        </div>
      )}
      {waiting.count > 0 && <WaitingMessage count={waiting.count} where={` in ${list.format(waiting.apps)}`} />}
    </>
  );
}
