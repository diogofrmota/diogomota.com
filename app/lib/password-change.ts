import "server-only";
import { passwordChangedEmail } from "./auth-emails";
import { query } from "./db";
import { sendEmail } from "./email";
import { loginAccountLimit } from "./rate-limit";
import { siteUrl } from "./site";

// What follows a new password, which is set by then: a failure here is only logged.

/** Tells the account's address that its password was changed, and what to do if it wasn't them. */
export async function tellPasswordChanged(email: string, name: string): Promise<void> {
  const link = (path: string) => new URL(path, process.env.AUTH_URL ?? siteUrl).href;
  try {
    await sendEmail({ to: email, ...passwordChangedEmail(name, link("/forgot-password"), link("/report-bug")) });
  } catch (error) {
    console.error("Couldn't tell an account that its password was changed", error);
  }
}

/**
 * After a reset (auth.ts): its link was opened, so the email is theirs, and is
 * confirmed; the wrong passwords from before no longer keep them out.
 */
export async function afterPasswordReset(user: { id: string; email: string; name: string }): Promise<void> {
  loginAccountLimit.forget(user.id);
  try {
    await query("UPDATE users SET email_verified = true WHERE id = $1 AND email = $2", [user.id, user.email]);
  } catch (error) {
    console.error("Couldn't confirm an email after a password reset", error);
  }
  await tellPasswordChanged(user.email, user.name);
}
