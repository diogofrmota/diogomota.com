import { apiRoute } from "@/lib/http";
import { listRestore } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";
import { restoreList } from "@/lib/tasks";

// POST /api/planner/tasks/lists/{id}/restore {beforeId}: puts back a list deleted within the last day, with
// its tasks, before another (null, or one gone since: at the end). Undo.
export const POST = apiRoute({ label: "Putting a list back", body: listRestore }, ({ user, who, params, body }) =>
  inGroup(who, (db, group) => restoreList(db, group, user.id, params.id, body.beforeId)),
);
