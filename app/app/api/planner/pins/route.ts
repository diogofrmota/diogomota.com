import { readPins } from "@/lib/event-pins";
import { apiRoute } from "@/lib/http";

// GET /api/planner/pins: the ids of the events home counts down to for you, in any of your groups.
export const GET = apiRoute({ label: "Reading the pinned events" }, ({ user }) => readPins(user.id));
