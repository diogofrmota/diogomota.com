import { showsRequestLimit } from "@/lib/rate-limit";
import { apiRoute } from "@/lib/http";
import { readJournal } from "@/lib/trackers";

// GET /api/trackers: what you watched and read each day, your goals, how fast your books
// are going and how many of your recommendations landed (lib/tracker-progress.ts, Journal).
export const GET = apiRoute({ label: "Loading your days", limit: showsRequestLimit }, ({ user }) =>
  readJournal(user.id),
);
