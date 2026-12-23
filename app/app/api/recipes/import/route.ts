import { apiRoute } from "@/lib/http";
import { recipeImportLimit } from "@/lib/rate-limit";
import { importRecipe } from "@/lib/recipe-import";
import { recipeImport } from "@/lib/schemas";

// POST /api/recipes/import {url}: reads the recipe on that page and answers with its
// fields, for the form. Nothing is saved.
export const POST = apiRoute(
  { label: "Importing a recipe", body: recipeImport, limit: recipeImportLimit },
  ({ body }) => importRecipe(body.url!),
);
