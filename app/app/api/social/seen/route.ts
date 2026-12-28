import { seeSocial } from "@/lib/cheers";
import { seenInput } from "@/lib/schemas";
import { socialRoute } from "@/lib/social";

// POST /api/social/seen {until}: you have seen what your friends did up to then (the newest line
// Profile showed), so it isn't new any more, and Profile's tab and home stop counting the cheers.
export const POST = socialRoute({ body: seenInput }, ({ user, body }) => seeSocial(user.id, body.until));
