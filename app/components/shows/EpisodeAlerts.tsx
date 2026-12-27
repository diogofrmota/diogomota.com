"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BellIcon } from "@/components/common/icons";
import { SettingRow, SettingRows } from "@/components/common/parts";
import { Button, Notice } from "@/components/common/ui";
import viewStyles from "@/components/trackers/View.module.css";
import { apiRequest } from "@/lib/api-request";
import { deviceState, turnOnDevice } from "@/lib/push-client";

/**
 * At the end of the Library, with a TV show being watched, while this device has no
 * notifications: the way to be told of new episodes (lib/episode-alerts.ts), which
 * says so once on. Nothing on a device that has them, refused them or can't.
 */
export function EpisodeAlerts() {
  const [state, setState] = useState<"off" | "on" | "blocked" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let shown = true;
    deviceState().then(
      (now) => shown && now === "off" && setState(now),
      () => {},
    );
    return () => {
      shown = false;
    };
  }, []);
  // Before the press: the browser is asked in it.
  const { data } = useQuery({
    queryKey: ["push-key"],
    queryFn: ({ signal }) =>
      apiRequest<{ publicKey: string }>("/api/planner/notifications/devices", {
        signal,
        fallback: "Couldn't reach the server. Try again.",
      }),
    enabled: state === "off",
    staleTime: Infinity,
  });
  async function turnOn(publicKey: string) {
    setBusy(true);
    setError("");
    try {
      const now = await turnOnDevice(publicKey);
      if (now === "on" || now === "blocked") setState(now);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!state || !data) return null;
  return (
    <section className={viewStyles.section} aria-label="New episode alerts">
      {state === "on" ? (
        <Notice focus>
          You&rsquo;ll be told of new episodes on this device. Change what you&rsquo;re told in{" "}
          <Link href="/planner/notifications">Notifications</Link>.
        </Notice>
      ) : state === "blocked" ? (
        <Notice focus error>
          This browser blocks notifications from this site. Allow them in the browser&rsquo;s settings for the site,
          then load this page again.
        </Notice>
      ) : (
        <SettingRows>
          <SettingRow
            icon={<BellIcon />}
            title="Know when a new episode is out"
            note="Of the shows you watch, at 09:00 on this device."
            control={
              <Button variant="soft" busy={busy} onClick={() => void turnOn(data.publicKey)}>
                Turn on
              </Button>
            }
          />
        </SettingRows>
      )}
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}
