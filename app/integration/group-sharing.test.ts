import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { deleteAccountData } from "../lib/account-deletion";
import { getPool } from "../lib/db";
import { HttpError } from "../lib/http";
import { canSeePhoto, createRecipe, listRecipes, readRecipe, updateRecipe } from "../lib/recipes";
import { createInvite, createGroup, joinGroup, leaveGroup, listGroups, previewInvite } from "../lib/groups";
import { groupSize } from "../lib/group-types";
import { cleanupMediaJobs } from "../scripts/media-cleanup.mjs";
import { assertTestIsolation } from "../e2e/isolation";

// Planner's groups (docs/decisions/0023, 0030): their recipes are
// the group's: merged in on creating it, or on joining when they are brought
// along, shared by its people, kept when one leaves, gone with the last.

assertTestIsolation();
afterAll(() => getPool().end());

async function person() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}

/** Two people in one group: the one who made it, and their partner. */
async function groupOfTwo() {
  const owner = await person();
  const partner = await person();
  const group = await createGroup(owner);
  await joinGroup(partner, (await createInvite(owner, group.id)).code);
  return { owner, partner, groupId: group.id };
}

const recipe = (title: string) => ({
  title,
  servings: 2,
  ingredients: ["1 egg"],
  steps: [],
  notes: "",
  sourceUrl: null,
  tags: [],
});

/** A recipe kept outside a group, as before groups had them. */
async function parked(userId: string, title: string) {
  const id = randomUUID();
  await getPool().query("INSERT INTO recipes (id, user_id, title) VALUES ($1, $2, $3)", [id, userId, title]);
  return id;
}

async function photoOf(recipeId: string) {
  const id = randomUUID();
  await getPool().query(
    "INSERT INTO recipe_photos (id, recipe_id, position, width, height) VALUES ($1, $2, 0, 10, 10)",
    [id, recipeId],
  );
  const dir = process.env.RECIPE_PHOTO_DIR!;
  await mkdir(dir, { recursive: true });
  const files = [path.join(dir, `${id}.webp`), path.join(dir, `${id}-thumb.webp`)];
  for (const file of files) await writeFile(file, "photo");
  return { id, files };
}

const exists = (file: string) =>
  stat(file).then(
    () => true,
    () => false,
  );

const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof HttpError ? { status: error.status, message: error.message } : error),
  );

it("a group is ten people: one more is refused, and so is a new invite; an open one says it's full", async () => {
  const owner = await person();
  const group = await createGroup(owner);
  for (let i = 0; i < groupSize - 2; i++) await joinGroup(await person(), (await createInvite(owner, group.id)).code);
  const first = await createInvite(owner, group.id);
  const second = await createInvite(owner, group.id);
  expect((await previewInvite(second.code))?.state).toBe("open");
  const { members } = await joinGroup(await person(), first.code);
  // Each with a color of their own.
  expect(new Set(members.map((member) => member.color)).size).toBe(groupSize);

  expect((await previewInvite(second.code))?.state).toBe("full");
  const full = { status: 409, message: "This group is full (10 people)." };
  expect(await refusal(joinGroup(await person(), second.code))).toEqual(full);
  expect(await refusal(createInvite(owner, group.id))).toEqual(full);
  // The code is still unused: the refused join took nothing.
  expect((await getPool().query("SELECT used FROM invites WHERE code = $1", [second.code])).rows[0].used).toBe(false);
});

