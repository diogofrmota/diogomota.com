import { describe, expect, test } from "vitest";
import { datePlus } from "@/lib/calendar";
import { weekChallenge, type Challenge } from "@/lib/fitness-challenge";
import { scoreDays } from "@/lib/fitness-goals";
import { momentsOf } from "@/lib/fitness-moments";
import {
  defaultGoals,
  defaultSettings,
  emptyDay,
  type Day,
  type FitnessData,
  type Run,
  type HideableCard,
} from "@/lib/fitness-types";

// 7 December 2026 and every 7 days from it are Mondays.
const monday = "2026-12-28";
const dataOf = (fields: Partial<FitnessData>): FitnessData => ({
  ...{ routines: [], workouts: [], runs: [], supplements: [], healthConsent: false, days: [], earlierGoals: [] },
  ...{
    goals: defaultGoals,
    settings: defaultSettings,
    races: [],
    liftGoals: [],
    meals: [],
    maintenance: null,
    ...fields,
  },
});
const day = (date: string, fields: Partial<Day>): Day => ({ ...emptyDay(date), ...fields });
const run = (date: string, distanceM: number): Run => ({
  ...{ id: date, date, distanceM, durationS: 1500, notes: "", kind: "training", name: "", goalPaceS: null },
  ...{ raceId: null, createdAt: `${date}T09:00:00Z`, updatedAt: `${date}T09:00:00Z` },
});
/** The first `count` days of each of the weeks before a Monday. */
const weeksBefore = (from: string, weeks: number, count: number, fields: Partial<Day>) =>
  Array.from({ length: weeks * 7 }, (_, i) => datePlus(from, i - weeks * 7))
    .filter((_, i) => i % 7 < count)
    .map((date) => day(date, fields));
const on = (data: FitnessData, today: string) => weekChallenge(data, scoreDays(data, today), today);
/** Each kind there is over the next weeks, as one keeps on doing the same. */
function kindsOver(weeks: number, dataFor: (from: string) => FitnessData): Record<string, Challenge> {
  const found: Record<string, Challenge> = {};
  for (let i = 0; i < weeks; i++) {
    const from = datePlus(monday, 7 * i);
    const challenge = on(dataFor(from), from);
    if (challenge) found[challenge.kind] = challenge;
  }
  return found;
}

describe("the week's challenge", () => {
  test("the first week: days that count, no more than are left of it, the first of them done already", () => {
    expect(on(dataOf({}), monday)).toBeNull();
    const started = dataOf({ days: [day(monday, { steps: 10_000 })] });
    expect(on(started, monday)).toMatchObject({
      ...{ kind: "days", title: "Make 3 days count", value: 1, target: 3, done: false },
      line: "1 day so far",
    });
    // Started on Saturday: two days are left. On Sunday: none to aim for.
    const saturday = dataOf({ days: [day(datePlus(monday, 5), { steps: 10_000 })] });
    expect(on(saturday, datePlus(monday, 5))).toMatchObject({ target: 2 });
    expect(on(dataOf({ days: [day(datePlus(monday, 6), { steps: 10_000 })] }), datePlus(monday, 6))).toBeNull();
    // Back after months: the same start, from the day they are back.
    const back = dataOf({ days: [day("2026-06-01", { steps: 10_000 })] });
    expect(on(back, datePlus(monday, 1))).toMatchObject({ kind: "days", target: 3, value: 0 });
  });

  test("each kind takes its turn, a little over what was done lately, always with a day free", () => {
    const found = kindsOver(10, (from) =>
      dataOf({
        days: weeksBefore(from, 4, 5, { steps: 10_000, waterMl: 2000 }),
        runs: [-3, -10, -17].map((days) => run(datePlus(from, days), 10_000)),
      }),
    );
    expect(Object.keys(found).sort()).toEqual(["days", "distance", "perfect", "steps", "water"]);
    expect(found.steps).toMatchObject({ title: "Walk 53,000 steps", target: 53_000, value: 0 });
    expect(found.days).toMatchObject({ title: "Make 6 days count", target: 6 });
    expect(found.distance).toMatchObject({ title: "Run 11 km", target: 11_000 });
    expect(found.water).toMatchObject({ title: "Reach your water goal on 6 days" });
    expect(found.perfect).toMatchObject({ title: "Meet every goal on 6 days" });

    // Every day of every week: still not all seven.
    const always = kindsOver(10, (from) => dataOf({ days: weeksBefore(from, 4, 7, { steps: 10_000, waterMl: 2000 }) }));
    expect([always.days.target, always.water.target, always.perfect.target]).toEqual([6, 6, 6]);
    // One run isn't something to go by.
    expect(always.distance).toBeUndefined();
  });

  test("nothing of a hidden card's, and it stays the same all week", () => {
    const hidden: HideableCard[] = ["steps"];
    const settings = { ...defaultSettings, hiddenCards: hidden };
    const found = kindsOver(10, (from) =>
      dataOf({ settings, days: weeksBefore(from, 4, 5, { steps: 10_000, waterMl: 2000 }) }),
    );
    // With only water's goal left, meeting every goal would be the same as water's.
    expect(Object.keys(found).sort()).toEqual(["days", "water"]);

    const before = weeksBefore(monday, 4, 4, { steps: 9000, waterMl: 2000 });
    const all = Array.from({ length: 7 }, (_, i) => {
      const today = datePlus(monday, i);
      const days = Array.from({ length: i + 1 }, (_, n) => day(datePlus(monday, n), { steps: 20_000, waterMl: 2000 }));
      const { title, target } = on(dataOf({ days: [...before, ...days] }), today)!;
      return `${title}: ${target}`;
    });
    expect(new Set(all).size).toBe(1);
  });

  test("done, it is celebrated once in the week, and not when its card is hidden", () => {
    const days = [0, 1, 2].map((n) => day(datePlus(monday, n), { steps: 10_000 }));
    const today = datePlus(monday, 2);
    const moments = (data: FitnessData) =>
      momentsOf(data, scoreDays(data, today), today).filter(({ kind }) => kind === "challenge");
    expect(moments(dataOf({ days }))).toEqual([
      {
        ...{ key: `challenge:${monday}`, kind: "challenge", title: "Challenge complete" },
        text: "Make 3 days count: done. A new one comes on Monday.",
      },
    ]);
    expect(moments(dataOf({ days: days.slice(1) }))).toEqual([]);
    const settings = { ...defaultSettings, hiddenCards: ["challenge" as const] };
    expect(moments(dataOf({ days, settings }))).toEqual([]);
  });
});
