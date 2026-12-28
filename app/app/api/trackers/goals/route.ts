import { apiRoute } from "@/lib/http";
import { showsRequestLimit } from "@/lib/rate-limit";
import { trackerGoals } from "@/lib/schemas";
import { saveGoals } from "@/lib/trackers";

// PATCH /api/trackers/goals {year, movies?, shows?, books?}: how many you want to finish in
// a year; null for no goal. Answers with every year's goals.
export const PATCH = apiRoute(
  { label: "Saving your goals", body: trackerGoals, limit: showsRequestLimit },
  ({ user, body }) => saveGoals(user.id, body),
);
