import { deleteLiftGoal, updateLiftGoal } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { liftGoalPatch } from "@/lib/schemas";

// PATCH and DELETE /api/fitness/lift-goals/:id: one of your lift goals (another's is a 404).

export const PATCH = apiRoute(
  { label: "Changing a lift goal", body: liftGoalPatch, limit: fitnessRequestLimit },
  ({ user, params, body }) => updateLiftGoal(user.id, params.id, body),
);

export const DELETE = apiRoute({ label: "Deleting a lift goal", limit: fitnessRequestLimit }, ({ user, params }) =>
  deleteLiftGoal(user.id, params.id),
);
