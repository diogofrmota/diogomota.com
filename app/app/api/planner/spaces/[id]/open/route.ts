import { apiRoute } from "@/lib/http";
import { openGroup } from "@/lib/groups";

// POST /api/planner/spaces/{id}/open {}: makes one of your groups the one Planner opens on (404 for any other).
export const POST = apiRoute({ label: "Opening a group" }, ({ user, params }) => openGroup(user.id, params.id));
