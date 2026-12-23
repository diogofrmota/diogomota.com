import { AsyncLocalStorage } from "node:async_hooks";
import { emailHtml, escapeHtml, type Email } from "./email";

// The account emails (auth.ts): plain on purpose, a short text version plus
// minimal HTML with the same words.

function accountEmail({
  name,
  intro,
  action,
  link,
  outro,
  subject,
}: {
  name: string;
  intro: string;
  action: string;
  link: string;
  outro: string;
  subject: string;
}): Omit<Email, "to"> {
  const text = [`Hi ${name},`, "", `${intro} ${action}:`, "", link, "", outro].join("\n");
  const href = escapeHtml(link);
  const html = emailHtml([
    `<p>Hi ${escapeHtml(name)},</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<p><a href="${href}" style="color:#111111;">${escapeHtml(action)}</a></p>`,
    `<p style="color:#555555;font-size:14px;">Or open this link: ${href}</p>`,
    `<p>${escapeHtml(outro)}</p>`,
  ]);
  return { subject, text, html };
}

export function resetPasswordEmail(name: string, link: string): Omit<Email, "to"> {
  return accountEmail({
    name,
    subject: "Reset your diogomota.com password",
    intro: "Someone asked to reset the password of your diogomota.com account.",
    action: "Choose a new password",
    link,
    outro:
      "The link works once, for 1 hour. If you didn't ask for this, ignore this email: your password stays the same.",
  });
}

export function emailVerificationEmail(name: string, link: string): Omit<Email, "to"> {
  return accountEmail({
    name,
    subject: "Confirm your email for diogomota.com",
    intro: "Confirm that this is your email: you log in with it, and password resets go to it.",
    action: "Confirm my email",
    link,
    outro:
      "The link works for 24 hours. If you didn't sign up or change your email on diogomota.com, ignore this email.",
  });
}

/**
 * To the address an account had, once it has a new one. It says what happened;
 * `reportUrl` (/report-bug, which needs no login) is where to say it wasn't them,
 * as whoever did it may have the account.
 */
export function emailChangedEmail(name: string, reportUrl: string): Omit<Email, "to"> {
  return noticeEmail("Your diogomota.com email was changed", [
    `Hi ${name},`,
    "The email of your diogomota.com account was changed. This address no longer logs in, and password resets don't go to it any more.",
    `If you changed it, there is nothing to do. If you didn't, tell me right away. You don't need to log in: ${reportUrl}`,
  ]);
}

/** Once a password was changed or reset: what to do if it wasn't them (`resetUrl` is /forgot-password). */
export function passwordChangedEmail(name: string, resetUrl: string, reportUrl: string): Omit<Email, "to"> {
  return noticeEmail("Your diogomota.com password was changed", [
    `Hi ${name},`,
    "The password of your diogomota.com account was just changed, and other devices were logged out.",
    `If you changed it, there is nothing to do. If you didn't, choose a new one right away: ${resetUrl}`,
    `Then tell me what happened. You don't need to log in: ${reportUrl}`,
  ]);
}

function noticeEmail(subject: string, lines: string[]): Omit<Email, "to"> {
  return {
    subject,
    text: lines.join("\n\n"),
    html: emailHtml(lines.map((line) => `<p>${escapeHtml(line)}</p>`)),
  };
}

const failures = new AsyncLocalStorage<{ failed: boolean }>();

/** Sends an email, and has noticingFailure, around it, know when it couldn't be. */
export async function reportingFailure(send: () => Promise<void>): Promise<void> {
  try {
    await send();
  } catch (error) {
    const outcome = failures.getStore();
    if (outcome) outcome.failed = true;
    throw error;
  }
}

/** Runs `work`, whose emails Better Auth sends, and says whether they went. */
export async function noticingFailure(work: () => Promise<unknown>): Promise<{ sent: boolean }> {
  const outcome = { failed: false };
  await failures.run(outcome, work);
  return { sent: !outcome.failed };
}
