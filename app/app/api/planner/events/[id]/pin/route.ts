import { pinEvent, unpinEvent } from "@/lib/event-pins";
import { apiRoute } from "@/lib/http";
import { inGroup } from "@/lib/groups";

// PUT and DELETE /api/planner/events/{id}/pin: whether home counts down to one of your group's
// events, for you alone. A repeating one by its own id, not a date's: it is counted to its next date.
export const PUT = apiRoute({ label: "Pinning an event" }, ({ user, who, params }) =>
  inGroup(who, (db, group) => pinEvent(db, group, user.id, params.id)),
);

export const DELETE = apiRoute({ label: "Unpinning an event" }, ({ user, params }) => unpinEvent(user.id, params.id));
