import { followBenfica, readBenficaImport, unfollowBenfica } from "@/lib/calendar-imports";
import { benficaSchedule } from "@/lib/football-data";
import { apiRoute } from "@/lib/http";
import { inSpace } from "@/lib/spaces";

// /api/planner/import/benfica: your group following Benfica's games
// (lib/calendar-imports.ts). GET: whether it does ({following, syncedAt}).

export const GET = apiRoute({ label: "Reading the imported calendars" }, ({ user }) =>
  inSpace(user.id, readBenficaImport),
);

// POST: follow them: the games to come are added to the calendar now, and kept
// in step every day ({added, moved, removed, following, syncedAt}).
export const POST = apiRoute({ label: "Importing Benfica games", status: 201 }, async ({ user }) => {
  const { matches } = await benficaSchedule();
  return inSpace(user.id, (db, space) => followBenfica(db, space, user.id, matches));
});

// DELETE: stop following them: the games to come go from the calendar ({removed}).
export const DELETE = apiRoute({ label: "Removing Benfica games" }, ({ user }) => inSpace(user.id, unfollowBenfica));
