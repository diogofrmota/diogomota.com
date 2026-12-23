import { apiRoute } from "@/lib/http";
import { recipesRequestLimit } from "@/lib/rate-limit";
import { listBin } from "@/lib/recipes";

// GET /api/recipes/bin: your group's deleted recipes that can still be restored, the last deleted first.
export const GET = apiRoute({ label: "Loading the recipes' bin", limit: recipesRequestLimit }, ({ who }) =>
  listBin(who),
);