for (const how of ["leaving", "deleting their account"] as const)
  it(`${how} takes the group's spare invites with it: only a new one lets someone in`, async () => {
    const owner = await person();
    const partner = await person();
    const group = await createGroup(owner);
    const used = await createInvite(owner, group.id);
    const spare = await createInvite(owner, group.id);
    await joinGroup(partner, used.code);

    if (how === "leaving") await leaveGroup(partner, group.id);
    else await deleteAccountData(partner);

    const someone = how === "leaving" ? partner : await person();
    for (const { code } of [used, spare])
      expect(await refusal(joinGroup(someone, code))).toMatchObject({ status: 400 });
    expect(await previewInvite(spare.code)).toBeNull();
    expect((await getPool().query("SELECT space_id FROM users WHERE id = $1", [someone])).rows[0].space_id).toBeNull();
    // The one who stayed can invite again, the same person too.
    expect((await joinGroup(someone, (await createInvite(owner, group.id)).code)).id).toBe(group.id);
  });

it("someone alone in a group can bring everything in it into the one they join; with others in it, nothing comes", async () => {
  const owner = await person();
  const joiner = await person();
  const theirs = await createGroup(owner);
  const mine = await createGroup(joiner);
  const add = async (groupId: string, name: string, source: string | null) => {
    const event = await getPool().query(
      `INSERT INTO events (space_id, title, starts_at, ends_at, is_group, source_id)
       VALUES ($1, $2, now(), now() + interval '1 hour', false, $3) RETURNING id`,
      [groupId, name, source],
    );
    const list = await getPool().query(
      "INSERT INTO task_lists (space_id, name, position) VALUES ($1, $2, 0) RETURNING id",
      [groupId, name],
    );
    await getPool().query("INSERT INTO tasks (list_id, title, position) VALUES ($1, $2, 0)", [list.rows[0].id, name]);
    await getPool().query("INSERT INTO calendar_imports (space_id, source, created_by) VALUES ($1, 'benfica', NULL)", [
      groupId,
    ]);
    return event.rows[0].id as string;
  };
  await add(theirs.id, "Theirs", "benfica:1");
  const dinner = await add(mine.id, "Mine", null);
  await getPool().query("INSERT INTO event_assignees (event_id, user_id) VALUES ($1, $2)", [dinner, joiner]);
  // The same game, followed by both.
  await getPool().query(
    `INSERT INTO events (space_id, title, starts_at, ends_at, is_group, source_id)
     VALUES ($1, 'Game', now(), now() + interval '2 hours', true, 'benfica:1')`,
    [mine.id],
  );
  const soup = await createRecipe(joiner, { ...recipe("My soup"), id: randomUUID() });
  const photo = await photoOf(soup.id);

  const own = await createInvite(joiner, mine.id);
  expect(await refusal(joinGroup(joiner, own.code))).toMatchObject({ status: 409 });
  const invite = await createInvite(owner, theirs.id);
  const joined = await joinGroup(joiner, invite.code, { bring: true });
  expect(joined.id).toBe(theirs.id);
  expect(joined.members.map((member) => member.id)).toEqual([owner, joiner]);

  const titles = async (sql: string) => (await getPool().query(sql, [theirs.id])).rows.map((row) => row.title);
  expect(await titles("SELECT title FROM events WHERE space_id = $1 ORDER BY title")).toEqual(["Mine", "Theirs"]);
  expect(await titles("SELECT name AS title FROM task_lists WHERE space_id = $1 ORDER BY position")).toEqual([
    "Theirs",
    "Mine",
  ]);
  expect(
    await titles("SELECT t.title FROM tasks t JOIN task_lists l ON l.id = t.list_id WHERE l.space_id = $1 ORDER BY 1"),
  ).toEqual(["Mine", "Theirs"]);
  expect((await listRecipes(owner)).map((r) => r.title)).toEqual(["My soup"]);
  expect(await canSeePhoto(owner, photo.id)).toBe(true);
  expect(await exists(photo.files[0])).toBe(true);
  const assigned = await getPool().query("SELECT user_id FROM event_assignees WHERE event_id = $1", [dinner]);
  expect(assigned.rows).toEqual([{ user_id: joiner }]);
  expect((await getPool().query("SELECT 1 FROM spaces WHERE id = $1", [mine.id])).rowCount).toBe(0);
  expect(await previewInvite(own.code)).toBeNull();

  // Now with someone else in it: it isn't theirs alone to bring.
  const third = await person();
  const other = await createGroup(third);
  await joinGroup(joiner, (await createInvite(third, other.id)).code, { bring: true });
  expect(await titles("SELECT title FROM events WHERE space_id = $1 ORDER BY title")).toEqual(["Mine", "Theirs"]);
  expect((await listGroups(joiner)).map((group) => group.id)).toEqual([theirs.id, other.id]);
});

