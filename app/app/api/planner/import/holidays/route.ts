import { followHolidays } from "@/lib/followed-calendars";
import { inGroup } from "@/lib/groups";
import { apiRoute } from "@/lib/http";

// POST /api/planner/import/holidays: your group follows Portugal's national
// holidays. They are then one of /api/planner/import/calendars, to remove there.
export const POST = apiRoute({ label: "Following the holidays", status: 201 }, ({ user, who }) =>
  inGroup(who, (db, group) => followHolidays(db, group, user.id)),
);
