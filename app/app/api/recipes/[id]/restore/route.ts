import { apiRoute } from "@/lib/http";
import { recipesRequestLimit } from "@/lib/rate-limit";
import { restoreRecipe } from "@/lib/recipes";

// POST /api/recipes/:id/restore {}: puts a deleted recipe back from the bin; answers with the recipe.
export const POST = apiRoute({ label: "Restoring a recipe", limit: recipesRequestLimit }, ({ who, params }) =>
  restoreRecipe(who, params.id),
);
