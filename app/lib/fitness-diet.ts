// What Fitness's Diet says of the kcal: a day's total, the average of a period, the
// meals suggested as one is typed, and the daily maintenance worked out from what the
// calculator was told. Kcal are only information: nothing here is a goal, and none of it
// counts for the days in a row, the levels or the challenges (docs/decisions/0049). Pure,
// so it is unit tested (test/).

import { within, type Range } from "./fitness-stats";
import {
  average,
  fitnessLimits,
  foldName,
  formatKcal,
  formatNumber,
  type ActivityLevel,
  type Day,
  type FitnessData,
  type Maintenance,
  type Meal,
  type MealFields,
} from "./fitness-types";

// --- Maintenance --------------------------------------------------------------------

/** How much someone moves, in plain words, and how many times what they burn at rest it comes to. */
export const activities: Record<ActivityLevel, { label: string; note: string; factor: number }> = {
  sitting: { label: "Mostly sitting", note: "Little or no exercise", factor: 1.2 },
  light: { label: "A little active", note: "Exercise 1 to 3 days a week", factor: 1.375 },
  moderate: { label: "Active", note: "Exercise 3 to 5 days a week", factor: 1.55 },
  very: { label: "Very active", note: "Hard exercise 6 or 7 days a week", factor: 1.725 },
  extreme: { label: "On the move all day", note: "Physical work, and training too", factor: 1.9 },
};

/**
 * The kcal a day that keep an adult's weight as it is, to the nearest 10: what is burned
 * at rest (Mifflin-St Jeor), times how much they move. An estimate: people differ by
 * a few hundred. The age is the one they reach that year.
 */
export function maintenanceKcal(
  { sex, birthYear, heightCm, activity }: Maintenance,
  weightKg: number,
  date: string,
): number {
  const age = Number(date.slice(0, 4)) - birthYear;
  const atRest = 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === "male" ? 5 : -161);
  return Math.max(0, Math.round((atRest * activities[activity].factor) / 10) * 10);
}

/** The body weight to go by on a day: the last logged by then, or the first after it; null with none. */
export function weightOn(days: readonly Day[], date: string): number | null {
  let found: number | null = null;
  for (const day of days) {
    if (day.weightKg === null) continue;
    if (day.date > date) return found ?? day.weightKg;
    found = day.weightKg;
  }
  return found;
}

/** The daily maintenance as it was on a day, with the body weight of then; null until the calculator is filled in and a weight logged. */
export function maintenanceOn(
  data: Pick<FitnessData, "days" | "maintenance" | "healthConsent">,
  date: string,
): number | null {
  if (!data.healthConsent || !data.maintenance) return null;
  const weightKg = weightOn(data.days, date);
  return weightKg === null ? null : maintenanceKcal(data.maintenance, weightKg, date);
}

/** Whether a year of birth, typed, is an adult's, whom the formula is for. */
export const isAdultsYear = (year: number | null, today: string): year is number =>
  year !== null && year >= fitnessLimits.birthYearMin && Number(today.slice(0, 4)) - year >= fitnessLimits.adultAge;

// --- A day, and a period ---------------------------------------------------------------

/** A day's meals, in the order they were added. */
export const mealsOn = (meals: readonly Meal[], date: string): Meal[] => meals.filter((meal) => meal.date === date);

export const kcalOf = (meals: readonly Pick<Meal, "kcal">[]): number => meals.reduce((sum, { kcal }) => sum + kcal, 0);

/** "860 under maintenance", "240 over maintenance": said as it is, neither good nor bad. */
export function againstMaintenance(kcal: number, maintenance: number): string {
  const over = kcal - maintenance;
  if (!over) return "Right at maintenance";
  return over > 0 ? `${formatNumber(over)} over maintenance` : `${formatNumber(-over)} under maintenance`;
}

/** The kcal of each day with a meal, oldest first. */
export function kcalDays(meals: readonly Meal[]): { date: string; kcal: number }[] {
  const byDay = new Map<string, number>();
  for (const { date, kcal } of meals) byDay.set(date, (byDay.get(date) ?? 0) + kcal);
  return [...byDay].map(([date, kcal]) => ({ date, kcal })).sort((a, b) => a.date.localeCompare(b.date));
}

/** A range's average kcal a day, over its days with a meal (the others say nothing of what was eaten); null without any. */
export function kcalAverage(meals: readonly Meal[], range: Range): { kcal: number; days: number } | null {
  const days = kcalDays(meals).filter((day) => within(day.date, range));
  const mean = average(days.map(({ kcal }) => kcal));
  return mean === null ? null : { kcal: Math.round(mean), days: days.length };
}

/** "Porridge, 320 kcal". */
export const mealLine = ({ title, kcal }: MealFields) => `${title}, ${formatKcal(kcal)}`;

// --- As one is typed ------------------------------------------------------------------

/**
 * The user's earlier meals that what is typed may be, each once, with the kcal it had
 * last: those it starts first, then those with a word it starts, the latest eaten first.
 */
export function suggestMeals(meals: readonly Meal[], typed: string, most = 4): MealFields[] {
  const wanted = foldName(typed);
  if (!wanted) return [];
  const seen = new Set<string>();
  const starts: MealFields[] = [];
  const within: MealFields[] = [];
  for (const { title, kcal } of meals.toReversed()) {
    const name = foldName(title);
    if (seen.has(name)) continue;
    seen.add(name);
    if (name.startsWith(wanted)) starts.push({ title, kcal });
    else if (name.includes(` ${wanted}`)) within.push({ title, kcal });
  }
  return [...starts, ...within].slice(0, most);
}
