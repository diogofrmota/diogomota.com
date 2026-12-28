import "server-only";
import { DatabaseError, type PoolClient } from "pg";
import { declinedFor } from "./activity";
import { usernameError, usernameHint } from "./account-rules";
import { fromFriends } from "./badges";
import { query, transaction } from "./db";
import { friendRequestLimit, personLookupLimit } from "./rate-limit";
import { usernameOf, type FriendsState, type Person, type PersonMatch } from "./social-types";
import { HttpError } from "./http";
import { isUuid } from "./schemas";
import { avatarUrlSql } from "./users";

// Site-wide friendships, managed in Trackers' Profile: one row per pair of users
// (001_initial.sql), user_id sent the request and friend_id received it. Pending
// until the receiver accepts; declining, cancelling and removing delete the row.
// After a decline the same person can't ask again for a month (declined_requests).
// Only accepted friends see each other's libraries (lib/social.ts, socialPerson).
//
// People are found by their exact username only, or by the link they give
// (/friends/username). Blocking someone (user_blocks) ends the friendship, and
// from then on, for them, the account isn't there: the same answers as for a
// username nobody has.

// Both directions of the pair $1, $2.
const pair = "((f.user_id = $1 AND f.friend_id = $2) OR (f.user_id = $2 AND f.friend_id = $1))";

// A user id from the path; anything else is answered like a stranger's.
function personId(value: string, notFound: string): string {
  if (!isUuid(value)) throw new HttpError(notFound, 404);
  return value.toLowerCase();
}

/** The user's friends, the requests they received and the ones they sent, and who they blocked, each by username; and the cheers they haven't seen. */
export async function readFriends(userId: string): Promise<FriendsState> {
  type Place = Exclude<keyof FriendsState, "cheers">;
  const [{ rows }, { cheers }] = await Promise.all([
    query<Person & { place: Place }>(
      `SELECT u.id, u.username, ${avatarUrlSql("u")} AS "avatarUrl", u.name, p.place FROM (
         SELECT CASE WHEN f.user_id = $1 THEN f.friend_id ELSE f.user_id END AS id,
           CASE WHEN f.status = 'accepted' THEN 'friends' WHEN f.user_id = $1 THEN 'outgoing' ELSE 'incoming' END AS place
         FROM friendships f WHERE $1 IN (f.user_id, f.friend_id)
         UNION ALL SELECT blocked_id, 'blocked' FROM user_blocks WHERE user_id = $1
       ) p JOIN users u ON u.id = p.id ORDER BY u.username`,
      [userId],
    ),
    fromFriends(userId),
  ]);
  const state: FriendsState = { friends: [], incoming: [], outgoing: [], blocked: [], cheers };
  for (const { place, ...person } of rows) state[place].push(person);
  return state;
}

/** One change at a time between two people: a request and a block sent at once can't both be. */
const lockPair = (db: PoolClient, a: string, b: string) =>
  db.query("SELECT pg_advisory_xact_lock(hashtextextended('friends:' || $1::text, 0))", [[a, b].sort().join(":")]);

/** The username asked for, in lower case; refuses what can't be one. */
function wantedUsername(body: Record<string, unknown>): string {
  const username = typeof body.username === "string" ? usernameOf(body.username) : "";
  if (!username) throw new HttpError("Enter a username.");
  if (usernameError(username)) throw new HttpError(`Usernames have ${usernameHint}`);
  return username;
}

const nobody = (username: string) => new HttpError(`No account has the username ${username}.`, 404);

/** The account with exactly this username, unless it blocked the user: then, as if there were none. */
async function findPerson(db: PoolClient | null, userId: string, username: string): Promise<PersonMatch | null> {
  const values = [userId, username];
  const { rows } = db ? await db.query<PersonMatch>(personSql, values) : await query<PersonMatch>(personSql, values);
  return rows[0] ?? null;
}
const personSql = `SELECT u.id, u.username::text AS username, ${avatarUrlSql("u")} AS "avatarUrl", u.name,
    CASE WHEN f.status = 'accepted' THEN 'friend' WHEN f.user_id = $1 THEN 'outgoing'
      WHEN f.friend_id = $1 THEN 'incoming' ELSE 'none' END AS relation
  FROM users u
  LEFT JOIN friendships f ON (f.user_id = $1 AND f.friend_id = u.id) OR (f.user_id = u.id AND f.friend_id = $1)
  WHERE u.username = $2 AND NOT EXISTS (SELECT 1 FROM user_blocks b WHERE b.user_id = u.id AND b.blocked_id = $1)`;

/** Whose link this is (/friends/username), and how they and the user are connected; null for nobody's. */
export async function personAt(userId: string, username: string): Promise<PersonMatch | null> {
  if (!personLookupLimit(userId)) throw new HttpError("Too many tries. Wait a few minutes and try again.", 429);
  const wanted = username.toLowerCase();
  return usernameError(wanted) ? null : findPerson(null, userId, wanted);
}

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "Europe/Lisbon" });

/**
 * Sends a friend request to the account with `body.username`. If that person
 * had already sent the user one, it is accepted instead.
 */
