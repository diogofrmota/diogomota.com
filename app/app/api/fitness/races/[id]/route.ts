import { deleteRace, updateRace } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { racePatch } from "@/lib/schemas";

// PATCH and DELETE /api/fitness/races/:id: one of your races (another's is a 404).

export const PATCH = apiRoute(
  { label: "Changing a race", body: racePatch, limit: fitnessRequestLimit },
  ({ user, params, body }) => updateRace(user.id, params.id, body),
);

export const DELETE = apiRoute({ label: "Deleting a race", limit: fitnessRequestLimit }, ({ user, params }) =>
  deleteRace(user.id, params.id),
);
