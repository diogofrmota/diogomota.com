import "server-only";
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { recordActivity } from "./activity";
import { cleanupMediaJobs } from "../scripts/media-cleanup.mjs";
import { getPool, transaction } from "./db";
import { HttpError } from "./http";
import { moveGroupEvents } from "./calendar-imports";
import { adoptParked, moveGroupRecipes, removeGroupRecipes } from "./recipe-groups";
import { isUuid } from "./schemas";
import {
  groupSize,
  maxGroups,
  memberColors,
  type GroupContents,
  type GroupSummary,
  type Invite,
  type InvitePreview,
  type Group,
} from "./group-types";
import { avatarUrlSql } from "./users";

// Planner's groups (docs/decisions/0006, 0023, 0030): up to groupSize people with
// one calendar, task lists and recipes. The database, and the API's addresses,
// call a group a space. Someone can be in several (space_members); the one they
// have open, which Planner's pages show, is users.space_id.

// Locking. Every request of Planner's apps locks the rows it depends on,
// always the user's row, then the group's, then the rows themselves, so two requests can't wait on each other:
//
// - Reading and changing a group's calendar and tasks share the locks (FOR SHARE):
//   members of a group work at the same time, and other groups are never in the way.
// - Joining, leaving, opening and creating a group take them alone (FOR UPDATE): the
//   member list, their colors and the owner change, so they wait for the group's
//   other requests to finish, and those wait for them. A member can't leave
//   halfway through a request that assigns them something, and two people can't
//   take the last place or the same color. More than one group (joining from
//   a group of one's own, the calendar feed) are locked in the order of their ids.
// - Nothing upgrades a lock it took FOR SHARE to FOR UPDATE: two members doing
//   so at once would wait on each other for good.
// - A user's rows in space_members only change with their row in users locked.

/**
 * Who asks: a user, in the group they have open, or in `group`, one of theirs: what
 * a page that shows it says (lib/http.ts, `who`), so one left open on a group, or a
 * change that waited offline, is about that group whichever is open by now.
 */
export type Who = string | { id: string; group?: string | null };
export const idOf = (who: Who) => (typeof who === "string" ? who : who.id);

/** Locks the user's row `mode` until the end of the transaction, and returns the group they have open. */
async function lockUser(db: PoolClient, userId: string, mode: "SHARE" | "UPDATE"): Promise<string | null> {
  const { rows } = await db.query(`SELECT space_id FROM users WHERE id = $1 FOR ${mode}`, [userId]);
  if (!rows[0]) throw new HttpError("Please log in again.", 401);
  return rows[0].space_id;
}

/** Whether the user, whose row is locked, is in the group. */
async function isMember(db: PoolClient, userId: string, groupId: string): Promise<boolean> {
  if (!isUuid(groupId)) return false;
  const { rowCount } = await db.query("SELECT 1 FROM space_members WHERE space_id = $1 AND user_id = $2", [
    groupId,
    userId,
  ]);
  return !!rowCount;
}

/** The group and its members; the group's row is locked `mode`. */
async function loadGroup(db: PoolClient, groupId: string, mode: "SHARE" | "UPDATE"): Promise<Group> {
  const { rows } = await db.query(`SELECT id, name, created_by AS "ownerId" FROM spaces WHERE id = $1 FOR ${mode}`, [
    groupId,
  ]);
  const members = await db.query(
    `SELECT u.id, u.username, ${avatarUrlSql("u")} AS "avatarUrl", u.name, m.color,
       CASE WHEN u.id = $2 THEN 'owner' ELSE 'member' END AS role
     FROM space_members m JOIN users u ON u.id = m.user_id WHERE m.space_id = $1 ORDER BY m.joined_at, u.id`,
    [groupId, rows[0].ownerId],
  );
  return { ...rows[0], members: members.rows };
}

/**
 * Runs `fn` with the group `who` asks in, its rows shared-locked for the
 * transaction (see Locking). Without one, or out of it: 403.
 */
