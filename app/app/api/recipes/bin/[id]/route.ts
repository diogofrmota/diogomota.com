import { apiRoute } from "@/lib/http";
import { recipesRequestLimit } from "@/lib/rate-limit";
import { deleteFromBin } from "@/lib/recipes";

// DELETE /api/recipes/bin/:id: deletes a recipe of the bin for good, with its photos.
export const DELETE = apiRoute({ label: "Deleting a recipe for good", limit: recipesRequestLimit }, ({ who, params }) =>
  deleteFromBin(who, params.id),
);
