import { cheer } from "@/lib/cheers";
import { cheerInput } from "@/lib/schemas";
import { socialRoute } from "@/lib/social";

// POST /api/social/cheers {ids, on}: cheers a friend for what they finished, by the ids of the
// lines of your activity that say so, or takes it back (on: false). Only they see it.
export const POST = socialRoute({ body: cheerInput }, ({ user, body }) => cheer(user.id, body));
