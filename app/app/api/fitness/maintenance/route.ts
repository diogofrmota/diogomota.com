import { setMaintenance } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { maintenanceInput } from "@/lib/schemas";

// PATCH /api/fitness/maintenance {maintenance: {sex, birthYear, heightCm, activity} | null}: what your
// daily maintenance is worked out from, only once you allowed health data; null deletes it. Answers with it.
export const PATCH = apiRoute(
  { label: "Saving the kcal calculator", body: maintenanceInput, limit: fitnessRequestLimit },
  ({ user, body }) => setMaintenance(user.id, body),
);
