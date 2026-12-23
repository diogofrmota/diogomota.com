import { apiRoute } from "@/lib/http";
import { listInput } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";
import { createList } from "@/lib/tasks";

// POST /api/planner/tasks/lists {id?, name}: adds a list at the end.
export const POST = apiRoute({ label: "Adding a list", body: listInput, status: 201 }, ({ user, who, body }) =>
  inGroup(who, (db, group) => createList(db, group, user.id, body)),
);
