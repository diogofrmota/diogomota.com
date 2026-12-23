import "server-only";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { recordActivity } from "./activity";
import { cleanupMediaJobs } from "../scripts/media-cleanup.mjs";
import { getPool, transaction } from "./db";
import { HttpError } from "./http";
import { moveGroupEvents } from "./calendar-imports";
import { adoptParked, moveGroupRecipes, removeGroupRecipes } from "./recipe-groups";
import { groupSize, memberColors, type Invite, type InvitePreview, type Space } from "./space-types";
import { avatarUrlSql } from "./users";

// A space is a group of two in Planner (docs/decisions/0006, 0023): its
// calendar, task lists, recipes and shopping list. "Space" in the code, "group"
// in what people read.

// Locking. Every request of Planner's apps locks the rows it depends on,
// always the user's row, then the space's, then (Recipes' shopping list) the
// group's advisory lock (lib/recipe-groups.ts, lockShopping), then the rows
// themselves, so two requests can't wait on each other:
//
// - Reading and changing a space's calendar and tasks share the locks (FOR SHARE):
//   members of a space work at the same time, and other spaces are never in the way.
// - Joining, leaving and creating a space take them alone (FOR UPDATE): the
//   member list, their colors and the owner change, so they wait for the space's
//   other requests to finish, and those wait for them. A member can't leave
//   halfway through a request that assigns them something, and two people can't
//   take the last place or the same color. Joining from a group of one's own
//   takes both spaces', in the order of their ids.
// - Nothing upgrades a lock it took FOR SHARE to FOR UPDATE: two members doing
//   so at once would wait on each other for good.

/** The user's space, or null; the user's row is locked `mode` until the end of the transaction. */
async function spaceIdOf(db: PoolClient, userId: string, mode: "SHARE" | "UPDATE"): Promise<string | null> {
  const { rows } = await db.query(`SELECT space_id FROM users WHERE id = $1 FOR ${mode}`, [userId]);
  if (!rows[0]) throw new HttpError("Please log in again.", 401);
  return rows[0].space_id;
}

/** The space and its members; the space's row is locked `mode`. */
async function loadSpace(db: PoolClient, spaceId: string, mode: "SHARE" | "UPDATE"): Promise<Space> {
  const { rows } = await db.query(`SELECT id, created_by AS "ownerId" FROM spaces WHERE id = $1 FOR ${mode}`, [
    spaceId,
  ]);
  const members = await db.query(
    `SELECT id, username, ${avatarUrlSql()} AS "avatarUrl", name, space_color AS color,
       CASE WHEN id = $2 THEN 'owner' ELSE 'member' END AS role
     FROM users WHERE space_id = $1 ORDER BY space_joined_at, id`,
    [spaceId, rows[0].ownerId],
  );
  return { ...rows[0], members: members.rows };
}

/**
 * Runs `fn` with the user's space, its rows shared-locked for the transaction
 * (see Locking). Without a space: 403.
 */
export function inSpace<T>(userId: string, fn: (db: PoolClient, space: Space) => Promise<T>): Promise<T> {
  return transaction(async (db) => {
    const spaceId = await spaceIdOf(db, userId, "SHARE");
    if (!spaceId) throw new HttpError("Join or create a group first.", 403);
    return fn(db, await loadSpace(db, spaceId, "SHARE"));
  });
}

/** Authorize and read within the caller's transaction; keep locks through data reads. */
export async function readSpaceInTransaction(db: PoolClient, userId: string): Promise<Space | null> {
  const spaceId = await spaceIdOf(db, userId, "SHARE");
  return spaceId ? loadSpace(db, spaceId, "SHARE") : null;
}

/** The user's space, or null without one; with `id`, 404 unless it is that one. */
export function readSpace(userId: string, id?: string): Promise<Space | null> {
  return transaction(async (db) => {
    const space = await readSpaceInTransaction(db, userId);
    if (id && space?.id !== id) throw new HttpError("Group not found.", 404);
    return space;
  });
}

const groupFull = () => new HttpError(`This group is full (${groupSize} people).`, 409);