export function inGroup<T>(who: Who, fn: (db: PoolClient, group: Group) => Promise<T>): Promise<T> {
  return transaction(async (db) => {
    const userId = idOf(who);
    const open = await lockUser(db, userId, "SHARE");
    const asked = typeof who === "string" ? null : who.group;
    if (asked && !(await isMember(db, userId, asked))) throw new HttpError("You're no longer in this group.", 403);
    const groupId = asked || open;
    if (!groupId) throw new HttpError("Join or create a group first.", 403);
    return fn(db, await loadGroup(db, groupId, "SHARE"));
  });
}

/** Every group of the user, in the caller's transaction, their rows locked through its reads. */
export async function readGroupsInTransaction(db: PoolClient, userId: string): Promise<Group[]> {
  await lockUser(db, userId, "SHARE");
  const { rows } = await db.query<{ id: string }>(
    `SELECT s.id FROM spaces s JOIN space_members m ON m.space_id = s.id WHERE m.user_id = $1
     ORDER BY s.id FOR SHARE OF s`,
    [userId],
  );
  const groups: Group[] = [];
  for (const { id } of rows) groups.push(await loadGroup(db, id, "SHARE"));
  return groups;
}

/** The group the user has open, or null without one; with `id`, that one of theirs, or 404. */
export function readGroup(userId: string, id?: string): Promise<Group | null> {
  return transaction(async (db) => {
    const open = await lockUser(db, userId, "SHARE");
    if (id && !(await isMember(db, userId, id))) throw new HttpError("Group not found.", 404);
    const groupId = id ?? open;
    return groupId ? loadGroup(db, groupId, "SHARE") : null;
  });
}

/** The group a page of `who` shows, while they are in it; null once they aren't, for the page to load again. */
export async function readShownGroup(who: Who): Promise<Group | null> {
  const asked = typeof who === "string" ? null : who.group;
  if (!asked) return readGroup(idOf(who));
  return readGroup(idOf(who), asked).catch((error: unknown) => {
    if (error instanceof HttpError && error.status === 404) return null;
    throw error;
  });
}

/** The user's groups, to choose between, the first joined first. */
export async function listGroups(userId: string): Promise<GroupSummary[]> {
  const { rows } = await getPool().query<GroupSummary>(
    `SELECT s.id, s.name, (SELECT json_agg(json_build_object('id', u.id, 'username', u.username, 'name', u.name,
         'avatarUrl', ${avatarUrlSql("u")}, 'color', m.color) ORDER BY m.joined_at, u.id) FROM space_members m JOIN users u ON u.id = m.user_id WHERE m.space_id = s.id) AS members
     FROM space_members mine JOIN spaces s ON s.id = mine.space_id WHERE mine.user_id = $1 ORDER BY mine.joined_at, s.id`,
    [userId],
  );
  return rows;
}

/** Makes the group the one the user has open (their row is locked FOR UPDATE), or none. */
async function setOpen(db: PoolClient, userId: string, groupId: string | null) {
  await db.query(
    `UPDATE users u SET space_id = $2::uuid, space_color = m.color, space_joined_at = m.joined_at
     FROM (SELECT 1) one LEFT JOIN space_members m ON m.space_id = $2::uuid AND m.user_id = $1 WHERE u.id = $1`,
    [userId, groupId],
  );
}

/** Opens another of the user's groups (404 for any other), on every device from its next page. */
export function openGroup(userId: string, groupId: string): Promise<Group> {
  return transaction(async (db) => {
    await lockUser(db, userId, "UPDATE");
    if (!(await isMember(db, userId, groupId))) throw new HttpError("Group not found.", 404);
    await setOpen(db, userId, groupId);
    return loadGroup(db, groupId, "SHARE");
  });
}

/**
 * What Planner's pages show: the group the user has open, and all of theirs. There
 * is always one: without any, a group of their own is made, so Planner opens on a
 * calendar ready to use, and inviting someone to it is for later. With `asked` (a
 * link's ?group=), that one of theirs is opened first; any other is left aside.
 */
