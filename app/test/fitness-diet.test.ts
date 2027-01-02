import { describe, expect, test } from "vitest";
import {
  activities,
  againstMaintenance,
  isAdultsYear,
  kcalAverage,
  kcalDays,
  kcalOf,
  maintenanceKcal,
  maintenanceOn,
  mealLine,
  mealsOn,
  suggestMeals,
  weightOn,
} from "@/lib/fitness-diet";
import { streakOf, scoreDays } from "@/lib/fitness-goals";
import {
  activityLevels,
  completeFitness,
  emptyDay,
  hasHealthData,
  type FitnessData,
  type Maintenance,
  type Meal,
} from "@/lib/fitness-types";
import { maintenanceInput, mealCreate, mealPatch } from "@/lib/schemas";

// Diet's pure parts: the day's kcal, the average, what is suggested, and the daily maintenance.

let made = 0;
const meal = (date: string, title: string, kcal: number): Meal => {
  const at = `${date}T12:00:${String(++made % 60).padStart(2, "0")}.000Z`;
  return { id: `meal-${made}`, date, title, kcal, createdAt: at, updatedAt: at };
};
const rui: Maintenance = { sex: "male", birthYear: 1997, heightCm: 180, activity: "moderate" };
const weighed = (date: string, weightKg: number) => ({ ...emptyDay(date), weightKg });

describe("the daily maintenance", () => {
  test("Mifflin-St Jeor times how active they are, to the nearest 10", () => {
    // 10 × 80 + 6.25 × 180 - 5 × 30 + 5 = 1,780, × 1.55.
    expect(maintenanceKcal(rui, 80, "2027-01-02")).toBe(2760);
    // 10 × 60 + 6.25 × 165 - 5 × 37 - 161 = 1,285.25, × 1.2.
    const ana: Maintenance = { sex: "female", birthYear: 1990, heightCm: 165, activity: "sitting" };
    expect(maintenanceKcal(ana, 60, "2027-01-02")).toBe(1540);
    expect(activityLevels.map((level) => activities[level].factor)).toEqual([1.2, 1.375, 1.55, 1.725, 1.9]);
    // A year older, a little less.
    expect(maintenanceKcal(rui, 80, "2029-01-02")).toBeLessThan(2760);
  });

  test("goes by the weight of the day: the last logged by then, or the first after it", () => {
    const days = [weighed("2026-12-10", 82), emptyDay("2026-12-15"), weighed("2026-12-20", 80)];
    expect(
      ["2026-12-01", "2026-12-10", "2026-12-19", "2026-12-20", "2027-01-02"].map((on) => weightOn(days, on)),
    ).toEqual([82, 82, 82, 80, 80]);
    expect(weightOn([], "2027-01-02")).toBeNull();
    const data = { days, maintenance: rui, healthConsent: true };
    expect(maintenanceOn(data, "2027-01-02")).toBe(2760);
    expect(maintenanceOn(data, "2026-12-12")).toBeGreaterThan(2760);
    expect(maintenanceOn({ ...data, healthConsent: false }, "2027-01-02")).toBeNull();
    expect(maintenanceOn({ ...data, maintenance: null }, "2027-01-02")).toBeNull();
    expect(maintenanceOn({ ...data, days: [] }, "2027-01-02")).toBeNull();
  });

  test("is for adults, and its answers are health data", () => {
    expect(isAdultsYear(2009, "2027-01-02")).toBe(true);
    expect(isAdultsYear(2010, "2027-01-02")).toBe(false);
    expect(isAdultsYear(null, "2027-01-02")).toBe(false);
    expect(hasHealthData({ supplements: [], days: [], maintenance: rui })).toBe(true);
    const adult = new Date().getUTCFullYear() - 30;
    expect(maintenanceInput.safeParse({ maintenance: { ...rui, birthYear: adult } }).success).toBe(true);
    expect(maintenanceInput.safeParse({ maintenance: null }).data).toEqual({ maintenance: null });
    expect(maintenanceInput.safeParse({ maintenance: { ...rui, birthYear: adult + 20 } }).success).toBe(false);
    expect(maintenanceInput.safeParse({ maintenance: { ...rui, heightCm: 1.8 } }).success).toBe(false);
    expect(maintenanceInput.safeParse({}).success).toBe(false);
  });
});

describe("meals", () => {
  const meals = [
    meal("2026-12-30", "Porridge", 300),
    meal("2026-12-30", "Chicken and rice", 650),
    meal("2027-01-01", "porridge", 320),
    meal("2027-01-01", "Rice pudding", 400),
  ];

  test("a day's, its total and what that is next to the maintenance", () => {
    expect(mealsOn(meals, "2026-12-30").map(mealLine)).toEqual(["Porridge, 300 kcal", "Chicken and rice, 650 kcal"]);
    expect(kcalOf(mealsOn(meals, "2026-12-30"))).toBe(950);
    expect(kcalOf([])).toBe(0);
    expect(againstMaintenance(1450, 2310)).toBe("860 under maintenance");
    expect(againstMaintenance(3550, 2310)).toBe("1,240 over maintenance");
    expect(againstMaintenance(2310, 2310)).toBe("Right at maintenance");
  });

  test("the average leaves out the days without meals", () => {
    expect(kcalDays(meals)).toEqual([
      { date: "2026-12-30", kcal: 950 },
      { date: "2027-01-01", kcal: 720 },
    ]);
    expect(kcalAverage(meals, { from: "2026-12-28", to: "2027-01-03" })).toEqual({ kcal: 835, days: 2 });
    expect(kcalAverage(meals, { from: "2027-01-01", to: "2027-01-31" })).toEqual({ kcal: 720, days: 1 });
    expect(kcalAverage(meals, { from: "2026-11-01", to: "2026-11-30" })).toBeNull();
  });

  test("suggests the ones typed before, each once with its last kcal", () => {
    expect(suggestMeals(meals, "por")).toEqual([{ title: "porridge", kcal: 320 }]);
    // Those it starts, then those with a word it starts.
    expect(suggestMeals(meals, "rice").map(({ title }) => title)).toEqual(["Rice pudding", "Chicken and rice"]);
    expect(suggestMeals(meals, " ")).toEqual([]);
    expect(suggestMeals(meals, "pizza")).toEqual([]);
    const many = Array.from({ length: 9 }, (_, i) => meal("2027-01-01", `Soup ${i}`, 200));
    expect(suggestMeals(many, "soup")).toHaveLength(4);
  });

  test("a title and whole kcal, nothing else", () => {
    const date = "2027-01-01";
    expect(mealCreate.safeParse({ date, title: "  Porridge ", kcal: 320 }).data).toEqual({
      date,
      title: "Porridge",
      kcal: 320,
    });
    for (const wrong of [{ title: " " }, { title: "a".repeat(81) }, { kcal: 12.5 }, { kcal: -1 }, { kcal: 20_001 }])
      expect(mealCreate.safeParse({ date, title: "Porridge", kcal: 320, ...wrong }).success).toBe(false);
    expect(mealPatch.safeParse({ kcal: 0 }).data).toEqual({ kcal: 0 });
  });

  test("alone, they don't make a day count", () => {
    const data = completeFitness({
      ...{ routines: [], workouts: [], runs: [], supplements: [], days: [], healthConsent: false, meals },
    } as unknown as FitnessData);
    expect(streakOf(scoreDays(data, "2027-01-01"), "2027-01-01").current).toBe(0);
  });
});
