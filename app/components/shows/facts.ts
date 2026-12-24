import { formatRuntime, type TitleLengths, type TitleSummary } from "@/lib/show-types";

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "2 seasons · 18 episodes", or a movie's runtime; "" when TMDB doesn't say. */
export function lengthFacts(detail: Pick<TitleSummary, "type"> & TitleLengths): string {
  if (detail.type === "movie") return detail.runtime ? formatRuntime(detail.runtime) : "";
  const seasons = detail.episodesPerSeason ?? [];
  const episodes = seasons.reduce((sum, count) => sum + count, 0);
  return [seasons.length > 0 && plural(seasons.length, "season"), episodes > 0 && plural(episodes, "episode")]
    .filter(Boolean)
    .join(" · ");
}