// Adds the user to the space (both rows locked FOR UPDATE), with the first
// color nobody in it has, and brings their parked recipes into it.
async function addMember(db: PoolClient, userId: string, spaceId: string) {
  const { rows } = await db.query("SELECT space_color FROM users WHERE space_id = $1", [spaceId]);
  if (rows.length >= groupSize) throw groupFull();
  const color = memberColors.find((color) => !rows.some((row) => row.space_color === color.hex));
  if (!color) throw groupFull();
  await db.query(
    "UPDATE users SET space_id = $2, space_color = $3, space_joined_at = clock_timestamp() WHERE id = $1",
    [userId, spaceId, color.hex],
  );
  await adoptParked(db, userId, spaceId);
}

// A space has no name (012_unnamed_spaces_profile_pictures.sql): it is its
// members, calendar and task lists.
export function createSpace(userId: string): Promise<Space> {
  return transaction(async (db) => {
    if (await spaceIdOf(db, userId, "UPDATE"))
      throw new HttpError("Leave your current group before creating another.", 409);
    const { rows } = await db.query("INSERT INTO spaces (created_by) VALUES ($1) RETURNING id", [userId]);
    await addMember(db, userId, rows[0].id);
    return loadSpace(db, rows[0].id, "UPDATE");
  });
}

// Everything of the group the user is alone in goes with them into another, `to`
// (both rows locked): its events, task lists, recipes and shopping list, with who
// they are for. Then the group, empty, goes, with its open invites.
async function bringGroup(db: PoolClient, from: string, to: string) {
  await moveGroupEvents(db, from, to);
  await db.query(
    `WITH top AS (SELECT coalesce(max(position), -1) AS top FROM task_lists WHERE space_id = $2),
       moved AS (SELECT id, row_number() OVER (ORDER BY position, id) AS n FROM task_lists WHERE space_id = $1)
     UPDATE task_lists l SET space_id = $2, position = top.top + moved.n FROM top, moved WHERE l.id = moved.id`,
    [from, to],
  );
  await moveGroupRecipes(db, from, to);
}

/**
 * Joins the space of an invite code, which is then used up. Someone alone in a
 * group of their own brings what is in it along (bringGroup); someone with a
 * partner leaves them first.
 */
export function joinSpace(userId: string, code: string): Promise<Space> {
  return transaction(async (db) => {
    const current = await spaceIdOf(db, userId, "UPDATE");
    // The spaces before the invite, which goes with its space: two people joining each other's don't wait on each other.
    const target = await db.query("SELECT space_id FROM invites WHERE code = $1", [code]);
    await db.query("SELECT 1 FROM spaces WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE", [
      [current, target.rows[0]?.space_id].filter(Boolean),
    ]);
    if (current) {
      const members = await db.query("SELECT 1 FROM users WHERE space_id = $1", [current]);
      if (members.rows.length > 1) throw new HttpError("Leave your current group before joining another.", 409);
    }
    const { rows } = await db.query(
      "SELECT *, expires_at <= clock_timestamp() AS expired FROM invites WHERE code = $1 FOR UPDATE",
      [code],
    );
    const invite = rows[0];
    if (!invite) throw new HttpError("Invalid invite code. Check the code and try again.");
    if (invite.used) throw new HttpError("This invite code has already been used. Ask for a new one.");
    if (invite.expired) throw new HttpError("This invite code has expired. Ask for a new one.");
    if (invite.space_id === current)
      throw new HttpError("This invite is to your own group. Send it to your partner.", 409);
    await addMember(db, userId, invite.space_id);
    if (current) {
      await bringGroup(db, current, invite.space_id);
      await db.query("DELETE FROM spaces WHERE id = $1", [current]);
    }
    await db.query("UPDATE invites SET used = true WHERE id = $1", [invite.id]);
    await recordActivity(db, { userId, spaceId: invite.space_id, kind: "joined" });
    return loadSpace(db, invite.space_id, "UPDATE");
  });
}

/**
 * What an invite link's page shows before joining: who sent it, and whether it
 * still works. Null for a code nobody made.
 */
export async function previewInvite(code: string): Promise<InvitePreview | null> {
  const { rows } = await getPool().query(
    `SELECT i.space_id AS "spaceId", u.name, u.username, i.used, i.expires_at <= clock_timestamp() AS expired,
       (SELECT count(*) FROM users m WHERE m.space_id = i.space_id)::int AS members
     FROM invites i LEFT JOIN users u ON u.id = i.created_by WHERE i.code = $1`,
    [code],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    spaceId: row.spaceId,
    from: row.username ? { name: row.name, username: row.username } : null,
    members: row.members,
    state: row.used
      ? "used"
      : row.expired
        ? "expired"
        : row.members === 0
          ? "gone"
          : row.members >= groupSize
            ? "full"
            : "open",
  };
}

