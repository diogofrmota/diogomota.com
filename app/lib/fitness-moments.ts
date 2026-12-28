// What Fitness celebrates (components/fitness/Celebrations.tsx): a milestone, a new
// level, the week's challenge and its workouts, every goal of the day, a personal record,
// and the day counting for the streak. All that is so now is said here, each with a name of its
// own, so what is new since a moment ago is what wasn't there; nothing is stored.

import { weekChallenge } from "./fitness-challenge";
import { streakOf, weekGoals, weekStreak, type DayScore, type Streak } from "./fitness-goals";
import { levelOf, pointsByDay } from "./fitness-levels";
import { milestoneName, milestones, type MilestoneFamily, type MilestoneId } from "./fitness-stats";
import { countOf, formatNumber, mondayOf, recordsIn, type FitnessData } from "./fitness-types";

/** The rarest first: of several at once, the first one leads. */
const kinds = ["medal", "level", "challenge", "week", "day", "record", "streak"] as const;
export type MomentKind = (typeof kinds)[number];

export type Moment = {
  /** Which one it is, for good: each is celebrated once. */
  key: string;
  kind: MomentKind;
  title: string;
  /** Under it, when it comes alone. */
  text: string;
  /** Which milestone's medal. */
  medal?: { id: MilestoneId; at: number };
  /** Which level. */
  level?: number;
};

/** Everything there would be to celebrate as things are now. `families`: the milestones, when they are worked out already. */
export function momentsOf(
  data: FitnessData,
  scores: ReadonlyMap<string, DayScore>,
  today: string,
  families: readonly MilestoneFamily[] = milestones(data, scores, today),
): Moment[] {
  const found: Moment[] = [];
  for (const { id, reached, next } of families)
    for (const { at } of reached)
      found.push({
        key: `medal:${id}:${at}`,
        kind: "medal",
        title: milestoneName(id, at),
        text: next === null ? "A new milestone." : `A new milestone. Next: ${lower(milestoneName(id, next))}.`,
        medal: { id, at },
      });

  const { level, into, size } = levelOf(pointsByDay(data, scores));
  if (level > 1)
    found.push({
      key: `level:${level}`,
      kind: "level",
      title: `Level ${level}`,
      text: `${countOf(size - into, "point")} to level ${level + 1}.`,
      level,
    });

  const challenge = data.settings.hiddenCards.includes("challenge") ? null : weekChallenge(data, scores, today);
  if (challenge?.done)
    found.push({
      key: `challenge:${challenge.monday}`,
      kind: "challenge",
      title: "Challenge complete",
      text: `${challenge.title}: done. A new one comes on Monday.`,
    });

  const week = weekGoals(data, today);
  if (week.workouts >= week.workoutsGoal) {
    const weeks = weekStreak(data, today);
    found.push({
      key: `week:${mondayOf(today)}`,
      kind: "week",
      title: "Week’s goal met",
      text: `${countOf(week.workouts, "workout")} this week.${weeks > 1 ? ` That’s ${weeks} weeks in a row.` : ""}`,
    });
  }

  const score = scores.get(today);
  // With one goal, meeting it is the day counting.
  if (score?.perfect && score.total > 1)
    found.push({
      key: `day:${today}`,
      kind: "day",
      title: "Every goal met",
      text: `All ${score.total} of today’s goals.`,
    });

  for (const workout of data.workouts)
    if (workout.date === today)
      for (const { exerciseId, name, set } of recordsIn(workout, data.workouts))
        found.push({
          key: `record:${workout.id}:${exerciseId}`,
          kind: "record",
          title: "New record",
          text: `${name}: ${set}.`,
        });

  const streak = streakOf(scores, today);
  if (streak.today)
    found.push({
      key: `streak:${today}`,
      kind: "streak",
      title: streak.current === 1 ? "Your streak has started" : `${formatNumber(streak.current)}-day streak`,
      text: streakText(streak),
    });
  return found;
}

/** In the middle of a sentence: "first race". */
const lower = (name: string) => name[0].toLowerCase() + name.slice(1);

/** What to say of today counting: what it brought, or how near the next thing is. */
function streakText({ current, best, earned, toRest }: Streak): string {
  if (current === 1) return "Come back tomorrow to make it 2.";
  if (earned) return "You earned a rest day: a day you miss won’t end it.";
  if (current === best && current > 3) return "Your longest so far.";
  if (toRest !== null && toRest <= 3) return `${countOf(toRest, "more day")} to earn a rest day.`;
  return "Today counts.";
}

/**
 * What to say of those that came at once, as one: the rarest leads, and the others
 * are named under it. Null without any.
 */
export function together(moments: readonly Moment[]): Moment | null {
  const daysInARow = moments.some(({ medal }) => medal?.id === "streak");
  const [first, ...others] = moments
    // The milestone for so many days in a row says it already.
    .filter(({ kind }) => !(kind === "streak" && daysInARow))
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
  if (!first) return null;
  return others.length ? { ...first, text: others.map(({ title }) => title).join(" · ") } : first;
}
