import { deleteMeal, updateMeal } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { mealPatch } from "@/lib/schemas";

// PATCH {title?, kcal?} and DELETE /api/fitness/meals/:id: one of your meals (another's is a 404).

export const PATCH = apiRoute(
  { label: "Changing a meal", body: mealPatch, limit: fitnessRequestLimit },
  ({ user, params, body }) => updateMeal(user.id, params.id, body),
);

export const DELETE = apiRoute({ label: "Deleting a meal", limit: fitnessRequestLimit }, ({ user, params }) =>
  deleteMeal(user.id, params.id),
);
