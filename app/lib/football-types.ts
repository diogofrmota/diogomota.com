import { z } from "./zod";

export const benficaTeamId = 1903;
const team = z.object({ id: z.number().nullable(), name: z.string().nullish(), shortName: z.string().nullish() });
export const footballResponse = z.object({
  matches: z.array(
    z.object({
      id: z.number(),
      utcDate: z.string().datetime(),
      status: z.string(),
      competition: z.object({ name: z.string() }),
      homeTeam: team,
      awayTeam: team,
    }),
  ),
});

/**
 * What the calendar import needs of a game (lib/calendar-imports.ts): its id at
 * football-data.org, which stays the same when the game moves to another day or
 * hour, so its event moves with it.
 */
export type BenficaMatch = { id: number; kickoff: string; homeTeam: string; awayTeam: string };
export type BenficaSchedule = { matches: BenficaMatch[]; updatedAt: string };

/** Whether a group follows Benfica's games (GET /api/planner/import/benfica), and when they were last checked. */
export type BenficaImport = { following: boolean; syncedAt: string | null };
/** What bringing the games in step changed: games added, moved (another day, hour or opponent) and gone. */
export type BenficaSync = { added: number; moved: number; removed: number };

/** Scheduled fixtures only; cancelled/finished games and other teams never become calendar events. */
export function upcomingBenficaMatches(response: z.infer<typeof footballResponse>, now = Date.now()): BenficaMatch[] {
  return response.matches
    .filter(
      (match) =>
        ["SCHEDULED", "TIMED"].includes(match.status) &&
        Date.parse(match.utcDate) > now &&
        (match.homeTeam.id === benficaTeamId || match.awayTeam.id === benficaTeamId),
    )
    .map((match) => ({
      id: match.id,
      kickoff: match.utcDate,
      homeTeam: match.homeTeam.shortName || match.homeTeam.name || "Opponent to be confirmed",
      awayTeam: match.awayTeam.shortName || match.awayTeam.name || "Opponent to be confirmed",
    }))
    .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff));
}
