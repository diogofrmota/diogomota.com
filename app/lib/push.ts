import "server-only";
import webpush from "web-push";
import { query } from "./db";
import type { PushMessage } from "./notification-types";
import { siteUrl } from "./site";
import { testHooksEnabled } from "./test-hooks";

// Notifications on the devices that asked for them (Web Push,
// 039_groups_and_notifications.sql): the browser gives an address at its maker's
// push service (Google, Apple, Mozilla, Microsoft), and what is sent there is
// encrypted for that browser alone.

type PushDevice = { endpoint: string; keys: { p256dh: string; auth: string } };

/** The browsers' push services: the only places the server sends to, whatever address it is given. */
const services = [
  /^fcm\.googleapis\.com$/,
  /^(.+\.)?push\.services\.mozilla\.com$/,
  /^(.+\.)?push\.apple\.com$/,
  /^(.+\.)?notify\.windows\.com$/,
];
export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username } = new URL(endpoint);
  return protocol === "https:" && !port && !username && services.some((service) => service.test(hostname));
}

/** The site's key pair, made the first time it is asked for: every device that asked did with its public one. */
async function keys(): Promise<{ publicKey: string; privateKey: string }> {
  const read = () =>
    query<{ publicKey: string; privateKey: string }>(
      `SELECT public_key AS "publicKey", private_key AS "privateKey" FROM push_keys`,
    );
  const { rows } = await read();
  if (rows[0]) return rows[0];
  const made = webpush.generateVAPIDKeys();
  await query("INSERT INTO push_keys (public_key, private_key) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
    made.publicKey,
    made.privateKey,
  ]);
  // Two at once: the first one's.
  return (await read()).rows[0];
}
export const pushPublicKey = async () => (await keys()).publicKey;

/** The most devices of one user that are sent to: each message goes to all of them at once. */
const maxDevices = 20;

/** Sends to a device from now on, while its login lasts, and no longer to the oldest of too many. Returns whether it is new. */
export async function addDevice(userId: string, sessionId: string, { endpoint, keys }: PushDevice): Promise<boolean> {
  // What the others did before the first device isn't news to it.
  await query(
    `UPDATE space_members SET notified_at = now()
     WHERE user_id = $1 AND NOT EXISTS (SELECT 1 FROM push_subscriptions WHERE user_id = $1)`,
    [userId],
  );
  // Nor are the episodes that were out by then (lib/episode-alerts.ts).
  await query(
    `UPDATE user_shows SET episodes_told = NULL
     WHERE user_id = $1 AND NOT EXISTS (SELECT 1 FROM push_subscriptions WHERE user_id = $1)`,
    [userId],
  );
  const { rowCount: known } = await query("SELECT 1 FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2", [
    endpoint,
    userId,
  ]);
  await query(
    `INSERT INTO push_subscriptions (endpoint, user_id, session_id, p256dh, auth) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = $2, session_id = $3, p256dh = $4, auth = $5`,
    [endpoint, userId, sessionId, keys.p256dh, keys.auth],
  );
  await query(
    `DELETE FROM push_subscriptions WHERE endpoint IN (
       SELECT endpoint FROM push_subscriptions WHERE user_id = $1 AND endpoint <> $2
       ORDER BY created_at DESC OFFSET $3)`,
    [userId, endpoint, maxDevices - 1],
  );
  return !known;
}

export async function removeDevice(userId: string, endpoint: string): Promise<void> {
  await query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2", [endpoint, userId]);
}

/** What would have been sent, for the tests. */
const testPushes: { userId: string; endpoint: string; message: PushMessage }[] = [];

/**
 * Sends a message to each of the user's devices still logged in, or only to one
 * (`endpoint`). A device whose browser took its address back is forgotten; any
 * other failure is only logged. `ttl`: for how many seconds it is worth
 * delivering to a device that is off.
 */
export async function sendPush(
  userId: string,
  message: PushMessage,
  { ttl, endpoint }: { ttl: number; endpoint?: string },
): Promise<void> {
  const { rows } = await query<{ endpoint: string; p256dh: string; auth: string }>(
    `SELECT p.endpoint, p.p256dh, p.auth FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id
     WHERE p.user_id = $1 AND s.expires_at > now() AND ($2::text IS NULL OR p.endpoint = $2)`,
    [userId, endpoint ?? null],
  );
  if (!rows.length) return;
  if (testHooksEnabled()) {
    testPushes.push(...rows.map((row) => ({ userId, endpoint: row.endpoint, message })));
    return;
  }
  const vapidDetails = { subject: siteUrl.href, ...(await keys()) };
  await Promise.all(
    rows.map(async ({ endpoint, p256dh, auth }) => {
      try {
        await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
          vapidDetails,
          TTL: ttl,
          urgency: "high",
          timeout: 10_000,
        });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410)
          await query("DELETE FROM push_subscriptions WHERE endpoint = $1", [endpoint]);
        // Not the address: whoever has it could send to the device.
        else console.error(`A notification couldn't be sent to ${new URL(endpoint).hostname}`, status ?? error);
      }
    }),
  );
}
