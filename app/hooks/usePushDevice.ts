"use client";
import { useEffect, useState } from "react";
import { deviceState, turnOffDevice, turnOnDevice, type DeviceState } from "@/lib/push-client";

/** Why this device can't show notifications, and what to do about it. */
export const deviceNotes = {
  blocked:
    "This browser blocks notifications from this site. Allow them in the browser’s settings for the site, then load this page again.",
  install:
    "On an iPhone or iPad, notifications work once the site is on your Home Screen: in Safari, press Share, then Add to Home Screen, and turn them on from there.",
  unsupported: "This browser can’t show notifications.",
} as const satisfies Partial<Record<DeviceState, string>>;

/**
 * This device's notifications (lib/push-client.ts), for the pages that ask for
 * them: `state` is null while the browser is being asked. `publicKey` is the site's
 * (GET /api/planner/notifications/devices), there before the press: the browser is
 * asked in it.
 */
export function usePushDevice(publicKey: string | undefined) {
  const [state, setState] = useState<DeviceState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Asked here: what came of it stays in the place of the button. */
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    let shown = true;
    deviceState().then(
      (now) => shown && setState(now),
      () => shown && setState("unsupported"),
    );
    return () => {
      shown = false;
    };
  }, []);
  async function change(action: () => Promise<DeviceState>) {
    setBusy(true);
    setError("");
    try {
      setState(await action());
    } catch (error) {
      setError((error as Error).message);
      setState(await deviceState().catch(() => "off" as const));
    } finally {
      setBusy(false);
    }
  }
  return {
    state,
    busy,
    error,
    asked,
    turnOn: () => {
      setAsked(true);
      if (publicKey) void change(() => turnOnDevice(publicKey));
    },
    turnOff: () => {
      setAsked(false);
      void change(turnOffDevice);
    },
  };
}
export type PushDevice = ReturnType<typeof usePushDevice>;
