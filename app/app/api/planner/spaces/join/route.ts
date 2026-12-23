import { apiRoute, HttpError } from "@/lib/http";
import { groupJoinLimit } from "@/lib/rate-limit";
import { joinInput } from "@/lib/schemas";
import { joinGroup } from "@/lib/groups";

// POST /api/planner/spaces/join {code, bring?}: joins the group of an invite code, which
// is then used up, and opens it; with bring, what is in the group you are alone in comes
// along. 20 attempts per 15 minutes: codes are short.
export const POST = apiRoute({ label: "Joining a group", body: joinInput }, ({ user, body }) => {
  if (!groupJoinLimit(user.id)) throw new HttpError("Too many attempts. Try again in 15 minutes.", 429);
  return joinGroup(user.id, body.code, { bring: body.bring });
});
