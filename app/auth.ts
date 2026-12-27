import "server-only";
import { createHash } from "node:crypto";
import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins/username";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { USERNAME_MAX, USERNAME_MIN } from "@/lib/account-rules";
import { getPool } from "@/lib/db";
import { emailVerificationEmail, reportingFailure, resetPasswordEmail } from "@/lib/auth-emails";
import { sendEmail } from "@/lib/email";
import { afterEmailChange, emailChangeOf, passwordChangedSince } from "@/lib/email-change";
import { homeWithNext } from "@/lib/next-path";
import { hashPassword, verifyPassword } from "@/lib/password";
import { afterPasswordReset } from "@/lib/password-change";
import { resetEmailLimit } from "@/lib/rate-limit";
import { findUserById, type User } from "@/lib/users";

/**
 * How long an emailed password reset link works, in seconds, and in words for
 * the emails and pages.
 */
export const resetLinkSeconds = 60 * 60;
export const resetLinkLifetime = "1 hour";
/** How long an email confirmation link works. */
const verifyLinkSeconds = 24 * 60 * 60;

/**
 * Better Auth (better-auth.com), on the site's own Postgres tables
 * (016_better_auth.sql): users (with the username plugin's username), accounts
 * (the bcrypt password of each account), sessions and verifications.
 *
 * - Sessions are rows in sessions, read on every request (no cookie cache), so
 *   logging out, a password change or deleting the account ends them at once.
 * - The site's forms are server actions (app/login, app/signup, app/account,
 *   ...) that check their fields and rate limits, then call auth.api. The same
 *   operations over HTTP are switched off (disabledPaths, and the list of what is
 *   open in app/api/auth/[...all]/route.ts), so nothing gets around those
 *   checks; what stays open are the links in emails
 *   (/api/auth/verify-email, /api/auth/reset-password/:token) and reading or
 *   ending the session.
 * - A session is extended once a day, in proxy.ts alone, which can renew the
 *   browser's cookie with it (getSession, below, only reads).
 * - Passwords stay bcrypt (lib/password.ts), so every existing one still works.
 */
