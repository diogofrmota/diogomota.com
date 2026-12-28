import { apiRequest } from "./api-request";

// This device's notifications (Web Push), in the browser: whether it can show
// them, and asking for them or no longer (lib/push.ts sends them, public/sw.js
// shows them).

/**
 * "install": an iPhone or iPad only allows them for a site on its Home Screen.
 * "blocked": refused before, which only the browser's settings undo.
 */
export type DeviceState = "unsupported" | "install" | "blocked" | "off" | "on";

const devicesPath = "/api/planner/notifications/devices";
const fallback = "Couldn't reach the server. Try again.";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
// An iPad says it is a Mac, with a touch screen.
const appleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

const worker = async () => (supported() ? await navigator.serviceWorker.getRegistration() : undefined);

export async function deviceState(): Promise<DeviceState> {
  if (!supported()) return appleMobile() ? "install" : "unsupported";
  const registration = await worker();
  if (!registration) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await registration.pushManager.getSubscription()) ? "on" : "off";
}

const register = (subscription: PushSubscription) =>
  apiRequest<null>(devicesPath, { method: "POST", body: subscription.toJSON(), fallback });

function keyBytes(publicKey: string) {
  const text = atob(publicKey.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/** Asks to show notifications here, and tells the server where to send them. Called from a press: browsers want one. */
export async function turnOnDevice(publicKey: string): Promise<DeviceState> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const registration = await navigator.serviceWorker.ready;
  // One from another key (the site's changed) is no use, and in the way.
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  let subscription: PushSubscription;
  try {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    });
  } catch {
    throw new Error("This browser couldn't turn notifications on. Try again, or use another browser.");
  }
  try {
    await register(subscription);
  } catch (error) {
    await subscription.unsubscribe();
    throw error;
  }
  return "on";
}

export async function turnOffDevice(): Promise<DeviceState> {
  const subscription = await (await worker())?.pushManager.getSubscription();
  if (subscription) {
    const { endpoint } = subscription;
    // Here first: whatever the server answers, this device shows no more.
    await subscription.unsubscribe();
    await apiRequest<null>(`${devicesPath}?${new URLSearchParams({ endpoint })}`, { method: "DELETE", fallback }).catch(
      () => {},
    );
  }
  return "off";
}

const renewedKey = "planner-device-renewed";

/** As Planner opens, or Fitness with reminders, once a tab: a device with notifications on tells the server so again, in case it forgot it. */
export async function renewDevice(): Promise<void> {
  try {
    if (sessionStorage.getItem(renewedKey) || (await deviceState()) !== "on") return;
    const subscription = await (await worker())?.pushManager.getSubscription();
    if (!subscription) return;
    await register(subscription);
    sessionStorage.setItem(renewedKey, "1");
  } catch {
    // The next page tries again.
  }
}
