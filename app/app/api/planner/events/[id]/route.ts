import { deleteEvent, eventChange, getEvent, updateEvent } from "@/lib/events";
import { repeatScopes } from "@/lib/event-repeats";
import { apiRoute, HttpError } from "@/lib/http";
import { inGroup } from "@/lib/groups";

// GET, PATCH (the whole event, as POST /api/planner/events takes it, with `was`, what it was when the form
// opened: only what differs is changed, 409 when the other one changed it too) and DELETE
// /api/planner/events/{id}: one of your group's events (404 for any other), or one date of a repeating
// one ("<id>_2026-12-28"). Which of its dates change or go: `scope` ("this", "following" or "all"),
// in the body, or in DELETE's address.
export const GET = apiRoute({ label: "Reading an event" }, ({ who, params }) =>
  inGroup(who, (db, group) => getEvent(db, group, params.id)),
);

export const PATCH = apiRoute({ label: "Changing an event", body: eventChange }, ({ user, who, params, body }) =>
  inGroup(who, (db, group) => updateEvent(db, group, user.id, params.id, body)),
);

export const DELETE = apiRoute({ label: "Deleting an event" }, async ({ user, who, params, searchParams }) => {
  const asked = searchParams.get("scope") ?? "this";
  const scope = repeatScopes.find((each) => each === asked);
  if (!scope) throw new HttpError("Choose which dates to delete.");
  return inGroup(who, (db, group) => deleteEvent(db, group, user.id, params.id, scope));
});
