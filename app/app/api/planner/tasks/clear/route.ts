import { apiRoute } from "@/lib/http";
import { inGroup } from "@/lib/groups";
import { clearTasks, taskClear } from "@/lib/tasks";

// POST /api/planner/tasks/clear {ids}: deletes those of these tasks (at most 500) that are done (Clear done);
// one unticked meanwhile stays, and one already gone is no error.
export const POST = apiRoute({ label: "Clearing done tasks", body: taskClear }, ({ user, who, body }) =>
  inGroup(who, (db, group) => clearTasks(db, group, user.id, body.ids)),
);
