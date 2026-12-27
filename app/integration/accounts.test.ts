import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { Email } from "../lib/email";
import { assertTestIsolation } from "../e2e/isolation";

// What the account's rules do in the database: resets that confirm an email, the
// warnings after a new password, the limit on wrong passwords per account, the
// logins and activity deleted once they're over, and the consent for health data.

const mail = vi.hoisted(() => ({ sent: [] as Email[] }));
const request = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("../lib/email", async (original) => ({
  ...(await original<typeof import("../lib/email")>()),
  sendEmail: async (email: Email) => void mail.sent.push(email),
}));
vi.mock("next/headers", () => ({
  headers: async () => request.headers,
  cookies: async () => ({ set: () => {}, get: () => undefined, delete: () => {} }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => Promise<void>) => void work(),
}));
import { auth } from "../auth";
import { changePassword, changeUsername } from "../app/account/actions";
import * as authRoute from "../app/api/auth/[...all]/route";
import { logIn } from "../app/login/actions";
import { deleteOldActivity } from "../lib/activity";
import { getPool } from "../lib/db";
import { deleteExpiredLogins } from "../lib/expired-logins";
import { createSupplement, updateDay, readFitness, setHealthConsent } from "../lib/fitness";

assertTestIsolation();
afterAll(() => getPool().end());
beforeEach(() => {
  mail.sent.length = 0;
  request.headers = new Headers();
});

const password = "correct horse battery";
const newPassword = "another good password";
const warning = "Your diogomota.com password was changed";
const mailsTo = (address: string, subject: string) =>
  mail.sent.filter((email) => email.to === address && email.subject === subject);
const cookieOf = (headers: Headers) =>
  headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

