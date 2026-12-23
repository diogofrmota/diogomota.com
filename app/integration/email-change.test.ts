import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { Email } from "../lib/email";
import { assertTestIsolation } from "../e2e/isolation";

// The links that change and confirm an email, and reset a password, against
// what happened to the account since they were sent (auth.ts, lib/email-change.ts).

const mail = vi.hoisted(() => ({ sent: [] as Email[], failsTo: null as string | null }));
vi.mock("../lib/email", async (original) => ({
  ...(await original<typeof import("../lib/email")>()),
  sendEmail: async (email: Email) => {
    if (email.to === mail.failsTo) throw new Error("Simulated mail failure");
    mail.sent.push(email);
  },
}));
import { auth } from "../auth";
import { noticingFailure } from "../lib/auth-emails";
import { getPool } from "../lib/db";

assertTestIsolation();
afterAll(() => getPool().end());
beforeEach(() => {
  mail.sent.length = 0;
  mail.failsTo = null;
});

const password = "correct horse battery";
const newAddress = () => `${randomUUID()}@example.test`;
const mailsTo = (address: string) => mail.sent.filter((email) => email.to === address);
const changedMail = "Your diogomota.com email was changed";

async function account({ confirmed = true } = {}) {
  const email = newAddress();
  const username = `test_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const { headers, response } = await auth.api.signUpEmail({
    body: { name: "Ana", email, username, password },
    returnHeaders: true,
  });
  const id = response.user.id;
  if (confirmed) await getPool().query("UPDATE users SET email_verified = true WHERE id = $1", [id]);
  const cookie = headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  return { id, email, headers: new Headers({ cookie }) };
}
type Account = Awaited<ReturnType<typeof account>>;

const linkTo = (address: string) => /https?:\S+/.exec(mailsTo(address).at(-1)!.text)![0];
const requestChange = (who: Account, newEmail: string) =>
  auth.api.changeEmail({ body: { newEmail, callbackURL: "/account?email=changed" }, headers: who.headers });
/** Opens an emailed link in a browser without a session; where it goes. */
async function open(link: string) {
  const response = await auth.handler(new Request(link));
  return response.headers.get("location");
}
async function current(id: string) {
  const { rows } = await getPool().query("SELECT email, email_verified FROM users WHERE id = $1", [id]);
  return rows[0] as { email: string; email_verified: boolean };
}
/** A later moment: the link's token and the password's date are in whole seconds. */
const nextSecond = () => new Promise((resolve) => setTimeout(resolve, 1100));

async function resetPassword(who: Account, address = who.email) {
  await auth.api.requestPasswordReset({ body: { email: address } });
  await vi.waitFor(() => expect(mailsTo(address).at(-1)?.subject).toMatch(/password/i));
  const token = new URL(linkTo(address)).searchParams.get("token")!;
  return { token, use: () => auth.api.resetPassword({ body: { newPassword: "another good password", token } }) };
}

it("changes the email in any browser, tells the old address with no link but Report a bug's, and ends its reset links", async () => {
  const who = await account();
  const next = newAddress();
  const reset = await resetPassword(who);
  mail.sent.length = 0;
  await requestChange(who, next);
  expect(mailsTo(who.email)).toEqual([]);

  expect(await open(linkTo(next))).toContain("/account?email=changed");
  expect(await current(who.id)).toEqual({ email: next, email_verified: true });
  const [told, ...others] = mailsTo(who.email);
  expect(others).toEqual([]);
  expect(told.subject).toBe(changedMail);
  // Only the address of Report a bug, which works logged out: nothing that logs in or resets.
  expect((told.text + told.html).match(/https?:[^\s<]+/g)).toEqual(
    Array(2).fill(expect.stringMatching(/\/report-bug$/)),
  );
  await expect(reset.use()).rejects.toMatchObject({ body: { code: "INVALID_TOKEN" } });
});

for (const how of ["changed", "reset"] as const)
  it(`a new email asked for before the password was ${how} is refused; one asked for after it works`, async () => {
    const who = await account();
    const next = newAddress();
    await requestChange(who, next);
    const link = linkTo(next);
    await nextSecond();
    if (how === "changed")
      await auth.api.changePassword({
        body: { currentPassword: password, newPassword: "another good password" },
        headers: who.headers,
      });
    else await (await resetPassword(who)).use();

    expect(await open(link)).toContain("/account?error=TOKEN_EXPIRED");
    expect(await current(who.id)).toEqual({ email: who.email, email_verified: true });
    expect(mailsTo(who.email).filter(({ subject }) => subject === changedMail)).toEqual([]);

    const { headers } = await auth.api.signInEmail({
      body: { email: who.email, password: "another good password" },
      returnHeaders: true,
    });
    const cookie = headers.getSetCookie().map((value) => value.split(";")[0]);
    await requestChange({ ...who, headers: new Headers({ cookie: cookie.join("; ") }) }, next);
    await open(linkTo(next));
    expect((await current(who.id)).email).toBe(next);
  });

it("the link that only confirms an email still works after the password was changed", async () => {
  const who = await account({ confirmed: false });
  await vi.waitFor(() => expect(mailsTo(who.email)).toHaveLength(1));
  await nextSecond();
  await auth.api.changePassword({
    body: { currentPassword: password, newPassword: "another good password" },
    headers: who.headers,
  });
  await open(linkTo(who.email));
  expect(await current(who.id)).toEqual({ email: who.email, email_verified: true });
});

it("an address that was never confirmed isn't told of the new one", async () => {
  const who = await account({ confirmed: false });
  await vi.waitFor(() => expect(mailsTo(who.email)).toHaveLength(1));
  mail.sent.length = 0;
  const next = newAddress();
  await requestChange(who, next);
  await open(linkTo(next));
  expect(await current(who.id)).toEqual({ email: next, email_verified: true });
  expect(mailsTo(who.email)).toEqual([]);
});

it("changes the email even when the old address can't be told", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const who = await account();
  const next = newAddress();
  await requestChange(who, next);
  mail.failsTo = who.email;
  expect(await open(linkTo(next))).toContain("/account?email=changed");
  expect((await current(who.id)).email).toBe(next);
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});

it("says when the link to a new address couldn't be sent", async () => {
  const who = await account();
  const next = newAddress();
  mail.failsTo = next;
  expect(await noticingFailure(() => requestChange(who, next))).toEqual({ sent: false });
  mail.failsTo = null;
  expect(await noticingFailure(() => requestChange(who, next))).toEqual({ sent: true });
});
