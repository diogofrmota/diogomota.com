import { createLiftGoal } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { liftGoalCreate } from "@/lib/schemas";

// POST /api/fitness/lift-goals {id?, exercise, measure, target, reps?, byDate?}: sets a goal for an exercise.
export const POST = apiRoute(
  { label: "Adding a lift goal", body: liftGoalCreate, status: 201, limit: fitnessRequestLimit },
  ({ user, body }) => createLiftGoal(user.id, body),
);
