import { setHealthConsent } from "@/lib/fitness";
import { apiRoute } from "@/lib/http";
import { fitnessRequestLimit } from "@/lib/rate-limit";
import { healthConsentPatch } from "@/lib/schemas";

// PATCH /api/fitness/health-consent {allowed}: whether your body weight,
// supplements and what the kcal calculator was told may be kept; false deletes those there are. Answers with {allowed}.
export const PATCH = apiRoute(
  { label: "Changing the health data consent", body: healthConsentPatch, limit: fitnessRequestLimit },
  ({ user, body }) => setHealthConsent(user.id, body.allowed),
);
