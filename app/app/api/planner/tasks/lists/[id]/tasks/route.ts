import { apiRoute } from "@/lib/http";
import { taskCreate } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";
import { addTask } from "@/lib/tasks";

// POST /api/planner/tasks/lists/{id}/tasks {id?, title, notes?, dueDate?, assigneeId?, isComplete?, repeat?}:
// adds a task at the end of a list.
export const POST = apiRoute({ label: "Adding a task", body: taskCreate, status: 201 }, ({ user, who, params, body }) =>
  inGroup(who, (db, group) => addTask(db, group, user.id, params.id, body)),
);
