import { apiRoute } from "@/lib/http";
import { inGroup } from "@/lib/groups";
import { plannerVersion } from "@/lib/planner-version";

// GET /api/planner/version: {events, tasks}, each a text that differs once your group's calendar
// (or its tasks) changed. An open page asks this, rather than for everything again.
export const GET = apiRoute({ label: "Checking the planner" }, ({ who }) => inGroup(who, plannerVersion));