export async function openPlanner(
  userId: string,
  asked?: string | string[],
): Promise<{ group: Group; groups: GroupSummary[] }> {
  if (typeof asked === "string")
    await openGroup(userId, asked).catch((error: unknown) => {
      if (!(error instanceof HttpError && error.status === 404)) throw error;
    });
  const group =
    (await readGroup(userId)) ??
    (await transaction(async (db) => {
      // Made meanwhile, by another page opened at once: that one.
      const open = await lockUser(db, userId, "UPDATE");
      if (open) return loadGroup(db, open, "SHARE");
      const { rows } = await db.query<{ id: string }>(
        "SELECT space_id AS id FROM space_members WHERE user_id = $1 ORDER BY joined_at, space_id LIMIT 1",
        [userId],
      );
      if (!rows[0]) return create(db, userId, null);
      await setOpen(db, userId, rows[0].id);
      return loadGroup(db, rows[0].id, "SHARE");
    }));
  return { group, groups: await listGroups(userId) };
}

const groupFull = () => new HttpError(`This group is full (${groupSize} people).`, 409);

// Adds the user to the group (both rows locked FOR UPDATE), with the first
// color nobody in it has, opens it, and brings their parked recipes into it.
async function addMember(db: PoolClient, userId: string, groupId: string) {
  const { rows } = await db.query<{ color: string }>("SELECT color FROM space_members WHERE space_id = $1", [groupId]);
  const color = memberColors.find((color) => !rows.some((row) => row.color === color.hex));
  if (rows.length >= groupSize || !color) throw groupFull();
  const mine = await db.query("SELECT 1 FROM space_members WHERE user_id = $1", [userId]);
  if (mine.rows.length >= maxGroups)
    throw new HttpError(`You can be in up to ${maxGroups} groups. Leave one first.`, 409);
  await db.query("INSERT INTO space_members (space_id, user_id, color) VALUES ($1, $2, $3)", [
    groupId,
    userId,
    color.hex,
  ]);
  await setOpen(db, userId, groupId);
  await adoptParked(db, userId, groupId);
}

async function create(db: PoolClient, userId: string, name: string | null): Promise<Group> {
  const { rows } = await db.query("INSERT INTO spaces (created_by, name) VALUES ($1, $2) RETURNING id", [userId, name]);
  await addMember(db, userId, rows[0].id);
  return loadGroup(db, rows[0].id, "UPDATE");
}

/** A new group with the user in it, which it opens; the ones they are in stay. */
export function createGroup(userId: string, name: string | null = null): Promise<Group> {
  return transaction(async (db) => {
    await lockUser(db, userId, "UPDATE");
    return create(db, userId, name);
  });
}

/**
 * Gives the group a name, or takes it away (null). Any member can. `was` is the name it
 * had as this one was typed: refused (409) when somebody else changed it since.
 */
export function renameGroup(
  userId: string,
  groupId: string,
  name: string | null,
  was?: { name: string | null },
): Promise<Group> {
  return transaction(async (db) => {
    await lockUser(db, userId, "SHARE");
    if (!(await isMember(db, userId, groupId))) throw new HttpError("Group not found.", 404);
    const group = await loadGroup(db, groupId, "UPDATE");
    // The same name typed by both, or sent twice: there already.
    if (was && group.name !== was.name && group.name !== name)
      throw new HttpError(
        group.name
          ? `Somebody else named the group “${group.name}” meanwhile.`
          : "Somebody else took the group's name away meanwhile.",
        409,
      );
    await db.query("UPDATE spaces SET name = $2 WHERE id = $1", [groupId, name]);
    return { ...group, name };
  });
}

/** How much is in a group. */
async function contentsOf(db: PoolClient, groupId: string): Promise<GroupContents> {
  const { rows } = await db.query<GroupContents>(
    `SELECT (SELECT count(*) FROM events WHERE space_id = $1)::int AS events,
       (SELECT count(*) FROM task_lists WHERE space_id = $1)::int AS lists,
       (SELECT count(*) FROM tasks t JOIN task_lists l ON l.id = t.list_id WHERE l.space_id = $1)::int AS tasks,
       (SELECT count(*) FROM recipes WHERE space_id = $1 AND deleted_at IS NULL)::int AS recipes`,
    [groupId],
  );
  return rows[0];
}
const isEmpty = ({ events, lists, recipes }: GroupContents) => !events && !lists && !recipes;

