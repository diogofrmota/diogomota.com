import { apiRoute } from "@/lib/http";
import { recipesRequestLimit } from "@/lib/rate-limit";
import { deleteRecipe, readRecipe, updateRecipe } from "@/lib/recipes";
import { recipePatch } from "@/lib/schemas";

// GET, PATCH and DELETE /api/recipes/:id: one of your recipes (another's is a 404).

export const GET = apiRoute({ label: "Loading a recipe", limit: recipesRequestLimit }, ({ who, params }) =>
  readRecipe(who, params.id),
);

// Any of its fields, with what they `was`: 409 when someone else changed the same lines. Answers with the recipe.
export const PATCH = apiRoute(
  { label: "Changing a recipe", body: recipePatch, limit: recipesRequestLimit },
  ({ who, params, body }) => updateRecipe(who, params.id, body),
);

// Into the bin, for 30 days (lib/recipes.ts).
export const DELETE = apiRoute({ label: "Deleting a recipe", limit: recipesRequestLimit }, ({ who, params }) =>
  deleteRecipe(who, params.id),
);
