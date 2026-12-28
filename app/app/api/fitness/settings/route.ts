import { updateSettings } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { fitnessSettingsPatch } from "@/lib/schemas";

// PATCH /api/fitness/settings {hiddenCards?, restSeconds?, restSound?, eveningAt?,
// trainDays?, trainAt?, recap?}: changes how your Fitness is set up, the days to train
// and its reminders among it; answers with all of it.
export const PATCH = apiRoute(
  { label: "Changing the Fitness settings", body: fitnessSettingsPatch, limit: fitnessRequestLimit },
  ({ user, body }) => updateSettings(user.id, body),
);
