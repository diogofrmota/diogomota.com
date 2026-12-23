import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { z } from "zod";
import { recordActivity } from "./activity";
import { cleanupMediaJobs } from "../scripts/media-cleanup.mjs";
import { getPool, query } from "./db";
import { HttpError } from "./http";
import { conflictText, mergeRecipe } from "./recipe-merge";
import { removePhotoFiles, savePhotoFiles, type ProcessedPhoto } from "./recipe-photos";
import { binDays, recipeLimits, type BinnedRecipe, type Recipe } from "./recipe-types";
import { isUuid, type recipeCreate, type recipePatch } from "./schemas";
import { idOf, inGroup, type Who } from "./groups";

// The Recipes app's data: the recipes of the user's group (Planner,
// docs/decisions/0023), and their photos, which all of its people see
// and change. Every query is by the group, inside its locks
// (inGroup), and another group's recipe answers 404 as one that doesn't exist;
// without a group, Recipes answers 403, as Calendar and Tasks do. user_id is
// who added a recipe. Clients may choose the ids of what they create
// (recipeCreate), so they can keep working with it before the
// response arrives, offline too; creating it again with the same id (a change
// sent twice) answers with what is there.
//
// A deleted one is in the group's bin (deleted_at) for binDays, its photos with
// it: to everything but the bin it doesn't exist.

const recipeColumns = `r.id, r.title, r.servings, r.ingredients, r.steps, r.notes, r.source_url AS "sourceUrl",
  r.tags, r.created_at AS "createdAt", r.updated_at AS "updatedAt",
  coalesce((SELECT json_agg(json_build_object('id', p.id, 'width', p.width, 'height', p.height)
             ORDER BY p.position, p.created_at)
           FROM recipe_photos p WHERE p.recipe_id = r.id), '[]'::json) AS photos`;

const notFound = () => new HttpError("Recipe not found.", 404);

/** The group's recipes, the newest first. */
export function listRecipes(who: Who): Promise<Recipe[]> {
  return inGroup(who, async (db, { id: groupId }) => {
    const { rows } = await db.query<Recipe>(
      `SELECT ${recipeColumns} FROM recipes r WHERE r.space_id = $1 AND r.deleted_at IS NULL ORDER BY r.created_at DESC, r.id`,
      [groupId],
    );
    return rows;
  });
}

