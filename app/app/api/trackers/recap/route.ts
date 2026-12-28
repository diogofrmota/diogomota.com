import { apiRoute } from "@/lib/http";
import { showsRequestLimit } from "@/lib/rate-limit";
import { readRecap } from "@/lib/trackers";

// GET /api/trackers/recap?period=2026-12 (or 2026): what you watched and read in a month or a year.
export const GET = apiRoute({ label: "Loading your recap", limit: showsRequestLimit }, ({ user, searchParams }) =>
  readRecap(user.id, searchParams.get("period")),
);
