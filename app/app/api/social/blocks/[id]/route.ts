import { unblockPerson } from "@/lib/friends";
import { socialRoute } from "@/lib/social";

// DELETE /api/social/blocks/{user id}: takes back a block.
export const DELETE = socialRoute({}, ({ user, params }) => unblockPerson(user.id, params.id));