it("two people joining each other's groups at once end up in one, with neither waiting on the other", async () => {
  const [a, b] = [await person(), await person()];
  const [groupA, groupB] = [await createGroup(a), await createGroup(b)];
  const [toA, toB] = [await createInvite(a, groupA.id), await createInvite(b, groupB.id)];
  const results = await Promise.allSettled([joinGroup(a, toB.code), joinGroup(b, toA.code)]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  for (const result of results) if (result.status === "rejected") expect(result.reason).toBeInstanceOf(HttpError);
  const { rows } = await getPool().query("SELECT DISTINCT space_id FROM users WHERE id = ANY($1::uuid[])", [[a, b]]);
  expect(rows).toHaveLength(1);
});

it("recipes kept outside a group come into it on creating and on joining", async () => {
  const owner = await person();
  const partner = await person();
  const mine = await parked(owner, "Owner's soup");
  const theirs = await parked(partner, "Partner's cake");

  const group = await createGroup(owner);
  expect((await listRecipes(owner)).map((r) => r.id)).toEqual([mine]);
  await joinGroup(partner, (await createInvite(owner, group.id)).code);

  for (const who of [owner, partner]) {
    expect(new Set((await listRecipes(who)).map((r) => r.id))).toEqual(new Set([mine, theirs]));
  }
  const { rows } = await getPool().query(
    "SELECT count(*)::int AS n FROM recipes WHERE space_id IS NULL AND user_id = ANY($1)",
    [[owner, partner]],
  );
  expect(rows[0].n).toBe(0);
});

it("both see and change the group's recipes and photos; nobody else does", async () => {
  const { owner, partner } = await groupOfTwo();
  const made = await createRecipe(owner, recipe("Pasta"));
  // The partner changes it, and it's changed for both.
  await updateRecipe(partner, made.id, { title: "Pasta al limone" });
  expect((await readRecipe(owner, made.id)).title).toBe("Pasta al limone");

  const photo = await photoOf(made.id);
  expect(await canSeePhoto(owner, photo.id)).toBe(true);
  expect(await canSeePhoto(partner, photo.id)).toBe(true);

  // Someone in another group: as if it didn't exist. Someone in none: Recipes needs a group.
  const other = await groupOfTwo();
  expect(await canSeePhoto(other.owner, photo.id)).toBe(false);
  expect(await refusal(readRecipe(other.owner, made.id))).toEqual({ status: 404, message: "Recipe not found." });
  expect(await listRecipes(other.owner)).toEqual([]);
  const alone = await person();
  expect(await canSeePhoto(alone, photo.id)).toBe(false);
  expect(await refusal(listRecipes(alone))).toEqual({ status: 403, message: "Join or create a group first." });
  // Creating with the group's id from another group is refused, not a copy.
  expect(await refusal(createRecipe(other.owner, { ...recipe("Copy"), id: made.id }))).toMatchObject({ status: 409 });
});

it("leaving keeps the recipes with the group; the last one out deletes them, and their photos' files, not their picture", async () => {
  const { owner, partner, groupId } = await groupOfTwo();
  const made = await createRecipe(partner, recipe("Partner's"));
  const photo = await photoOf(made.id);

  await leaveGroup(partner, groupId);
  expect((await listRecipes(owner)).map((r) => r.id)).toEqual([made.id]);
  expect(await canSeePhoto(partner, photo.id)).toBe(false);
  expect(await refusal(listRecipes(partner))).toMatchObject({ status: 403 });

  const avatars = process.env.AVATAR_DIR!;
  await mkdir(avatars, { recursive: true });
  const avatar = path.join(avatars, `${owner}.webp`);
  await writeFile(avatar, "avatar");
  await leaveGroup(owner, groupId);

  expect((await getPool().query("SELECT 1 FROM spaces WHERE id = $1", [groupId])).rowCount).toBe(0);
  expect((await getPool().query("SELECT 1 FROM recipes WHERE id = $1", [made.id])).rowCount).toBe(0);
  // Its job (no user) ran with the leave: the photos are gone, the leaver's picture isn't.
  expect(await cleanupMediaJobs(getPool())).toBe(0);
  for (const file of photo.files) expect(await exists(file)).toBe(false);
  expect(await readFile(avatar, "utf8")).toBe("avatar");
});

it("deleting an account deletes what it kept outside a group; a partner's deletion leaves the group's recipes", async () => {
  const alone = await person();
  const kept = await parked(alone, "Kept alone");
  const photo = await photoOf(kept);
  await deleteAccountData(alone);
  expect((await getPool().query("SELECT 1 FROM recipes WHERE id = $1", [kept])).rowCount).toBe(0);
  for (const file of photo.files) expect(await exists(file)).toBe(false);

  const { owner, partner } = await groupOfTwo();
  const made = await createRecipe(partner, recipe("Stays"));
  await deleteAccountData(partner);
  expect((await listRecipes(owner)).map((r) => r.title)).toEqual(["Stays"]);
  expect((await getPool().query("SELECT user_id FROM recipes WHERE id = $1", [made.id])).rows[0].user_id).toBeNull();
});

it("033 deletes the recipes and lines with neither a group nor a user, and queues their photos' files", async () => {
  const owner = await person();
  const mine = await parked(owner, "Parked");
  await getPool().query("INSERT INTO shopping_items (user_id, text, position) VALUES ($1, 'parked line', 0)", [owner]);
  const { partner } = await groupOfTwo();
  const groups = await createRecipe(partner, recipe("The group's"));
  // Without the one who added it, it is still the group's.
  await deleteAccountData(partner);
  const migration = await readFile(
    new URL("../../db/migrations/033_recipes_without_owner.sql", import.meta.url),
    "utf8",
  );
  const db = await getPool().connect();
  // In a transaction, rolled back after: the other files' rows stay as they are.
  try {
    await db.query("BEGIN");
    // What an image from before 029 left behind: nobody's.
    const orphan = randomUUID();
    const photo = randomUUID();
    await db.query("INSERT INTO recipes (id, title) VALUES ($1, 'Nobody''s')", [orphan]);
    await db.query("INSERT INTO recipe_photos (id, recipe_id, position, width, height) VALUES ($1, $2, 0, 10, 10)", [
      photo,
      orphan,
    ]);
    await db.query("INSERT INTO shopping_items (text, position) VALUES ('nobody''s line', 0)");
    await db.query(migration);

    const count = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rowCount;
    expect(await count("SELECT 1 FROM recipes WHERE id = $1", [orphan])).toBe(0);
    expect(await count("SELECT 1 FROM recipe_photos WHERE id = $1", [photo])).toBe(0);
    expect(await count("SELECT 1 FROM shopping_items WHERE text = 'nobody''s line'")).toBe(0);
    expect(await count("SELECT 1 FROM media_cleanup_jobs WHERE user_id IS NULL AND $1 = ANY(photo_ids)", [photo])).toBe(
      1,
    );
    expect(await count("SELECT 1 FROM recipes WHERE id = ANY($1)", [[mine, groups.id]])).toBe(2);
    expect(await count("SELECT 1 FROM shopping_items WHERE user_id = $1", [owner])).toBe(1);
  } finally {
    await db.query("ROLLBACK");
    db.release();
  }
});
