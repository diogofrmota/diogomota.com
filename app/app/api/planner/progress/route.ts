import { apiRoute } from "@/lib/http";
import { readProgress } from "@/lib/task-ticks";

// GET /api/planner/progress: how many tasks you ticked off each day, in all your groups, for
// what ticking one off reaches. Nobody else sees it.
export const GET = apiRoute({ label: "Reading what you ticked off" }, ({ user }) => readProgress(user.id));
