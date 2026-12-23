import { updateExercise } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { exerciseChange } from "@/lib/schemas";

// PATCH /api/fitness/exercises {from, to, kind?}: renames an exercise in all your
// workouts and routines, and changes how it is counted; one already called `to` joins it.
export const PATCH = apiRoute(
  { label: "Changing an exercise", body: exerciseChange, limit: fitnessRequestLimit },
  ({ user, body }) => updateExercise(user.id, body),
);
