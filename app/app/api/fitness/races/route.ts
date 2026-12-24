import { createRace } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { raceCreate } from "@/lib/schemas";

// POST /api/fitness/races {id?, date, name, kind, distanceM, goalS?, notes?}: plans a race.
export const POST = apiRoute(
  { label: "Adding a race", body: raceCreate, status: 201, limit: fitnessRequestLimit },
  ({ user, body }) => createRace(user.id, body),
);
