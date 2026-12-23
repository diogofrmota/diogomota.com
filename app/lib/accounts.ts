import "server-only";
import { auth } from "@/auth";
import { query } from "./db";
import { verifyPassword } from "./password";
import { findUserById } from "./users";

/**
 * Whether `password` is the user's: checked against their credential account
 * (016_better_auth.sql), as long as a wrong one takes as when there is none.
 */
export async function checkPassword(userId: string, password: string): Promise<boolean> {
  const { rows } = await query<{ password: string | null }>(
    "SELECT password FROM accounts WHERE user_id = $1 AND provider_id = 'credential'",
    [userId],
  );
  return verifyPassword(password, rows[0]?.password ?? null);
}

/**
 * What a login's wrong passwords are counted under (loginAccountLimit): the account's
 * id, whether its username or its email was typed, or the name nobody has.
 */
export async function loginKey(name: string): Promise<string> {
  const { rows } = await query<{ id: string }>("SELECT id FROM users WHERE username = $1 OR email = $1", [name]);
  return rows[0]?.id ?? name.toLowerCase().slice(0, 254);
}

/** Which of a sign-up's username and email an account has already (both compared in any case). */
export async function takenBy(username: string, email: string): Promise<{ username: boolean; email: boolean }> {
  const { rows } = await query<{ username: boolean; email: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM users WHERE username = $1) AS username,
       EXISTS (SELECT 1 FROM users WHERE email = $2) AS email`,
    [username, email],
  );
  return rows[0];
}

/** Logs the user's other devices out, keeping the session `token` is of. */
export async function endOtherSessions(userId: string, token: string): Promise<void> {
  await query("DELETE FROM sessions WHERE user_id = $1 AND token <> $2", [userId, token]);
}

/**
 * The username of the account an emailed reset link is for, or null when the
 * link is unknown, used or expired. Better Auth keeps only the token's hash
 * (verifications), so it looks it up.
 */
export async function resetTokenUsername(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(token)) return null;
  const context = await auth.$context;
  const verification = await context.internalAdapter.findVerificationValue(`reset-password:${token}`);
  if (!verification || verification.expiresAt < new Date()) return null;
  return (await findUserById(verification.value))?.username ?? null;
}
