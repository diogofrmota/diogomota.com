// The week's challenge in Fitness (docs/decisions/0048): one thing to aim for from Monday to
// Sunday, another each week, a little over what this person did lately. Worked out from what
// was logged before the week began, so it stays as it is all week; nothing of it is stored.
// Never about weight, never for training more often than aimed for, and always with a day
// free: rest is part of it.

import { datePlus } from "./calendar";
import { firstDay, targetsNow, weekOf, type DayData, type DayScore } from "./fitness-goals";
import { countOf, formatKm, formatNumber, mondayOf, type FitnessData } from "./fitness-types";

export type ChallengeKind = "steps" | "days" | "distance" | "water" | "perfect";

export type Challenge = {
  kind: ChallengeKind;
  /** The Monday of its week. */
  monday: string;
  /** What to do: "Walk 52,000 steps". */
  title: string;
  /** So far, and what it takes; metres of a distance. */
  value: number;
  target: number;
  /** 0 to 1. */
  share: number;
  done: boolean;
  /** So far in words: "31,200 so far". */
  line: string;
};

type Data = DayData & Pick<FitnessData, "days" | "runs" | "workouts">;

/** How many weeks before this one it goes by. */
const weeksBack = 4;
/** The most days a challenge asks for: one of the week is always free. */
const mostDays = 6;

/** Rounded up to a step of its own size, so it reads as a goal: 48,300 is 49,000. */
const roundUp = (value: number, step: number) => Math.ceil(value / step) * step;

/** What a week had of each. */
function weekTotals(data: Data, scores: ReadonlyMap<string, DayScore>, monday: string) {
  const dates = weekOf(monday);
  const met = (date: string, id: string) => !!scores.get(date)?.goals.some((goal) => goal.id === id && goal.done);
  const count = (test: (date: string) => boolean) => dates.filter(test).length;
  const logged = data.days.filter((day) => day.date >= dates[0] && day.date <= dates[6]);
  return {
    steps: logged.reduce((sum, day) => sum + (day.steps ?? 0), 0),
    stepDays: logged.filter((day) => (day.steps ?? 0) > 0).length,
    days: count((date) => !!scores.get(date)?.counts),
    distance: data.runs.reduce(
      (sum, run) => (run.date >= dates[0] && run.date <= dates[6] ? sum + run.distanceM : sum),
      0,
    ),
    water: count((date) => met(date, "water")),
    perfect: count((date) => !!scores.get(date)?.perfect),
  };
}

/** The target of each kind there is something to go by for: a little more than lately. */
function targets(data: Data, scores: ReadonlyMap<string, DayScore>, monday: string): [ChallengeKind, number][] {
  const before = Array.from({ length: weeksBack }, (_, i) =>
    weekTotals(data, scores, datePlus(monday, -7 * (i + 1))),
  ).filter((week) => week.days || week.steps || week.distance);
  if (!before.length) return [];
  const mean = (what: "days" | "distance" | "water" | "perfect", of = before) =>
    of.reduce((sum, week) => sum + week[what], 0) / of.length;
  // Those whose goals count now: not a hidden card's, nor health data's without the consent.
  const shown = targetsNow(data).cards;
  const oneMore = (days: number) => Math.min(mostDays, Math.floor(days) + 1);
  const found: [ChallengeKind, number][] = [];

  // Of the weeks whose steps were logged: one with a day or two of them says little.
  const walked = before.filter((week) => week.stepDays >= 3);
  if (walked.length && shown.includes("steps"))
    found.push(["steps", roundUp((walked.reduce((sum, week) => sum + week.steps, 0) / walked.length) * 1.05, 1000)]);
  found.push(["days", Math.max(3, oneMore(mean("days")))]);
  // A tenth more than lately at most, as runners are told; not from one run a while ago.
  const ran = before.filter((week) => week.distance);
  if (ran.length >= 2) found.push(["distance", roundUp(mean("distance", ran) * 1.1, 500)]);
  if (shown.includes("water") && before.some((week) => week.water)) found.push(["water", oneMore(mean("water"))]);
  if (shown.length > 1 && before.some((week) => week.perfect)) found.push(["perfect", oneMore(mean("perfect"))]);
  return found;
}

const titles: Record<ChallengeKind, (target: number) => string> = {
  steps: (target) => `Walk ${formatNumber(target)} steps`,
  days: (target) => `Make ${target} days count`,
  distance: (target) => `Run ${formatKm(target)}`,
  water: (target) => `Reach your water goal on ${countOf(target, "day")}`,
  perfect: (target) => `Meet every goal on ${countOf(target, "day")}`,
};
const said = (kind: ChallengeKind, value: number) =>
  kind === "steps" ? formatNumber(value) : kind === "distance" ? formatKm(value) : countOf(value, "day");

/** How many weeks since a Monday long ago: which turn it is. */
const turnOf = (monday: string) => Math.round((Date.parse(monday) - Date.parse("2024-01-01")) / (7 * 86_400_000));

/**
 * This week's: what it is and how far it has got. The kinds take turns, those there is
 * something to go by for. In someone's first week, or back after a month away, it is days
 * that count: 3, or as many as there were left when they started. Null before anything was
 * ever logged, and for a start on the week's last day.
 */
export function weekChallenge(data: Data, scores: ReadonlyMap<string, DayScore>, today: string): Challenge | null {
  if (!firstDay(data)) return null;
  const monday = mondayOf(today);
  const choices = targets(data, scores, monday);
  // From the first day of the week with something, which is one of them already.
  const start = [...scores.keys()].filter((date) => date >= monday).sort()[0] ?? today;
  const [kind, target]: [ChallengeKind, number] = choices.length
    ? choices[turnOf(monday) % choices.length]
    : ["days", Math.min(3, 7 - weekOf(monday).indexOf(start))];
  if (target < 2 && kind === "days") return null;
  const value = weekTotals(data, scores, monday)[kind];
  return {
    kind,
    monday,
    title: titles[kind](target),
    value,
    target,
    share: Math.min(1, value / target),
    done: value >= target,
    line: `${said(kind, value)} so far`,
  };
}
