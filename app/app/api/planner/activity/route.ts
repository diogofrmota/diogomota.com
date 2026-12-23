import { groupActivity } from "@/lib/activity";
import { apiRoute } from "@/lib/http";
import { inGroup } from "@/lib/groups";

// GET /api/planner/activity: what the group's members did lately (lib/activity.ts), newest first.
export const GET = apiRoute({ label: "Reading the group's activity" }, ({ who }) =>
  inGroup(who, (db, group) => groupActivity(db, group.id)),
);
