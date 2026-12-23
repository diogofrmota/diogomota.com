import { apiRoute } from "@/lib/http";
import { listRename } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";
import { deleteList, renameList } from "@/lib/tasks";

// PATCH /api/planner/tasks/lists/{id} {name}: renames a list.
export const PATCH = apiRoute({ label: "Renaming a list", body: listRename }, ({ user, who, params, body }) =>
  inGroup(who, (db, group) => renameList(db, group, user.id, params.id, body.name)),
);

// DELETE /api/planner/tasks/lists/{id}: deletes a list with its tasks.
export const DELETE = apiRoute({ label: "Deleting a list" }, ({ user, who, params }) =>
  inGroup(who, (db, group) => deleteList(db, group, user.id, params.id)),
);
