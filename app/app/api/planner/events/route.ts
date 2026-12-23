import { createEvent, eventCreate, listEvents, listUpcomingEvents, searchEvents } from "@/lib/events";
import { apiRoute, HttpError } from "@/lib/http";
import { eventRange, eventSearch, upcomingEvents } from "@/lib/schemas";
import { inGroup } from "@/lib/groups";

// GET /api/planner/events?from=&to=: your group's events that overlap the range
// (UTC instants, at most 400 days apart), or all of them without one.
// GET /api/planner/events?from=&limit=: the agenda's, the first `limit` (at most
// 500) that end after `from`, by when they start.
// GET /api/planner/events?q=: {upcoming, past}, those with these words in their title, place or notes.
// A repeating event is on each of its dates (once, on its first, without a range; on its next, in a search).
export const GET = apiRoute({ label: "Reading the calendar" }, ({ who, searchParams }) => {
  const from = searchParams.get("from"),
    to = searchParams.get("to"),
    limit = searchParams.get("limit"),
    text = searchParams.get("q");
  if (text !== null) {
    const parsed = eventSearch.safeParse(text);
    if (!parsed.success) throw new HttpError(parsed.error.issues[0]?.message ?? "Invalid search.");
    return inGroup(who, (db, group) => searchEvents(db, group, parsed.data));
  }
  if (limit !== null) {
    const parsed = upcomingEvents.safeParse({ from, limit });
    if (!parsed.success) throw new HttpError(parsed.error.issues[0]?.message ?? "Invalid request.");
    return inGroup(who, (db, group) => listUpcomingEvents(db, group, parsed.data));
  }
  let range: { from: string; to: string } | undefined;
  if (from !== null || to !== null) {
    const parsed = eventRange.safeParse({ from, to });
    if (!parsed.success) throw new HttpError(parsed.error.issues[0]?.message ?? "Invalid range.");
    range = parsed.data;
  }
  return inGroup(who, (db, group) => listEvents(db, group, range));
});

// POST /api/planner/events {id?, title, startsAt, endsAt, allDay, isGroup, assigneeIds, place?, link?, notes?,
// timeZone?, repeat?}: adds an event,
// once however often it is sent with the same id.
export const POST = apiRoute({ label: "Adding an event", body: eventCreate, status: 201 }, ({ user, who, body }) =>
  inGroup(who, (db, group) => createEvent(db, group, user.id, body)),
);
