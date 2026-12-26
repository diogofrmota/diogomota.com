"use client";

import { QueryClientContext, useMutationState } from "@tanstack/react-query";
import { useContext, useEffect, useState } from "react";
import { slowMs } from "./changes";
import styles from "./OfflineNotice.module.css";
import { useOnline } from "./States";
import { whenStill } from "./still";

/** Whether `on` has been true for `ms`. */
function useLasting(on: boolean, ms: number) {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setLasting(true), ms);
    return () => {
      clearTimeout(timer);
      setLasting(false);
    };
  }, [on, ms]);
  return on && lasting;
}

/** "3 changes waiting to be sent." and that nothing is lost, the same wherever it shows. */
export function WaitingMessage({ count, where = "" }: { count: number; where?: string }) {
  const online = useOnline();
  const one = count === 1;
  return (
    <p role="status" className={styles.waiting}>
      {online ? "" : "You’re offline. "}
      {count} {one ? "change" : "changes"}
      {where} waiting to be sent. {one ? "It’s" : "They’re"} kept on this device until then.
    </p>
  );
}

/** How many of the app's changes couldn't be sent yet: 0 while they go out as they should. */
export function useWaiting(): number {
  const tries = useMutationState({
    filters: { status: "pending" },
    select: (mutation) => mutation.state.failureCount,
  });
  const online = useOnline();
  const slow = useLasting(tries.length > 0, slowMs);
  // The ones behind another are paused too, for a moment, with a good connection: that isn't waiting.
  return online && !slow && !tries.some((failed) => failed > 0) ? 0 : tries.length;
}

function Waiting() {
  const count = useWaiting();
  // It moves the page down or up, so it comes and goes while no finger is about to tap something.
  const [shown, setShown] = useState(0);
  useEffect(() => whenStill(() => setShown(count)), [count]);
  return shown ? <WaitingMessage count={shown} /> : null;
}

/**
 * How many of the app's changes couldn't be sent yet, at the top of its page
 * (AppFrame, so every app has it): offline, with the server down or busy, or on a
 * connection too weak to answer. Nothing while they go out as they should.
 */
export function WaitingChanges() {
  return useContext(QueryClientContext) ? <Waiting /> : null;
}
