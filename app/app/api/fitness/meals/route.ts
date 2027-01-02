import { createMeal } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { mealCreate } from "@/lib/schemas";

// POST /api/fitness/meals {id?, date, title, kcal}: adds a meal to a day.
export const POST = apiRoute(
  { label: "Adding a meal", body: mealCreate, status: 201, limit: fitnessRequestLimit },
  ({ user, body }) => createMeal(user.id, body),
);