export async function sendFriendRequest(userId: string, body: Record<string, unknown>): Promise<FriendsState> {
  const username = wantedUsername(body);
  if (!friendRequestLimit(userId)) throw new HttpError("Too many friend requests. Try again later.", 429);
  try {
    await transaction(async (db) => {
      const found = await findPerson(db, userId, username);
      if (!found) throw nobody(username);
      if (found.id === userId) throw new HttpError("That's your own username.");
      await lockPair(db, userId, found.id);
      // As it is now that nothing between the two can change.
      const other = await findPerson(db, userId, username);
      if (!other) throw nobody(username);
      const {
        rows: [before],
      } = await db.query<{ blocked: boolean; again: Date | null }>(
        `SELECT EXISTS (SELECT 1 FROM user_blocks WHERE user_id = $1 AND blocked_id = $2) AS blocked,
           (SELECT declined_at + interval '${declinedFor}' FROM declined_requests
             WHERE user_id = $1 AND friend_id = $2 AND declined_at > now() - interval '${declinedFor}') AS again`,
        [userId, other.id],
      );
      if (before.blocked) throw new HttpError(`You blocked ${username}. Unblock them first.`, 409);
      if (other.relation === "friend") throw new HttpError(`You're already friends with ${username}.`, 409);
      if (other.relation === "outgoing") throw new HttpError(`You've already sent ${username} a friend request.`, 409);
      // Theirs was there first: accepted, so an earlier decline doesn't matter.
      if (other.relation === "none" && before.again)
        throw new HttpError(
          `${username} said no to your last request. You can ask again from ${dayFormat.format(before.again)}.`,
          409,
        );
      const { rowCount } = await db.query(
        other.relation === "incoming"
          ? // Whoever asked is told so (lib/social-alerts.ts).
            "UPDATE friendships SET status = 'accepted', told_at = NULL WHERE user_id = $2 AND friend_id = $1"
          : "INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2)",
        [userId, other.id],
      );
      // They withdrew it just now.
      if (!rowCount) throw new HttpError(requestGone, 409);
      // Whoever declined and now asks has changed their mind.
      await db.query("DELETE FROM declined_requests WHERE user_id = $2 AND friend_id = $1", [userId, other.id]);
    });
  } catch (error) {
    // One of the accounts was deleted since it was read.
    if (error instanceof DatabaseError && error.code === "23503") {
      throw error.constraint === "friendships_friend_id_fkey"
        ? nobody(username)
        : new HttpError("Please log in again.", 401);
    }
    throw error;
  }
  return readFriends(userId);
}

const requestGone = "This friend request isn't there anymore.";

/** Accepts the friend request `otherId` sent the user. */
export async function acceptFriendRequest(userId: string, otherId: string): Promise<FriendsState> {
  const { rowCount } = await query(
    "UPDATE friendships SET status = 'accepted', told_at = NULL WHERE user_id = $2 AND friend_id = $1 AND status = 'pending'",
    [userId, personId(otherId, requestGone)],
  );
  if (!rowCount) throw new HttpError(requestGone, 404);
  return readFriends(userId);
}

/** Declines the friend request `otherId` sent the user, who can't be asked again by them for a month. */
export async function declineFriendRequest(userId: string, otherId: string): Promise<FriendsState> {
  const { rowCount } = await query(
    `WITH declined AS (
       DELETE FROM friendships WHERE user_id = $2 AND friend_id = $1 AND status = 'pending' RETURNING user_id, friend_id)
     INSERT INTO declined_requests (user_id, friend_id) SELECT user_id, friend_id FROM declined
     ON CONFLICT (user_id, friend_id) DO UPDATE SET declined_at = now()`,
    [userId, personId(otherId, requestGone)],
  );
  if (!rowCount) throw new HttpError(requestGone, 404);
  return readFriends(userId);
}

/** Withdraws the friend request the user sent `otherId`. */
export async function cancelFriendRequest(userId: string, otherId: string): Promise<FriendsState> {
  const { rowCount } = await query(
    "DELETE FROM friendships WHERE user_id = $1 AND friend_id = $2 AND status = 'pending'",
    [userId, personId(otherId, requestGone)],
  );
  if (!rowCount) throw new HttpError(requestGone, 404);
  return readFriends(userId);
}

const notFriends = "You aren't friends with this person.";

/** Ends the friendship of the user and `friendId`, for both of them. */
export async function removeFriend(userId: string, friendId: string): Promise<FriendsState> {
  const { rowCount } = await query(`DELETE FROM friendships f WHERE f.status = 'accepted' AND ${pair}`, [
    userId,
    personId(friendId, notFriends),
  ]);
  if (!rowCount) throw new HttpError(notFriends, 404);
  return readFriends(userId);
}

/**
 * Blocks the account with `body.username`: their friendship or request ends, and
 * neither finds the other, nor sees their profile, activity or recommendations.
 * A group they are both in stays as it is.
 */
export async function blockPerson(userId: string, body: Record<string, unknown>): Promise<FriendsState> {
  const username = wantedUsername(body);
  if (!personLookupLimit(userId)) throw new HttpError("Too many tries. Wait a few minutes and try again.", 429);
  await transaction(async (db) => {
    const other = await findPerson(db, userId, username);
    if (!other) throw nobody(username);
    if (other.id === userId) throw new HttpError("That's your own username.");
    await lockPair(db, userId, other.id);
    await db.query("INSERT INTO user_blocks (user_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [
      userId,
      other.id,
    ]);
    await db.query(`DELETE FROM friendships f WHERE ${pair}`, [userId, other.id]);
    // So that being friends again one day doesn't bring the old ones back.
    for (const table of ["recommendations", "cheers"])
      await db.query(
        `DELETE FROM ${table} WHERE (from_user = $1 AND to_user = $2) OR (from_user = $2 AND to_user = $1)`,
        [userId, other.id],
      );
  });
  return readFriends(userId);
}

/** Takes back a block. They aren't friends again: either can ask. */
export async function unblockPerson(userId: string, otherId: string): Promise<FriendsState> {
  await query("DELETE FROM user_blocks WHERE user_id = $1 AND blocked_id = $2", [
    userId,
    personId(otherId, "You haven't blocked this person."),
  ]);
  return readFriends(userId);
}