async function account({ confirmed = true } = {}) {
  const email = `${randomUUID()}@example.test`;
  const username = `test_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const { headers, response } = await auth.api.signUpEmail({
    body: { name: "Ana", email, username, password },
    returnHeaders: true,
  });
  const id = response.user.id;
  if (confirmed) await getPool().query("UPDATE users SET email_verified = true WHERE id = $1", [id]);
  return { id, email, username, cookie: cookieOf(headers) };
}
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};
const sessionsOf = async (id: string) =>
  (await getPool().query("SELECT token FROM sessions WHERE user_id = $1", [id])).rows.length;

it("a reset goes to an email never confirmed, confirms it, and warns it", async () => {
  const who = await account({ confirmed: false });
  await auth.api.requestPasswordReset({ body: { email: who.email } });
  const reset = "Reset your diogomota.com password";
  await vi.waitFor(() => expect(mailsTo(who.email, reset)).toHaveLength(1));
  const confirmed = async () =>
    (await getPool().query("SELECT email_verified FROM users WHERE id = $1", [who.id])).rows[0].email_verified;
  // Asking for one proves nothing; its link does.
  expect(await confirmed()).toBe(false);
  const token = new URL(/https?:\S+/.exec(mailsTo(who.email, reset)[0].text)![0]).searchParams.get("token")!;
  await auth.api.resetPassword({ body: { newPassword, token } });
  await vi.waitFor(async () => expect(await confirmed()).toBe(true));
  await vi.waitFor(() => expect(mailsTo(who.email, warning)).toHaveLength(1));
});

it("changing the password keeps this login, ends the others and warns the email, if it was confirmed", async () => {
  for (const confirmed of [true, false]) {
    const who = await account({ confirmed });
    await auth.api.signInEmail({ body: { email: who.email, password } });
    expect(await sessionsOf(who.id)).toBe(2);
    request.headers = new Headers({ cookie: who.cookie });
    const fields = { currentPassword: password, newPassword, confirmPassword: newPassword };
    expect(await changePassword({}, form(fields))).toEqual({
      success: "Password changed. Your other devices were logged out.",
    });
    expect(await sessionsOf(who.id)).toBe(1);
    expect((await auth.api.getSession({ headers: request.headers }))?.user.id).toBe(who.id);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mailsTo(who.email, warning)).toHaveLength(confirmed ? 1 : 0);
  }
});

it("wrong passwords for one account are limited whatever network they come from, its username and email together", async () => {
  const who = await account();
  const attempt = (login: string, secret: string, from: number) => {
    request.headers = new Headers({ "x-forwarded-for": `203.0.113.${from}` });
    return logIn({}, form({ login, password: secret }));
  };
  for (let i = 0; i < 20; i++)
    expect((await attempt(i % 2 ? who.username.toUpperCase() : who.email, "not the password", i)).error).toBe(
      "Wrong username/email or password.",
    );
  const refused = "Too many login attempts. Wait 15 minutes and try again.";
  expect((await attempt(who.username, password, 100)).error).toBe(refused);

  // A reset lets its owner back in at once.
  await auth.api.requestPasswordReset({ body: { email: who.email } });
  await vi.waitFor(() => expect(mailsTo(who.email, "Reset your diogomota.com password")).toHaveLength(1));
  const link = /https?:\S+/.exec(mailsTo(who.email, "Reset your diogomota.com password")[0].text)![0];
  await auth.api.resetPassword({ body: { newPassword, token: new URL(link).searchParams.get("token")! } });
  await expect(attempt(who.username, newPassword, 101)).rejects.toThrow(/^redirect /);
  // Over 20 passwords hashed at their real, slow cost (lib/password.ts): longer than
  // the usual limit on a busy machine.
}, 60_000);

it("logins that ended are deleted, with their IP address and browser; the others stay", async () => {
  const who = await account();
  await auth.api.signInEmail({ body: { email: who.email, password } });
  await getPool().query(
    `UPDATE sessions SET expires_at = now() - interval '1 minute'
     WHERE token = (SELECT token FROM sessions WHERE user_id = $1 LIMIT 1)`,
    [who.id],
  );
  expect(await deleteExpiredLogins()).toBeGreaterThanOrEqual(1);
  expect(await sessionsOf(who.id)).toBe(1);
});

it("activity goes after 60 days", async () => {
  const { id } = await account();
  await getPool().query(
    `INSERT INTO activity (user_id, kind, data, created_at) VALUES
       ($1, 'event-added', '{"title":"old"}', now() - interval '61 days'),
       ($1, 'event-added', '{"title":"new"}', now() - interval '59 days')`,
    [id],
  );
  await deleteOldActivity();
  const { rows } = await getPool().query("SELECT data->>'title' AS title FROM activity WHERE user_id = $1", [id]);
  expect(rows).toEqual([{ title: "new" }]);
});

it("body weight and supplements are only kept once allowed; taking it back deletes them and nothing else", async () => {
  const { id } = await account();
  const refused = { status: 403 };
  await expect(createSupplement(id, { name: "Creatine" })).rejects.toMatchObject(refused);
  await expect(updateDay(id, "2026-12-01", { weightKg: 70 })).rejects.toMatchObject(refused);
  await updateDay(id, "2026-12-01", { steps: 5000 });
  expect((await readFitness(id)).healthConsent).toBe(false);

  await setHealthConsent(id, true);
  const supplement = await createSupplement(id, { name: "Creatine" });
  await updateDay(id, "2026-12-01", { weightKg: 70, taken: [supplement.id] });
  await updateDay(id, "2026-12-02", { weightKg: 71 });
  expect(await readFitness(id)).toMatchObject({ healthConsent: true, supplements: [{ name: "Creatine" }] });

  await setHealthConsent(id, false);
  const left = await readFitness(id);
  expect(left).toMatchObject({ healthConsent: false, supplements: [] });
  expect(left.days).toEqual([expect.objectContaining({ date: "2026-12-01", steps: 5000, weightKg: null, taken: [] })]);
});

it("changing a username can't be used to find out which there are", async () => {
  const [who, other] = [await account(), await account()];
  request.headers = new Headers({ cookie: who.cookie });
  const change = () => changeUsername({}, form({ username: other.username }));
  for (let i = 0; i < 60; i++) expect((await change()).fieldErrors?.username).toBe("That username is taken.");
  expect(await change()).toMatchObject({ error: "Too many tries. Wait a minute and try again." });
});

it("over HTTP, Better Auth only answers the links in emails, and reading or ending the session", async () => {
  const site = new URL(process.env.AUTH_URL ?? "http://localhost:3100").origin;
  const who = await account();
  const call = (method: "GET" | "POST", path: string, body: object = {}) =>
    authRoute[method](
      new Request(`${site}/api/auth${path}`, {
        method,
        headers: { cookie: who.cookie, origin: site, "content-type": "application/json" },
        ...(method === "POST" && { body: JSON.stringify(body) }),
      }),
    );
  const login = { username: who.username, email: who.email, password };
  for (const path of [
    "/sign-in/username",
    "/sign-in/email",
    "/sign-up/email",
    "/update-user",
    "/update-session",
    "/change-password",
    "//sign-in/email",
    "/sign-in%2Femail",
    "/sign-in/email/",
    "/x/../sign-in/email",
  ])
    expect((await call("POST", path, login)).status, path).toBe(404);
  for (const path of ["/list-sessions", "/list-accounts", "/callback/google", "/ok", "/delete-user/callback"])
    expect((await call("GET", path)).status, path).toBe(404);

  expect((await (await call("GET", "/get-session")).json()).user.id).toBe(who.id);
  // Its link in an email: on to the page that says it isn't good any more.
  const reset = await call("GET", `/reset-password/not-a-token?callbackURL=${encodeURIComponent("/reset-password")}`);
  expect(reset.status).toBe(302);
  expect(reset.headers.get("location")).toContain("/reset-password?error=");
  expect((await call("POST", "/sign-out")).status).toBe(200);
  expect(await sessionsOf(who.id)).toBe(0);
});
