import "server-only";
import { deleteOldActivity } from "./activity";
import { query } from "./db";
import { testHooksEnabled } from "./test-hooks";

const hour = 60 * 60_000;

/**
 * Deletes the logins that have ended, with the IP address and browser each has,
 * and the emailed links that no longer work. Better Auth deletes one only when
 * its device comes back. Returns how many logins went.
 */
export async function deleteExpiredLogins(): Promise<number> {
  await query("DELETE FROM verifications WHERE expires_at < now()");
  return (await query("DELETE FROM sessions WHERE expires_at < now()")).rowCount ?? 0;
}

const globalForLogins = globalThis as typeof globalThis & { expiredLogins?: ReturnType<typeof setInterval> };

/** Does so every hour, and deletes the activity that is too old (lib/activity.ts), from a minute after the server starts (instrumentation.ts). Not while the e2e tests run. */
export function startDeletingExpiredLogins() {
  if (globalForLogins.expiredLogins || testHooksEnabled()) return;
  const look = () => {
    deleteExpiredLogins().catch((error) => console.error("Deleting the expired logins failed", error));
    deleteOldActivity().catch((error) => console.error("Deleting the old activity failed", error));
  };
  globalForLogins.expiredLogins = setInterval(look, hour);
  globalForLogins.expiredLogins.unref();
  setTimeout(look, 60_000).unref();
}