/** What is in one of the user's groups (404 for any other): what leaving it would take from them. */
export function groupContents(userId: string, groupId: string): Promise<GroupContents> {
  return transaction(async (db) => {
    await lockUser(db, userId, "SHARE");
    if (!(await isMember(db, userId, groupId))) throw new HttpError("Group not found.", 404);
    return contentsOf(db, groupId);
  });
}

/** What the group the user has open could bring into one they join: null unless they are alone in it, with something there. */
export function bringable(userId: string): Promise<GroupContents | null> {
  return transaction(async (db) => {
    const open = await lockUser(db, userId, "SHARE");
    if (!open || (await loadGroup(db, open, "SHARE")).members.length > 1) return null;
    const contents = await contentsOf(db, open);
    return isEmpty(contents) ? null : contents;
  });
}

// Everything of the group the user is alone in goes with them into another, `to`
// (both rows locked): its events, task lists and recipes, with who they are for.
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
 * Joins the group of an invite code, which is then used up, and opens it. The
 * user's other groups stay as they are, but for one they are alone in and have
 * open: with `bring`, what is in it comes along (bringGroup), and it goes; empty
 * and without a name (the one Planner made as it was first opened), it just goes.
 */
export function joinGroup(userId: string, code: string, { bring = false } = {}): Promise<Group> {
  return transaction(async (db) => {
    const open = await lockUser(db, userId, "UPDATE");
    // The groups before the invite, which goes with its group: two people joining each other's don't wait on each other.
    const target = await db.query("SELECT space_id FROM invites WHERE code = $1", [code]);
    await db.query("SELECT 1 FROM spaces WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE", [
      [open, target.rows[0]?.space_id].filter(Boolean),
    ]);
    const { rows } = await db.query(
      "SELECT *, expires_at <= clock_timestamp() AS expired FROM invites WHERE code = $1 FOR UPDATE",
      [code],
    );
    const invite = rows[0];
    if (!invite) throw new HttpError("Invalid invite code. Check the code and try again.");
    if (invite.used) throw new HttpError("This invite code has already been used. Ask for a new one.");
    if (invite.expired) throw new HttpError("This invite code has expired. Ask for a new one.");
    if (await isMember(db, userId, invite.space_id))
      throw new HttpError("You're in this group already. Send the invite to someone else.", 409);
    let closing: string | null = null;
    if (open) {
      const own = await loadGroup(db, open, "UPDATE");
      if (own.members.length === 1 && (bring || (own.name === null && isEmpty(await contentsOf(db, open)))))
        closing = open;
    }
    // Before the user joins: it makes room for the new one (maxGroups).
    if (closing) await db.query("DELETE FROM space_members WHERE space_id = $1", [closing]);
    await addMember(db, userId, invite.space_id);
    if (closing) {
      await bringGroup(db, closing, invite.space_id);
      await db.query("DELETE FROM spaces WHERE id = $1", [closing]);
    }
    await db.query("UPDATE invites SET used = true WHERE id = $1", [invite.id]);
    await recordActivity(db, { userId, groupId: invite.space_id, kind: "joined" });
    return loadGroup(db, invite.space_id, "UPDATE");
  });
}

/**
 * What an invite link's page shows before joining: who sent it, and whether it
 * still works. Null for a code nobody made.
 */
