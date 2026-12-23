import { apiRoute } from "@/lib/http";
import { moveInput } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";
import { moveList } from "@/lib/tasks";

// POST /api/planner/tasks/lists/{id}/move {beforeId}: moves a list before another (null: to the end).
export const POST = apiRoute({ label: "Moving a list", body: moveInput }, ({ who, params, body }) =>
  inGroup(who, (db, group) => moveList(db, group, params.id, body.beforeId)),
);
