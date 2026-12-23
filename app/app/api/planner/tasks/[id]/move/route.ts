import { apiRoute } from "@/lib/http";
import { moveInput } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";
import { moveTask } from "@/lib/tasks";

// POST /api/planner/tasks/{id}/move {beforeId, listId?}: moves a task before another of its list (null: to
// the end), or with listId to the end of that list.
export const POST = apiRoute({ label: "Moving a task", body: moveInput }, ({ user, who, params, body }) =>
  inGroup(who, (db, group) => moveTask(db, group, user.id, params.id, body.beforeId, body.listId)),
);
