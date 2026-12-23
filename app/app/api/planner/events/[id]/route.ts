import { deleteEvent, eventChange, getEvent, updateEvent } from "@/lib/events";
import { apiRoute } from "@/lib/http";
import { inSpace } from "@/lib/spaces";

// GET, PATCH (the whole event, as POST /api/planner/events takes it, with `was`, what it was when the form
// opened: only what differs is changed, 409 when the other one changed it too) and DELETE
// /api/planner/events/{id}: one of your space's events (404 for any other).
export const GET = apiRoute({ label: "Reading an event" }, ({ user, params }) =>
  inSpace(user.id, (db, space) => getEvent(db, space, params.id)),
);

export const PATCH = apiRoute({ label: "Changing an event", body: eventChange }, ({ user, params, body }) =>
  inSpace(user.id, (db, space) => updateEvent(db, space, user.id, params.id, body)),
);

export const DELETE = apiRoute({ label: "Deleting an event" }, ({ user, params }) =>
  inSpace(user.id, (db, space) => deleteEvent(db, space, user.id, params.id)),
);
