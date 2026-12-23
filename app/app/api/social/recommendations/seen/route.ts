import { recommendationsSeen } from "@/lib/recommendations";
import { recommendationsSeenInput } from "@/lib/schemas";
import { socialRoute } from "@/lib/social";

// POST /api/social/recommendations/seen {type}: Discover showed what friends recommended
// of this type (tv, movie or book); home's badge stops counting it.
export const POST = socialRoute({ body: recommendationsSeenInput }, ({ user, body }) =>
  recommendationsSeen(user.id, body),
);
