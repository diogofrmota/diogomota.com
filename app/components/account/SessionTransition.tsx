"use client";
import { useEffect, useState } from "react";
import { AppFrame } from "@/components/common/AppShell";
import { Spinner } from "@/components/common/Spinner";
import ui from "@/components/common/ui.module.css";
import message from "@/components/site/MessagePage.module.css";
import { clearOfflineData } from "@/lib/clear-offline-data";
import { defaultTheme } from "@/lib/themes";

/** How long clearing may take before the page offers a way on (a browser's storage can hang). */
const patience = 15_000;

/**
 * Between logging in or out and the page after it: clears what the device kept
 * of the login before (clearOfflineData), then goes on. When that fails, it says
 * so, with Try again and a way on.
 */
export function SessionTransition({ destination, forget }: { destination: string; forget: string | null }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let showing = true;
    const fail = () => showing && setFailed(true);
    const timer = setTimeout(fail, patience);
    void clearOfflineData(forget)
      .then(() => showing && window.location.replace(destination))
      .catch(fail)
      .finally(() => clearTimeout(timer));
    return () => {
      showing = false;
      clearTimeout(timer);
    };
  }, [destination, forget, attempt]);
  return (
    <AppFrame theme={defaultTheme} username={null} bare>
      <div className={message.column}>
        <h1 className={ui.heading}>{failed ? "Couldn’t clear this device" : "One moment"}</h1>
        {failed ? (
          <>
            <p role="alert" className={ui.muted}>
              What the apps kept on this device to open offline couldn&rsquo;t be cleared. If others use this device,
              try again before going on.
            </p>
            <p className={message.actions}>
              <button
                type="button"
                className={`${ui.button} ${ui.primary}`}
                onClick={() => {
                  setFailed(false);
                  setAttempt((count) => count + 1);
                }}
              >
                Try again
              </button>
              {/* A page load, as when it works: nothing of the login before stays in memory. */}
              <a href={destination} className={ui.button}>
                Go on anyway
              </a>
            </p>
          </>
        ) : (
          <Spinner label="Getting this device ready…" />
        )}
        <noscript>
          <p className={message.actions}>
            <a href={destination}>Go on</a>
          </p>
        </noscript>
      </div>
    </AppFrame>
  );
}
