import { apiRoute } from "@/lib/http";
import { inGroup } from "@/lib/groups";
import { readLists, withTicks } from "@/lib/tasks";

// GET /api/planner/tasks: every list of your group with its tasks, both in order.
export const GET = apiRoute({ label: "Reading the tasks" }, ({ who }) =>
  inGroup(who, async (db, group) => withTicks(db, group, await readLists(db, group))),
);