/** One of the group's recipes, in the caller's transaction; 404 for any other id. */
async function readIn(db: PoolClient, groupId: string, id: string): Promise<Recipe> {
  if (!isUuid(id)) throw notFound();
  const { rows } = await db.query<Recipe>(
    `SELECT ${recipeColumns} FROM recipes r WHERE r.id = $1 AND r.space_id = $2 AND r.deleted_at IS NULL`,
    [id, groupId],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

/** One of the group's recipes; 404 for any other id. */
export async function readRecipe(who: Who, id: string): Promise<Recipe> {
  if (!isUuid(id)) throw notFound();
  return inGroup(who, (db, { id: groupId }) => readIn(db, groupId, id));
}

/**
 * Until the end of the transaction, no one else in the group adds a recipe or a
 * photo: so two at once can't both take the last place. Not the group's row, which
 * is locked for sharing by now (lib/groups.ts, Locking).
 */
const lockRoom = (db: PoolClient, groupId: string) =>
  db.query("SELECT pg_advisory_xact_lock(hashtextextended('recipes:' || $1, 0))", [groupId]);

export async function createRecipe(who: Who, input: z.output<typeof recipeCreate>): Promise<Recipe> {
  const id = input.id ?? randomUUID();
  return inGroup(who, async (db, { id: groupId }) => {
    await lockRoom(db, groupId);
    const { rowCount } = await db.query(
      `INSERT INTO recipes (id, user_id, space_id, title, servings, ingredients, steps, notes, source_url, tags)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO NOTHING`,
      [
        id,
        idOf(who),
        groupId,
        input.title,
        input.servings,
        input.ingredients,
        input.steps,
        input.notes,
        input.sourceUrl,
        input.tags,
      ],
    );
    if (rowCount) {
      const { rows } = await db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM recipes WHERE space_id = $1",
        [groupId],
      );
      // The one just added goes with the refusal.
      if (rows[0].count > recipeLimits.groupRecipes)
        throw new HttpError(
          `Your group has ${recipeLimits.groupRecipes.toLocaleString("en")} recipes, the most it can keep. Delete some for good, from the bin, to add more.`,
          409,
        );
      await recordActivity(db, {
        userId: idOf(who),
        groupId,
        kind: "recipe-added",
        key: `recipe:${id}`,
        data: { title: input.title },
      });
    }
    // Already there (sent twice): answered with what is there. Another group's id: refused.
    return readIn(db, groupId, id).catch((error) => {
      throw error instanceof HttpError ? new HttpError("Could not save the recipe. Try again.", 409) : error;
    });
  });
}

type Patch = z.output<typeof recipePatch>;
const patchColumns: Record<Exclude<keyof Patch, "was">, string> = {
  title: "title",
  servings: "servings",
  ingredients: "ingredients",
  steps: "steps",
  notes: "notes",
  sourceUrl: "source_url",
  tags: "tags",
};

/**
 * Changes the fields given, and its updated_at. What someone else changed since the
 * change was made (`was`) is kept beside it; when both can't be, nothing is changed (409).
 */
export async function updateRecipe(who: Who, id: string, { was = {}, ...patch }: Patch): Promise<Recipe> {
  if (!isUuid(id)) throw notFound();
  return inGroup(who, async (db, { id: groupId }) => {
    // Locked before it is read, so two changes at once are made one on the other.
    const { rows } = await db.query<{ binned: boolean }>(
      "SELECT deleted_at IS NOT NULL AS binned FROM recipes WHERE id = $1 AND space_id = $2 FOR UPDATE",
      [id, groupId],
    );
    if (rows[0]?.binned)
      throw new HttpError("This recipe has been deleted. Restore it from the bin to change it.", 404);
    const now = await readIn(db, groupId, id);
    const { fields: merged, conflicts } = mergeRecipe(now, was, patch);
    if (conflicts.length) throw new HttpError(conflictText(conflicts), 409);
    if ((merged.ingredients?.length ?? 0) > recipeLimits.ingredients)
      throw new HttpError(`A recipe can have up to ${recipeLimits.ingredients} ingredients.`, 409);
    if ((merged.steps?.length ?? 0) > recipeLimits.steps)
      throw new HttpError(`A recipe can have up to ${recipeLimits.steps} steps.`, 409);
    if ((merged.tags?.length ?? 0) > recipeLimits.tags)
      throw new HttpError(`A recipe can have up to ${recipeLimits.tags} tags.`, 409);
    if ((merged.notes?.length ?? 0) > recipeLimits.notes)
      throw new HttpError("Notes must be at most 10,000 characters.", 409);
    const fields = Object.entries(merged) as [keyof typeof patchColumns, unknown][];
    if (fields.length) {
      const sets = fields.map(([key], i) => `${patchColumns[key]} = $${i + 3}`);
      sets.push("updated_at = now()");
      const { rowCount } = await db.query(`UPDATE recipes SET ${sets.join(", ")} WHERE id = $1 AND space_id = $2`, [
        id,
        groupId,
        ...fields.map(([, value]) => value),
      ]);
      if (!rowCount) throw notFound();
    }
    const recipe = await readIn(db, groupId, id);
    if (fields.length)
      await recordActivity(db, {
        userId: idOf(who),
        groupId,
        kind: "recipe-changed",
        key: `recipe:${id}`,
        data: { title: recipe.title },
      });
    return recipe;
  });
}

/** Deletes a recipe: into the bin, for binDays. */
export async function deleteRecipe(who: Who, id: string): Promise<null> {
  if (!isUuid(id)) throw notFound();
  return inGroup(who, async (db, { id: groupId }) => {
    const { rows } = await db.query<{ title: string }>(
      `UPDATE recipes SET deleted_at = now() WHERE id = $1 AND space_id = $2 AND deleted_at IS NULL RETURNING title`,
      [id, groupId],
    );
    if (!rows[0]) throw notFound();
    await recordActivity(db, {
      userId: idOf(who),
      groupId,
      kind: "recipe-deleted",
      key: `recipe:${id}`,
      data: { title: rows[0].title },
    });
    return null;
  });
}

// --- The bin ----------------------------------------------------------------------

/** The group's deleted recipes that can still be put back, the last deleted first. */
export function listBin(who: Who): Promise<BinnedRecipe[]> {
  return inGroup(who, async (db, { id: groupId }) => {
    const { rows } = await db.query<BinnedRecipe>(
      `SELECT r.id, r.title, r.deleted_at AS "deletedAt",
         (SELECT count(*) FROM recipe_photos p WHERE p.recipe_id = r.id)::int AS photos
       FROM recipes r WHERE r.space_id = $1 AND r.deleted_at > now() - make_interval(days => $2)
       ORDER BY r.deleted_at DESC, r.id`,
      [groupId, binDays],
    );
    return rows;
  });
}

/** Puts a recipe back from the bin; one that isn't in it is answered as it is. */
export async function restoreRecipe(who: Who, id: string): Promise<Recipe> {
  if (!isUuid(id)) throw notFound();
  return inGroup(who, async (db, { id: groupId }) => {
    const { rowCount } = await db.query(
      "UPDATE recipes SET deleted_at = NULL WHERE id = $1 AND space_id = $2 AND deleted_at IS NOT NULL",
      [id, groupId],
    );
    const recipe = await readIn(db, groupId, id);
    if (rowCount)
      await recordActivity(db, {
        userId: idOf(who),
        groupId,
        kind: "recipe-restored",
        key: `recipe:${id}`,
        data: { title: recipe.title },
      });
    return recipe;
  });
}

// Deletes recipes for good, in one statement: their photos' rows go with them, and
// the files are queued for scripts/media-cleanup.mjs, as a deleted group's are
// (lib/recipe-groups.ts). `which` is a constant, never user input.
const deleteForGood = (
  which: string,
) => `WITH gone AS (DELETE FROM recipes WHERE deleted_at IS NOT NULL AND ${which} RETURNING id),
     jobs AS (INSERT INTO media_cleanup_jobs (user_id, photo_ids)
       SELECT NULL, array_agg(p.id) FROM recipe_photos p JOIN gone ON gone.id = p.recipe_id HAVING count(*) > 0)
   SELECT count(*)::int AS gone FROM gone`;
const cleanUp = () =>
  cleanupMediaJobs(getPool()).catch(() => console.error("Media cleanup deferred; retry pending jobs."));

/** Deletes a recipe of the bin for good, now. One that isn't there is a 404. */
export async function deleteFromBin(who: Who, id: string): Promise<null> {
  if (!isUuid(id)) throw notFound();
  await inGroup(who, async (db, { id: groupId }) => {
    const { rows } = await db.query<{ gone: number }>(deleteForGood("id = $1 AND space_id = $2"), [id, groupId]);
    if (!rows[0].gone) throw notFound();
  });
  await cleanUp();
  return null;
}

/** Deletes for good what has been in a bin for binDays: every hour (lib/expired-logins.ts). Returns how many went. */
export async function emptyOldBins(): Promise<number> {
  const { rows } = await query<{ gone: number }>(deleteForGood("deleted_at <= now() - make_interval(days => $1)"), [
    binDays,
  ]);
  if (rows[0].gone) await cleanUp();
  return rows[0].gone;
}

// --- Photos ---------------------------------------------------------------------

/** Refuses a photo there is no room for: the recipe isn't the group's, or it or the group has all it can. */
async function photoRoom(db: PoolClient, groupId: string, recipeId: string): Promise<void> {
  const { rows } = await db.query<{ count: number; group: number }>(
    `SELECT (SELECT count(*) FROM recipe_photos WHERE recipe_id = r.id)::int AS count,
       (SELECT count(*) FROM recipe_photos p JOIN recipes g ON g.id = p.recipe_id WHERE g.space_id = r.space_id)::int AS group
     FROM recipes r WHERE r.id = $1 AND r.space_id = $2 AND r.deleted_at IS NULL`,
    [recipeId, groupId],
  );
  if (!rows[0]) throw notFound();
  if (rows[0].count >= recipeLimits.photos)
    throw new HttpError(`A recipe can have up to ${recipeLimits.photos} photos.`, 409);
  if (rows[0].group >= recipeLimits.groupPhotos)
    throw new HttpError(
      `Your group has ${recipeLimits.groupPhotos.toLocaleString("en")} photos in its recipes, the most it can keep. Remove some, or delete recipes for good from the bin, to add more.`,
      409,
    );
}

/** Refuses before the work of making a photo small (addPhoto looks again). */
export async function checkPhotoRoom(who: Who, recipeId: string): Promise<void> {
  if (!isUuid(recipeId)) throw notFound();
  await inGroup(who, (db, { id: groupId }) => photoRoom(db, groupId, recipeId));
}

/** Adds a processed photo to the end of a recipe's photos (the cover, for its first), and returns the recipe. */
export async function addPhoto(who: Who, recipeId: string, photo: ProcessedPhoto): Promise<Recipe> {
  const id = randomUUID();
  await savePhotoFiles(id, photo);
  try {
    return await inGroup(who, async (db, { id: groupId }) => {
      // One at a time in the group, and the recipe can't be deleted meanwhile.
      await lockRoom(db, groupId);
      await db.query("SELECT 1 FROM recipes WHERE id = $1 AND space_id = $2 FOR UPDATE", [recipeId, groupId]);
      await photoRoom(db, groupId, recipeId);
      const { rows } = await db.query<{ next: number }>(
        "SELECT coalesce(max(position) + 1, 0) AS next FROM recipe_photos WHERE recipe_id = $1",
        [recipeId],
      );
      await db.query("INSERT INTO recipe_photos (id, recipe_id, position, width, height) VALUES ($1, $2, $3, $4, $5)", [
        id,
        recipeId,
        rows[0].next,
        photo.width,
        photo.height,
      ]);
      return readIn(db, groupId, recipeId);
    });
  } catch (error) {
    await removePhotoFiles([id]);
    throw error;
  }
}

const photoNotFound = () => new HttpError("Photo not found.", 404);

/** Whether a photo is on a recipe of one of the user's groups: only its people see it. */
export async function canSeePhoto(userId: string, photoId: string): Promise<boolean> {
  if (!isUuid(photoId)) return false;
  const { rows } = await query(
    `SELECT 1 FROM recipe_photos p JOIN recipes r ON r.id = p.recipe_id JOIN space_members m ON m.space_id = r.space_id
     WHERE p.id = $1 AND m.user_id = $2 AND r.deleted_at IS NULL`,
    [photoId, userId],
  );
  return rows.length > 0;
}

/** Deletes a photo of one of the group's recipes, and its files once that is done; returns the recipe. */
export async function removePhoto(who: Who, photoId: string): Promise<Recipe> {
  if (!isUuid(photoId)) throw photoNotFound();
  const recipe = await inGroup(who, async (db, { id: groupId }) => {
    const { rows } = await db.query<{ recipeId: string }>(
      `DELETE FROM recipe_photos p USING recipes r
       WHERE p.id = $1 AND r.id = p.recipe_id AND r.space_id = $2 AND r.deleted_at IS NULL RETURNING p.recipe_id AS "recipeId"`,
      [photoId, groupId],
    );
    if (!rows[0]) throw photoNotFound();
    return readIn(db, groupId, rows[0].recipeId);
  });
  await removePhotoFiles([photoId]);
  return recipe;
}

/** Makes a photo its recipe's cover (the first); returns the recipe. */
export async function makeCover(who: Who, photoId: string): Promise<Recipe> {
  if (!isUuid(photoId)) throw photoNotFound();
  return inGroup(who, async (db, { id: groupId }) => {
    const { rows } = await db.query<{ recipeId: string }>(
      `UPDATE recipe_photos p
       SET position = (SELECT min(position) - 1 FROM recipe_photos WHERE recipe_id = p.recipe_id)
       FROM recipes r
       WHERE p.id = $1 AND r.id = p.recipe_id AND r.space_id = $2 AND r.deleted_at IS NULL RETURNING p.recipe_id AS "recipeId"`,
      [photoId, groupId],
    );
    if (!rows[0]) throw photoNotFound();
    return readIn(db, groupId, rows[0].recipeId);
  });
}

/**
 * The recipes of a user's data export, in the caller's
 * transaction: their group's, or without one, the ones they kept on their own. With
 * what is in the bin (deletedAt), which is kept too.
 */
export async function exportRecipes(
  db: PoolClient,
  userId: string,
  groupId: string | null,
): Promise<(Recipe & { deletedAt: Date | null })[]> {
  const [where, value] = groupId ? ["space_id = $1", groupId] : ["user_id = $1 AND space_id IS NULL", userId];
  const { rows } = await db.query<Recipe & { deletedAt: Date | null }>(
    `SELECT ${recipeColumns}, r.deleted_at AS "deletedAt" FROM recipes r WHERE r.${where} ORDER BY r.created_at DESC, r.id`,
    [value],
  );
  return rows;
}
