import { apiRoute } from "@/lib/http";
import { groupInput } from "@/lib/schemas";
import { readGroup, renameGroup } from "@/lib/groups";

// GET /api/planner/spaces/{id}: one of your groups, by its id (404 for any other).
export const GET = apiRoute({ label: "Reading a group" }, ({ user, params }) => readGroup(user.id, params.id));

// PATCH /api/planner/spaces/{id} {name, was?}: names it, or with null or "" takes its name away. Any member can.
// With was ({name}, as it was when this one was typed), 409 if somebody else changed it since.
export const PATCH = apiRoute({ label: "Renaming a group", body: groupInput }, ({ user, params, body }) =>
  renameGroup(user.id, params.id, body.name, body.was),
);
