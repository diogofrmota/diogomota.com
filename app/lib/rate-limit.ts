// In-memory, fixed-window rate limits. One app process serves the whole site, so
// this is enough at its scale (~10 users); the counters reset when the app restarts.

type Window = { count: number; resetAt: number };

// One store across dev hot reloads, like the pg pool in db.ts.
const globalForLimits = globalThis as typeof globalThis & { rateLimitWindows?: Map<string, Window> };
const windows = (globalForLimits.rateLimitWindows ??= new Map());

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Requests to every API route without a limit of its own (Planner's, mostly), together,
 * per authenticated user. Far more than its pages send: changes made offline go out one
 * after the other, and one refused waits (lib/offline-retry.ts).
 */
export const requestLimit = rateLimit("api", 600, MINUTE);
export const booksRequestLimit = rateLimit("books", 120, MINUTE);
/**
 * Open Library through Books (searches as typing pauses, Discover's lists, a
 * book's page), per authenticated user; the answers are cached on the server
 * (an hour, a day for a book's page), so most of these don't reach it.
 */
export const bookSearchLimit = rateLimit("book-search", 60, MINUTE);

// Returns a function that says whether one more attempt for `key` is within
// `limit` per `windowMs`, and counts it if so: as one, or as its `cost` where the
// limit is on more than how many. Its `forget` starts `key` again, and its
// `retryAfter` says in how many seconds `key` can try again.
function rateLimit(name: string, limit: number, windowMs: number) {
  const attempt = (key: string, cost = 1): boolean => {
    const now = Date.now();
    if (windows.size > 10_000) {
      for (const [k, window] of windows) if (window.resetAt <= now) windows.delete(k);
    }

    const id = `${name}:${key}`;
    let window = windows.get(id);
    if (!window || window.resetAt <= now) {
      window = { count: 0, resetAt: now + windowMs };
      windows.set(id, window);
    }
    if (window.count + cost > limit) return false;
    window.count += cost;
    return true;
  };
  return Object.assign(attempt, {
    forget: (key: string) => void windows.delete(`${name}:${key}`),
    retryAfter: (key: string) =>
      Math.max(1, Math.ceil(((windows.get(`${name}:${key}`)?.resetAt ?? 0) - Date.now()) / 1000)),
  });
}

/**
 * What an authenticated user saves in a day, in bytes: their changes (lib/http.ts),
 * and their recipes' photos as they are kept. By the number of requests alone, one
 * account could fill the server's disk in days. A busy day is a few megabytes, and
 * this is over 200 photos. A queued change it refuses waits (lib/offline-retry.ts).
 */
export const savedLimit = rateLimit("saved", 100 * 1024 * 1024, DAY);
export const savedTooMuch = "You've saved as much as one account can in a day. Try again tomorrow.";

/** Login attempts per client network (clientNetwork). */
export const loginLimit = rateLimit("login", 10, 15 * MINUTE);
/**
 * Wrong passwords per account, from every network together (someone guessing from
 * many). More than one network gets, so whoever's account it is isn't kept out by
 * their own typing; a login or a password reset starts it again. A name without an
 * account is counted the same, so being refused doesn't say which there are.
 */
export const loginAccountLimit = rateLimit("login-account", 20, 15 * MINUTE);
/** Accounts made per client network: only the tries that got as far as making one. */
export const signUpLimit = rateLimit("signup", 5, HOUR);
/** Sign-up tries (that pass validation) per client network: each says whether a username or an email is taken. */
export const signUpTryLimit = rateLimit("signup-try", 30, HOUR);
/** Current-password checks in account settings, per user. */
export const passwordCheckLimit = rateLimit("password", 10, 15 * MINUTE);
/** Usernames checked as they are typed, and changed to, per authenticated user: each says whether one is taken. */
export const usernameCheckLimit = rateLimit("username-check", 60, MINUTE);
/** Messages from /about's Get in touch form (that pass validation), per client network: each one is an email to Diogo. */
export const contactLimit = rateLimit("contact", 5, HOUR);
/**
 * Messages from both forms and everyone together, a day. Resend's free plan sends
 * 100 emails a day, password resets among them: messages can take a fifth of them.
 */
export const contactDayLimit = rateLimit("contact-day", 20, DAY);
/** Password reset requests (that pass validation) per client network. */
export const resetRequestLimit = rateLimit("reset", 5, 60 * MINUTE);
/** Password reset emails per address (lowercase), whether or not an account has it. */
export const resetEmailLimit = rateLimit("reset-email", 3, 60 * MINUTE);
/** Profile picture uploads, per authenticated user: each one is resized on the server. */
export const avatarUploadLimit = rateLimit("avatar", 20, 15 * MINUTE);
/** Downloads of everything the site keeps about someone, per authenticated user: each reads it all, photos too. */
export const exportLimit = rateLimit("export", 10, 15 * MINUTE);
/** Short invite code guesses, per authenticated user. */
export const groupJoinLimit = rateLimit("group-join", 20, 15 * MINUTE);
/** Calendars followed by link or checked again, per authenticated user: each reads a file from another site. */
export const calendarLinkLimit = rateLimit("calendar-link", 20, 15 * MINUTE);
/** Devices asking for notifications, per authenticated user: each time Planner opens on one that has. */
export const deviceLimit = rateLimit("push-device", 60, 15 * MINUTE);
/** Friend requests (that pass validation), per authenticated user: each one says whether a username exists. */
export const friendRequestLimit = rateLimit("friend-request", 20, 15 * MINUTE);
/** Opening someone's link to add them (/friends/username), and blocking someone, per authenticated user: each says whether a username exists. */
export const personLookupLimit = rateLimit("person-lookup", 20, 15 * MINUTE);
/** Batches of an imported file's titles looked up on TMDB or added, per authenticated user: up to 20 titles each. */
export const importLimit = rateLimit("import", 60, MINUTE);
/**
 * Shows API requests (each may call TMDB with the site's token), per authenticated
 * user. Discover alone loads up to seven sections per type; TMDB's lists are
 * cached (lib/tmdb.ts), so most of these don't reach it.
 */
export const showsRequestLimit = rateLimit("shows", 240, MINUTE);
/** Recipes API requests, per authenticated user (its photos aren't counted: a list of recipes loads one each). */
export const recipesRequestLimit = rateLimit("recipes", 240, MINUTE);
/** Recipe photo uploads, per authenticated user: each one is made smaller on the server. */
export const recipePhotoUploadLimit = rateLimit("recipe-photo", 30, 15 * MINUTE);
/** Recipes imported from a link, per authenticated user: the server fetches each page. */
export const recipeImportLimit = rateLimit("recipe-import", 20, 10 * MINUTE);
/** Fitness API requests, per authenticated user: a workout being logged sends a change for each set ticked off. */
export const fitnessRequestLimit = rateLimit("fitness", 240, MINUTE);

/** Emails that confirm an address, sent again from Account, per user. */
export const verifyEmailLimit = rateLimit("verify-email", 3, HOUR);
/** Links sent to a new email, per user: an hour, and a day. Each goes to whatever address was typed, a stranger's too. */
const changeEmailHourLimit = rateLimit("change-email", 3, HOUR);
const changeEmailDayLimit = rateLimit("change-email-day", 6, DAY);
/** The same per address (lowercase), whichever accounts ask. */
const changeEmailAddressLimit = rateLimit("change-email-address", 3, DAY);

/** Whether the user can have a link sent to a new email, which this counts. */
export const changeEmailLimit = (userId: string, email: string) =>
  changeEmailHourLimit(userId) && changeEmailDayLimit(userId) && changeEmailAddressLimit(email.toLowerCase());

/**
 * An address as the limits count it: an IPv4 one as it is, and an IPv6 one by its
 * first 64 bits, which are one home's or one server's. Whoever has them has
 * 2^64 addresses, so a count for each would be no limit.
 */
export function networkOf(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  if (!address.includes(":")) return address;
  const [head, tail] = address.toLowerCase().split("%")[0].split("::");
  const start = head ? head.split(":") : [];
  const end = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  const groups = [...start, ...Array<string>(zeros).fill("0"), ...end];
  return `${groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

// nginx sets X-Forwarded-For to exactly the client address (nginx/nginx.conf), so
// in production its first entry can be trusted. In development it is whatever the
// client sent, or the socket address that Next.js fills in when it's missing.
export function clientNetwork(headers: Headers): string {
  return networkOf(headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown");
}
