import { apiRoute } from "@/lib/http";
import { readProgress } from "@/lib/task-ticks";

// GET /api/planner/progress: how many tasks you ticked off each day, in all your groups, for
// your streak and today's count in Tasks. Nobody else sees it.
export const GET = apiRoute({ label: "Reading what you ticked off" }, ({ user }) => readProgress(user.id));
