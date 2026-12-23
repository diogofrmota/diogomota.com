import { checkFollowed } from "@/lib/followed-calendars";
import { apiRoute } from "@/lib/http";
import { calendarLinkLimit } from "@/lib/rate-limit";

// POST /api/planner/import/calendars/{id}/check: reads a followed calendar again now, rather than tomorrow.
export const POST = apiRoute({ label: "Checking a followed calendar", limit: calendarLinkLimit }, ({ who, params }) =>
  checkFollowed(who, params.id),
);