function createAuth() {
  // The requests changing an email that was confirmed, whose old address is told.
  const wasConfirmed = new WeakSet<object>();
  return betterAuth({
    appName: "diogomota.com",
    baseURL: process.env.AUTH_URL,
    secret: process.env.AUTH_SECRET,
    database: getPool(),
    telemetry: { enabled: false },
    user: {
      modelName: "users",
      fields: { emailVerified: "email_verified", createdAt: "created_at", updatedAt: "updated_at" },
      // A new email is only set once its link is opened (sent to the new address).
      changeEmail: { enabled: true },
      // The password-checked account action owns atomic logical deletion and
      // durable media cleanup. Better Auth's multi-step delete API stays off.
      deleteUser: { enabled: false },
    },
    session: {
      modelName: "sessions",
      fields: {
        userId: "user_id",
        expiresAt: "expires_at",
        ipAddress: "ip_address",
        userAgent: "user_agent",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
      expiresIn: 30 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
      // Changing the email or password, and deleting the account, ask for the
      // password instead (app/account/actions.ts).
      freshAge: 0,
    },
    account: {
      modelName: "accounts",
      fields: {
        userId: "user_id",
        accountId: "account_id",
        providerId: "provider_id",
        accessToken: "access_token",
        refreshToken: "refresh_token",
        idToken: "id_token",
        accessTokenExpiresAt: "access_token_expires_at",
        refreshTokenExpiresAt: "refresh_token_expires_at",
        createdAt: "created_at",
        updatedAt: "updated_at",
      },
    },
    verification: {
      modelName: "verifications",
      fields: { expiresAt: "expires_at", createdAt: "created_at", updatedAt: "updated_at" },
      // Only the hashes of reset tokens: the table (or a backup of it) holds no working links.
      storeIdentifier: "hashed",
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      // bcrypt reads 72 bytes; lib/account-rules.ts refuses longer passwords in bytes too.
      maxPasswordLength: 72,
      autoSignIn: true,
      password: { hash: hashPassword, verify: ({ hash, password }) => verifyPassword(password, hash) },
      resetPasswordTokenExpiresIn: resetLinkSeconds,
      revokeSessionsOnPasswordReset: true,
      // At most 3 an hour per address. Either way the form says the same, so it
      // tells nobody whether an account has it. To an email not confirmed yet
      // too: opening the link proves the address, so using it confirms it.
      sendResetPassword: async ({ user, token }) => {
        if (!resetEmailLimit(user.email.toLowerCase())) return;
        // Only the newest link works: the account's earlier ones go (reset tokens are
        // the only verifications whose value is a user's id; Better Auth keeps their hash).
        const identifier = createHash("sha256").update(`reset-password:${token}`).digest("base64url");
        await getPool().query("DELETE FROM verifications WHERE value = $1 AND identifier <> $2", [user.id, identifier]);
        const link = new URL("/reset-password", process.env.AUTH_URL);
        link.searchParams.set("token", token);
        await sendEmail({ to: user.email, ...resetPasswordEmail(displayName(user), link.href) });
      },
      onPasswordReset: async ({ user }) => afterPasswordReset({ ...user, name: displayName(user) }),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: verifyLinkSeconds,
      sendVerificationEmail: async ({ user, url }) => {
        // Better Auth only logs a failure to send, so the forms are told of it (app/account/actions.ts).
        await reportingFailure(() => sendEmail({ to: user.email, ...emailVerificationEmail(displayName(user), url) }));
      },
    },
    hooks: {
      // A new email asked for before the password was last changed or reset may be
      // someone else's doing: its link stops working, as their sessions did.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/verify-email") return;
        const change = emailChangeOf(ctx.query?.token);
        if (change && (await passwordChangedSince(change))) throw ctx.redirect("/account?error=TOKEN_EXPIRED");
      }),
    },
    databaseHooks: {
      user: {
        update: {
          // A new email is set when the link sent to it is opened, which proves
          // the address: it is confirmed too. (Better Auth 1.7 keeps the account's
          // earlier state, so an account that never confirmed its first email
          // would stay "not confirmed" with the new one it has just proven.)
          before: async (data, ctx) => {
            if (ctx?.path !== "/verify-email" || typeof data.email !== "string") return;
            if (data.emailVerified) wasConfirmed.add(ctx);
            return { data: { ...data, emailVerified: true } };
          },
          after: async (user, ctx) => {
            const change = ctx?.path === "/verify-email" && emailChangeOf(ctx.query?.token);
            if (!ctx || !change || user?.email !== change.to) return;
            await afterEmailChange(change, displayName(user), wasConfirmed.has(ctx));
          },
        },
      },
    },
    advanced: {
      database: { generateId: "uuid" },
      // nginx sets X-Forwarded-For to exactly the client's address (nginx/nginx.conf).
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
    },
    disabledPaths: [
      "/sign-up/email",
      "/sign-in/email",
      "/sign-in/username",
      "/is-username-available",
      "/update-user",
      "/update-session",
      "/change-email",
      "/change-password",
      "/request-password-reset",
      "/reset-password",
      "/verify-password",
      "/delete-user",
      "/delete-user/callback",
      "/list-sessions",
      "/revoke-session",
      "/revoke-sessions",
      "/revoke-other-sessions",
      "/link-social",
      "/unlink-account",
      "/list-accounts",
      "/account-info",
      "/get-access-token",
      "/refresh-token",
      "/sign-in/social",
      "/callback/:id",
      "/send-verification-email",
    ],
    plugins: [
      username({
        minUsernameLength: USERNAME_MIN,
        maxUsernameLength: USERNAME_MAX,
        // a-z, 0-9 and _ once lowercased, as the database enforces (002_username_format.sql).
        usernameValidator: (value) => /^[a-z0-9_]+$/.test(value),
        validationOrder: { username: "post-normalization" },
        displayUsername: false,
      }),
      // Sets the session cookie from server actions; keep it last.
      nextCookies(),
    ],
  });
}

type Auth = ReturnType<typeof createAuth>;
let instance: Auth | undefined;

/**
 * Created on first use, not on import: `next build` imports every route to
 * collect its page data, and creating it needs the database (getPool), which
 * the build doesn't have.
 */
export const auth = new Proxy({} as Auth, {
  get: (_, key) => Reflect.get((instance ??= createAuth()), key),
  has: (_, key) => Reflect.has((instance ??= createAuth()), key),
});

/** "Diogo", or their username without a name, for the emails. */
function displayName(user: { name?: string | null; username?: string | null; email: string }): string {
  return user.name || user.username || user.email;
}

export type SessionUser = { id: string; username: string; emailVerified: boolean };

/**
 * The logged-in user of this request, or null. Read once per request (React's
 * cache): every page, action and API route asks, and so may their parts.
 *
 * It never extends the session (disableRefresh): a page can't set cookies as it
 * renders, so the row would be extended and the browser's cookie not, and not
 * for another day, as the row then looks fresh. proxy.ts extends both.
 */
export const getSession = cache(async (): Promise<{ id: string; user: SessionUser } | null> => {
  // headers() first: it marks the page dynamic before auth (and the database) is touched.
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders, query: { disableRefresh: true } });
  if (!session) return null;
  const user = session.user as typeof session.user & { username: string };
  return { id: session.session.id, user: { id: user.id, username: user.username, emailVerified: user.emailVerified } };
});

/**
 * The logged-in user's account (their theme, name and picture, for the page's
 * frame and tab bar), or null. Read once per request, like getSession.
 */
export const getUser = cache(async (): Promise<User | null> => {
  const session = await getSession();
  return session ? findUserById(session.user.id) : null;
});

// The signed-in user. Without a session, redirects to home, which offers to
// log in and come back to `path`.
export async function requireUser(path: string): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect(homeWithNext(path));
  return session.user;
}
