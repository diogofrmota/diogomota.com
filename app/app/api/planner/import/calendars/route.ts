import { followLink, listFollowed } from "@/lib/followed-calendars";
import { inGroup } from "@/lib/groups";
import { apiRoute } from "@/lib/http";
import { calendarLinkLimit } from "@/lib/rate-limit";
import { calendarLink } from "@/lib/schemas";

// /api/planner/import/calendars: the calendars your group follows by their link,
// and the holidays (lib/followed-calendars.ts). GET: each with its name, color,
// site and last check, never its link.
export const GET = apiRoute({ label: "Reading the followed calendars" }, ({ who }) => inGroup(who, listFollowed));

// POST {url, name?, color?}: follows the calendar of a link. Sent again, it is the one there already.
export const POST = apiRoute(
  { label: "Following a calendar", body: calendarLink, status: 201, limit: calendarLinkLimit },
  ({ user, who, body }) => followLink(who, user.id, body),
);
