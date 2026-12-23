import { apiRoute } from "@/lib/http";
import { groupContents, leaveGroup } from "@/lib/groups";

// GET /api/planner/spaces/{id}/leave: what is in the group, which leaving it takes
// from you ({events, lists, tasks, recipes}): asked before leaving.
export const GET = apiRoute({ label: "Reading what a group has" }, ({ user, params }) =>
  groupContents(user.id, params.id),
);

// POST /api/planner/spaces/{id}/leave {}: leaves the group; its last member's
// leaving deletes it, with its calendar, tasks and recipes.
export const POST = apiRoute({ label: "Leaving a group" }, ({ user, params }) => leaveGroup(user.id, params.id));
