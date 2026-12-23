import { apiRoute } from "@/lib/http";
import { groupInput } from "@/lib/schemas";
import { createGroup, readShownGroup } from "@/lib/groups";

// GET /api/planner/spaces: your group ({id, name, ownerId, members}): the one the page shows,
// or null once you are out of it; from no page in particular, the one you have open, or null.
export const GET = apiRoute({ label: "Reading a group" }, ({ who }) => readShownGroup(who));

// POST /api/planner/spaces {name?}: creates a group with you in it, and opens it; your others stay.
export const POST = apiRoute({ label: "Creating a group", body: groupInput }, ({ user, body }) =>
  createGroup(user.id, body.name),
);
