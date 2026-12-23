import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";

const cookieName = "diogomota-device-transition";

/**
 * Only successful authentication actions may authorize local cleanup: of what the
 * device shows offline, and with `forget` of that user's changes not sent yet too
 * (their id: anyone else's always stay).
 */
export async function grantSessionTransition(destination: string, forget: string | null = null) {
  const key = randomBytes(24).toString("hex");
  (await cookies()).set(cookieName, forget ? `clear:${key}:${forget}` : `views:${key}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.AUTH_URL?.startsWith("https://") ?? false,
    path: "/session-transition",
    maxAge: 86400,
  });
  return `/session-transition?${new URLSearchParams({ next: destination, key })}`;
}

export async function sessionTransition(key: unknown): Promise<{ forget: string | null } | null> {
  if (typeof key !== "string" || !/^[a-f0-9]{48}$/.test(key)) return null;
  const value = (await cookies()).get(cookieName)?.value;
  if (value === `views:${key}`) return { forget: null };
  if (value?.startsWith(`clear:${key}:`)) return { forget: value.slice(`clear:${key}:`.length) };
  return null;
}
