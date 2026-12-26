import { apiRoute } from "@/lib/http";
import { inGroup } from "@/lib/groups";
import { deleteTask, taskChange, updateTask } from "@/lib/tasks";

// PATCH /api/planner/tasks/{id} {…fields, was?}: changes any of a task's fields. Ticking off a
// repeating task moves its due date on instead. `was` is what they were where they were changed:
// 409 when one of them has been changed to something else since.
export const PATCH = apiRoute({ label: "Changing a task", body: taskChange }, ({ user, who, params, body }) =>
  inGroup(who, (db, group) => updateTask(db, group, user.id, params.id, body)),
);

// DELETE /api/planner/tasks/{id}: deletes a task.
export const DELETE = apiRoute({ label: "Deleting a task" }, ({ user, who, params }) =>
  inGroup(who, (db, group) => deleteTask(db, group, user.id, params.id)),
);
