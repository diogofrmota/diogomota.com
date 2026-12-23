import "server-only";
import type { PoolClient } from "pg";

// Recipes in a group (docs/decisions/0023): they are the group's,
// as its calendar and tasks are. A user's recipes without a
// group ("parked": from before groups had them, or from before they were in
// one) come into the group the user is in when they create or join one. (Until
// 2026-11-23 every Recipes request adopted them too, for ones written by an
// image from before 029 (older than v2.0.2) rolled back to; rolling back that far now
// leaves its new recipes parked until their user creates or joins a group.) These
// take the caller's transaction, in which the user's and the group's rows are
// already locked (lib/groups.ts, Locking), and import neither lib/groups.ts nor
// lib/recipes.ts, which both use them.

/** Brings the user's parked recipes into their group: nearly always none. */
export async function adoptParked(db: PoolClient, userId: string, groupId: string): Promise<void> {
  await db.query("UPDATE recipes SET space_id = $2 WHERE user_id = $1 AND space_id IS NULL", [userId, groupId]);
}

/** Moves a group's recipes into another. */
export async function moveGroupRecipes(db: PoolClient, from: string, to: string): Promise<void> {
  await db.query("UPDATE recipes SET space_id = $2 WHERE space_id = $1", [from, to]);
}

/**
 * Deletes a group's recipes, as its last member leaves it,
 * and queues their photos' files for removal (scripts/media-cleanup.mjs) once
 * the transaction is committed: a job without a user, so no profile picture
 * goes with them. Returns whether there were photos, so the caller runs the job.
 */
export async function removeGroupRecipes(db: PoolClient, groupId: string): Promise<boolean> {
  const photos = await db.query<{ id: string }>(
    "SELECT p.id FROM recipe_photos p JOIN recipes r ON r.id = p.recipe_id WHERE r.space_id = $1",
    [groupId],
  );
  await db.query("DELETE FROM recipes WHERE space_id = $1", [groupId]);
  if (!photos.rows.length) return false;
  await db.query("INSERT INTO media_cleanup_jobs (user_id, photo_ids) VALUES (NULL, $1)", [
    photos.rows.map((photo) => photo.id),
  ]);
  return true;
}
