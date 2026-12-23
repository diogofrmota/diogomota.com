import { changeFollowed, unfollow } from "@/lib/followed-calendars";
import { inGroup } from "@/lib/groups";
import { apiRoute } from "@/lib/http";
import { calendarChange } from "@/lib/schemas";

// PATCH {name, color} and DELETE /api/planner/import/calendars/{id}: one of the
// calendars your group follows, called something else, or gone with all its events.
export const PATCH = apiRoute(
  { label: "Changing a followed calendar", body: calendarChange },
  ({ who, params, body }) => inGroup(who, (db, group) => changeFollowed(db, group, params.id, body)),
);

export const DELETE = apiRoute({ label: "Removing a followed calendar" }, ({ who, params }) =>
  inGroup(who, (db, group) => unfollow(db, group, params.id)),
);
