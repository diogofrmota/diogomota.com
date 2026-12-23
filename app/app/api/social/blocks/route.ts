import { blockPerson } from "@/lib/friends";
import { blockInput } from "@/lib/schemas";
import { socialRoute } from "@/lib/social";

// POST /api/social/blocks {username}: blocks them, which also ends your friendship, and
// answers with your friends, requests and who you blocked.
export const POST = socialRoute({ body: blockInput, status: 201 }, ({ user, body }) => blockPerson(user.id, body));