const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A new single-use invite code, valid for 24 hours, while the group has room. Any member can make one. */
export function createInvite(userId: string, spaceId: string): Promise<Invite> {
  return transaction(async (db) => {
    // Another space's (or none): 404, whether or not the user has a space.
    if ((await spaceIdOf(db, userId, "SHARE")) !== spaceId) throw new HttpError("Group not found.", 404);
    await db.query("SELECT 1 FROM spaces WHERE id = $1 FOR SHARE", [spaceId]);
    const { rows } = await db.query("SELECT count(*)::int AS members FROM users WHERE space_id = $1", [spaceId]);
    if (rows[0].members >= groupSize) throw groupFull();
    for (;;) {
      const code = Array.from({ length: 8 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join("");
      const result = await db.query(
        `INSERT INTO invites (space_id, code, expires_at, created_by)
         VALUES ($1, $2, clock_timestamp() + interval '24 hours', $3)
         ON CONFLICT (code) DO NOTHING RETURNING code, expires_at AS "expiresAt"`,
        [spaceId, code, userId],
      );
      if (result.rows[0]) return result.rows[0];
    }
  });
}

// Leaves the space, with the user's and the space's rows locked: their
// assignments there go, the space goes with its last member (its recipes and
// shopping list too, their photos' files queued for removal: true when there
// are some), and otherwise an owner hands it on to the member who joined first,
// and the group's outstanding invites stop working, whoever made them. What
// they added stays the group's.
async function leave(db: PoolClient, userId: string, space: Space): Promise<boolean> {
  await db.query(
    "DELETE FROM task_assignees WHERE user_id = $1 AND task_id IN (SELECT t.id FROM tasks t JOIN task_lists l ON l.id = t.list_id WHERE l.space_id = $2)",
    [userId, space.id],
  );
  await db.query(
    "DELETE FROM event_assignees WHERE user_id = $1 AND event_id IN (SELECT id FROM events WHERE space_id = $2)",
    [userId, space.id],
  );
  await db.query("UPDATE users SET space_id = NULL, space_color = NULL, space_joined_at = NULL WHERE id = $1", [
    userId,
  ]);
  const next = space.members.find((member) => member.id !== userId);
  if (!next) {
    // Before the space: its recipes would only lose their space_id with it (029_couples_groups.sql).
    const photos = await removeGroupRecipes(db, space.id);
    await db.query("DELETE FROM spaces WHERE id = $1", [space.id]);
    return photos;
  }
  if (space.ownerId === userId) {
    await db.query("UPDATE spaces SET created_by = $2 WHERE id = $1", [space.id, next.id]);
  }
  // Whoever has a code from before (the one leaving, say) can't come in with it: the one who stays invites anew.
  await db.query("DELETE FROM invites WHERE space_id = $1 AND NOT used", [space.id]);
  await recordActivity(db, { userId, spaceId: space.id, kind: "left" });
  return false;
}

/** Leaves the space `spaceId` (404 unless it is the user's). */
export async function leaveSpace(userId: string, spaceId: string): Promise<null> {
  const photos = await transaction(async (db) => {
    if ((await spaceIdOf(db, userId, "UPDATE")) !== spaceId) throw new HttpError("Group not found.", 404);
    return leave(db, userId, await loadSpace(db, spaceId, "UPDATE"));
  });
  // Files can't be in the transaction: a failure leaves the job, to be retried (lib/account-deletion.ts).
  if (photos)
    await cleanupMediaJobs(getPool()).catch(() => console.error("Media cleanup deferred; retry pending jobs."));
  return null;
}

/** Leaves the user's space, if any, in the caller's transaction; true when photos' files were queued for removal. */
export async function leaveSpaceInTransaction(db: PoolClient, userId: string): Promise<boolean> {
  const spaceId = await spaceIdOf(db, userId, "UPDATE");
  return spaceId ? leave(db, userId, await loadSpace(db, spaceId, "UPDATE")) : false;
}