export async function previewInvite(code: string): Promise<InvitePreview | null> {
  const { rows } = await getPool().query(
    `SELECT i.space_id AS "groupId", s.name AS "groupName", u.name, u.username, i.used,
       (SELECT color FROM space_members m WHERE m.space_id = i.space_id AND m.user_id = u.id) AS color,
       i.expires_at <= clock_timestamp() AS expired,
       (SELECT count(*) FROM space_members m WHERE m.space_id = i.space_id)::int AS members
     FROM invites i JOIN spaces s ON s.id = i.space_id LEFT JOIN users u ON u.id = i.created_by WHERE i.code = $1`,
    [code],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    groupId: row.groupId,
    name: row.groupName,
    from: row.username ? { name: row.name, username: row.username, color: row.color } : null,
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
export function createInvite(userId: string, groupId: string): Promise<Invite> {
  return transaction(async (db) => {
    await lockUser(db, userId, "SHARE");
    // Another group's (or none): 404, whether or not the user has a group.
    if (!(await isMember(db, userId, groupId))) throw new HttpError("Group not found.", 404);
    if ((await loadGroup(db, groupId, "SHARE")).members.length >= groupSize) throw groupFull();
    for (;;) {
      const code = Array.from({ length: 8 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join("");
      const result = await db.query(
        `INSERT INTO invites (space_id, code, expires_at, created_by)
         VALUES ($1, $2, clock_timestamp() + interval '24 hours', $3)
         ON CONFLICT (code) DO NOTHING RETURNING code, expires_at AS "expiresAt"`,
        [groupId, code, userId],
      );
      if (result.rows[0]) return result.rows[0];
    }
  });
}

// Leaves the group, with the user's and the group's rows locked: their
// assignments there go, the group goes with its last member (its recipes
// too, their photos' files queued for removal: true when there
// are some), and otherwise an owner hands it on to the member who joined first,
// and the group's outstanding invites stop working, whoever made them. What
// they added stays the group's, but the calendars they followed by link. The one they have open is then another of theirs, if any.
async function leave(db: PoolClient, userId: string, group: Group): Promise<boolean> {
  await db.query(
    "DELETE FROM task_assignees WHERE user_id = $1 AND task_id IN (SELECT t.id FROM tasks t JOIN task_lists l ON l.id = t.list_id WHERE l.space_id = $2)",
    [userId, group.id],
  );
  await db.query(
    "DELETE FROM event_assignees WHERE user_id = $1 AND event_id IN (SELECT id FROM events WHERE space_id = $2)",
    [userId, group.id],
  );
  // A link they followed can be a secret of theirs (their own calendar, say): it doesn't stay with the others.
  await db.query("DELETE FROM followed_calendars WHERE space_id = $1 AND created_by = $2 AND kind = 'link'", [
    group.id,
    userId,
  ]);
  await db.query("DELETE FROM space_members WHERE space_id = $1 AND user_id = $2", [group.id, userId]);
  const { rows } = await db.query<{ open: string | null; other: string | null }>(
    `SELECT space_id AS open, (SELECT m.space_id FROM space_members m WHERE m.user_id = u.id
       ORDER BY m.joined_at, m.space_id LIMIT 1) AS other FROM users u WHERE id = $1`,
    [userId],
  );
  if (rows[0].open === group.id) await setOpen(db, userId, rows[0].other);
  const next = group.members.find((member) => member.id !== userId);
  if (!next) {
    // Before the group: its recipes would only lose their space_id with it (029_couples_groups.sql).
    const photos = await removeGroupRecipes(db, group.id);
    await db.query("DELETE FROM spaces WHERE id = $1", [group.id]);
    return photos;
  }
  if (group.ownerId === userId) {
    await db.query("UPDATE spaces SET created_by = $2 WHERE id = $1", [group.id, next.id]);
  }
  // Whoever has a code from before (the one leaving, say) can't come in with it: those who stay invite anew.
  await db.query("DELETE FROM invites WHERE space_id = $1 AND NOT used", [group.id]);
  await recordActivity(db, { userId, groupId: group.id, kind: "left" });
  return false;
}

/** Leaves the group `groupId` (404 unless the user is in it). */
export async function leaveGroup(userId: string, groupId: string): Promise<null> {
  const photos = await transaction(async (db) => {
    await lockUser(db, userId, "UPDATE");
    if (!(await isMember(db, userId, groupId))) throw new HttpError("Group not found.", 404);
    return leave(db, userId, await loadGroup(db, groupId, "UPDATE"));
  });
  // Files can't be in the transaction: a failure leaves the job, to be retried (lib/account-deletion.ts).
  if (photos)
    await cleanupMediaJobs(getPool()).catch(() => console.error("Media cleanup deferred; retry pending jobs."));
  return null;
}

/** Leaves every group of the user, in the caller's transaction. */
export async function leaveGroupsInTransaction(db: PoolClient, userId: string): Promise<void> {
  await lockUser(db, userId, "UPDATE");
  const { rows } = await db.query<{ id: string }>(
    "SELECT space_id AS id FROM space_members WHERE user_id = $1 ORDER BY space_id",
    [userId],
  );
  for (const { id } of rows) await leave(db, userId, await loadGroup(db, id, "UPDATE"));
}
