import { apiRoute } from "@/lib/http";
import { seeChanges, unseenChanges } from "@/lib/notifications";
import { seenInput } from "@/lib/schemas";

// GET /api/planner/notifications/seen: how many of the others' changes you haven't seen (the bell's count).
export const GET = apiRoute({ label: "Counting the changes" }, ({ user }) => unseenChanges(user.id));

// POST /api/planner/notifications/seen {until}: you have seen the ones up to then.
export const POST = apiRoute({ label: "Seeing the changes", body: seenInput }, ({ user, body }) =>
  seeChanges(user.id, body.until),
);
