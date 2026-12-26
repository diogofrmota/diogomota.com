import { apiRoute } from "@/lib/http";
import { listRename } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";
import { deleteList, renameList } from "@/lib/tasks";

// PATCH /api/planner/tasks/lists/{id} {name, was?}: renames a list. `was` is {name}, the one it had where it
// was changed: 409 when it has had another since.
export const PATCH = apiRoute({ label: "Renaming a list", body: listRename }, ({ user, who, params, body }) =>
  inGroup(who, (db, group) => renameList(db, group, user.id, params.id, body.name, body.was)),
);

// DELETE /api/planner/tasks/lists/{id}: deletes a list with its tasks.
export const DELETE = apiRoute({ label: "Deleting a list" }, ({ user, who, params }) =>
  inGroup(who, (db, group) => deleteList(db, group, user.id, params.id)),
);
