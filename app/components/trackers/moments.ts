"use client";
import type { Pieces } from "@/components/common/confetti";
import { FlagIcon, FlameIcon, MedalIcon, TargetIcon, TrophyIcon } from "@/components/common/icons";
import { sayMoment } from "@/components/common/moments";
import { byImportance, milestoneText, type FinishedKind, type GoalKind, type Milestone } from "@/lib/tracker-progress";

// What a tick or a page just reached in Trackers, said over everything (components/common/Celebrations.tsx).

const icons: Record<Milestone["kind"], () => React.ReactNode> = {
  goal: TargetIcon,
  streak: FlameIcon,
  badge: MedalIcon,
  finished: TrophyIcon,
  season: FlagIcon,
};

/** What the confetti has in it. */
const pieces: Record<FinishedKind | GoalKind, Pieces> = {
  movie: "popcorn",
  movies: "popcorn",
  show: "stars",
  shows: "stars",
  book: "pages",
  books: "pages",
};

/**
 * Confetti all over the screen, for something finished or a goal reached; the rest (a
 * season, a badge, a mark of the streak) only throws a few pieces from the card.
 */
function confettiOf(milestones: readonly Milestone[]): Pieces | null {
  for (const milestone of milestones) {
    if (milestone.kind === "finished") return pieces[milestone.what];
    if (milestone.kind === "goal") return pieces[milestone.of];
  }
  return null;
}

/** Each is said once while the page is open: ticked, undone and ticked again isn't reached twice. */
const said = new Set<string>();
/** What makes it the same one: of something finished, its title, whichever of the year's it now is. */
const nameOf = (milestone: Milestone) =>
  milestone.kind === "finished" ? `finished:${milestone.what}:${milestone.title}` : JSON.stringify(milestone);

/** Added as finished already, one after another, only the first is said: that is filling a library, not an evening. */
const addingMs = 60_000;
let lastAdded = -Infinity;

/** `added`: what was finished is new here, added as finished already. */
export function celebrate(milestones: readonly Milestone[], { added = false } = {}) {
  let fresh = byImportance(milestones).filter((milestone) => !said.has(nameOf(milestone)));
  if (added && fresh.some(({ kind }) => kind === "finished")) {
    const now = performance.now();
    if (now - lastAdded < addingMs) fresh = fresh.filter(({ kind }) => kind !== "finished");
    lastAdded = now;
  }
  if (!fresh.length) return;
  for (const milestone of fresh) said.add(nameOf(milestone));
  sayMoment(
    fresh.map((milestone) => ({
      icon: icons[milestone.kind],
      done: milestone.kind === "streak" || milestone.kind === "goal",
      ...milestoneText(milestone),
    })),
    confettiOf(fresh),
  );
}
