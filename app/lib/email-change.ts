import "server-only";
import { emailChangedEmail } from "./auth-emails";
import { query } from "./db";
import { sendEmail } from "./email";
import { siteUrl } from "./site";

// What auth.ts adds to Better Auth's change of email: the link sent to the new
// address is a signed token, kept nowhere, so nothing could take it back.

/** What the link that changes an email says: whose, from which address, and when it was asked for (in seconds). */
export type EmailChange = { userId: string; from: string; to: string; askedAt: number };

/**
 * Reads the token of an emailed link; null when it isn't one that changes an
 * email (the one from sign-up only confirms it). Its signature isn't checked
 * here, which is Better Auth's to do before it changes anything.
 */
export function emailChangeOf(token: unknown): EmailChange | null {
  if (typeof token !== "string") return null;
  try {
    const { userId, email, updateTo, iat } = JSON.parse(
      Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
    );
    if (![userId, email, updateTo].every((value) => typeof value === "string") || typeof iat !== "number") return null;
    return { userId, from: email, to: updateTo, askedAt: iat };
  } catch {
    return null;
  }
}

/**
 * Whether the account's password was changed or reset after its new email was
 * asked for. accounts.updated_at is when: Better Auth sets it with the
 * password, and changes nothing else in the row. In whole seconds, as the token is.
 */
export async function passwordChangedSince({ userId, askedAt }: EmailChange): Promise<boolean> {
  const { rowCount } = await query(
    `SELECT 1 FROM accounts WHERE user_id::text = $1 AND provider_id = 'credential'
       AND floor(extract(epoch FROM updated_at)) > $2`,
    [userId, askedAt],
  );
  return !!rowCount;
}

/**
 * Once the email has changed: password reset links sent to the old address stop
 * working, and with `tell` it is told. The email has changed either way: a
 * failure here is only logged.
 */
export async function afterEmailChange({ userId, from }: EmailChange, name: string, tell: boolean): Promise<void> {
  try {
    // Reset tokens are the only verifications whose value is a user's id (auth.ts, sendResetPassword).
    await query("DELETE FROM verifications WHERE value = $1", [userId]);
    if (tell)
      await sendEmail({
        to: from,
        ...emailChangedEmail(name, new URL("/report-bug", process.env.AUTH_URL ?? siteUrl).href),
      });
  } catch (error) {
    console.error("Finishing a change of email failed", error);
  }
}
