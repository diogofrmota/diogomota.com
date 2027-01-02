import type { APIRequestContext, Page } from "@playwright/test";
import { expect, newUser, signUp, test } from "./fixtures";

// What brings someone back to Fitness (docs/decisions/0047): ready-made routines, the
// days in a row and the rest days that keep them, what is celebrated, the weight to try
// next, the reminders, a week and a year to look back on, the muscles trained, and the
// days in a row on home.

/** Today in Lisbon, and `n` days before it. */
const lisbonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
const before = (date: string, n: number) =>
  new Date(Date.parse(`${date}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const daysAgo = (n: number) => before(lisbonToday(), n);

async function openFitness(page: Page, path = "/fitness") {
  await signUp(page, newUser(), `/signup?next=${encodeURIComponent(path)}`);
  await expect(page).toHaveURL(path);
}
async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(`/api/fitness${path}`, { data });
  expect(response.status(), path).toBe(201);
  return (await response.json()).data;
}
async function logDay(request: APIRequestContext, date: string, fields: object) {
  expect((await request.patch(`/api/fitness/days/${date}`, { data: fields })).status()).toBe(200);
}
const workout = (date: string, name: string, weightKg: number, more: object = {}) => ({
  date,
  name: "Push",
  exercises: [{ id: crypto.randomUUID(), name, sets: [8, 8].map((reps) => ({ reps, weightKg, done: true })) }],
  ...more,
});
const serverData = async (page: Page) => (await (await page.request.get("/api/fitness")).json()).data;
/** What is celebrated, as it is said to screen readers. */
const celebrated = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

test("someone new picks a ready-made plan, gets its routines, and can undo them", async ({ page }) => {
  await openFitness(page, "/fitness/workout");
  await page
    .getByRole("list", { name: "Ready-made plans" })
    .getByRole("button", { name: /^Push, pull, legs/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Ready-made routines" });
  await expect(dialog.getByRole("button", { name: "Push, pull, legs" })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "At home" }).click();
  await expect(dialog.getByRole("heading", { level: 3 })).toHaveText(["Home A", "Home B"]);
  await dialog.getByRole("button", { name: "Add 2 routines" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "Start Home A" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("heading", { name: "Plan your workouts" })).toBeVisible();
  await expect.poll(async () => (await serverData(page)).routines).toEqual([]);
});

test("the days in a row: a rest day keeps them, today is celebrated once, a harder goal takes none", async ({
  page,
}) => {
  await openFitness(page);
  // Eight that count, the first seven of them earning a rest day; yesterday was missed.
  for (let n = 9; n >= 2; n--) await logDay(page.request, daysAgo(n), { steps: 10_000 });
  await page.reload();
  const streak = page.getByRole("button", { name: /-day streak/ });
  await expect(streak).toContainText("8-day streak");
  await expect(streak).toContainText("Kept by a rest day");

  const water = page.getByRole("region", { name: "Water" });
  await water.getByRole("button", { name: "500 ml", exact: true }).click();
  for (let i = 0; i < 3; i++) await water.getByRole("button", { name: "500 ml", exact: true }).click();
  await expect(streak).toContainText("9-day streak");
  await expect(streak).toContainText("Today counts");
  // The level leads, and names the streak under it, or the streak leads: it is there either way.
  await expect(celebrated(page, "9-day streak")).toHaveCount(1);

  await streak.click();
  const sheet = page.getByRole("dialog", { name: "Your streak" });
  await expect(sheet).toContainText("Today counts. Your longest so far.");
  await expect(sheet.getByRole("region").or(sheet)).toContainText(["0 of 2"]);
  await page.goBack();
  await expect(sheet).toBeHidden();

  // A harder goal is from today on: the days before keep theirs, on their own page too.
  expect((await page.request.patch("/api/fitness/goals", { data: { steps: 15_000 } })).status()).toBe(200);
  await page.reload();
  await expect(streak).toContainText("9-day streak");
  await page
    .getByRole("navigation", { name: "Fitness", exact: true })
    .getByRole("button", { name: "Workout", exact: true })
    .click();
  const steps = page.getByRole("region", { name: "Steps", exact: true });
  await expect(steps).toContainText("0 of 15,000");
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(steps).toContainText("10,000 of 10,000");
});

test("the week's challenge, from what the weeks before came to; Choose cards takes it away", async ({ page }) => {
  await openFitness(page, "/fitness/workout");
  const challenge = page.getByRole("region").filter({ hasText: "This week’s challenge" });
  // As many steps each day of the three weeks before: this one asks for a little more, whichever it is of.
  for (let n = 21; n >= 1; n--) await logDay(page.request, daysAgo(n), { steps: 8000 });
  await page.reload();
  await expect(challenge).toBeVisible();
  await expect(challenge).toContainText(/last day|days left|Done/);
  await page.getByRole("button", { name: "Choose cards" }).click();
  const cards = page.getByRole("dialog", { name: "Choose cards" });
  await cards.getByRole("checkbox", { name: "The week’s challenge" }).uncheck();
  await cards.getByRole("button", { name: "Done" }).click();
  await expect(cards).toBeHidden();
  await expect(page.getByText("This week’s challenge")).toHaveCount(0);
});

test("a workout: the weight to try, its records and what was more than last time; the day counts", async ({ page }) => {
  await openFitness(page, "/fitness/workout");
  const routine = await post(page.request, "/routines", {
    name: "Push",
    exercises: [{ name: "Bench press", sets: 2, reps: 8 }],
  });
  await post(page.request, "/workouts", workout(daysAgo(3), "Bench press", 60, { routineId: routine.id }));
  await page.reload();
  await page.getByRole("button", { name: "Start Push" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Push" });
  await dialog.getByRole("button", { name: /Every rep done.\s*Try 62\.5 kg/ }).click();
  for (const set of [1, 2]) await expect(dialog.getByLabel(`Set ${set} weight in kg`)).toHaveValue("62.5");
  await expect(dialog.getByRole("button", { name: /Every rep done/ })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Set 1 done" }).click();
  await expect(celebrated(page, "New record")).toHaveCount(1);
  await dialog.getByRole("button", { name: "Set 2 done" }).click();
  await expect(dialog.getByText("40 kg more than last time")).toBeVisible();
  // Done seconds after it was started: how long it took says nothing, and isn't kept.
  await expect.poll(async () => (await serverData(page)).workouts[0].exercises[0].sets[1].done).toBe(true);
  expect((await serverData(page)).workouts[0].durationS).toBeNull();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/fitness");
  await expect(page.getByRole("button", { name: /-day streak/ })).toContainText("Today counts");
});

test("the reminders: all off until asked for, and kept with the account", async ({ page }) => {
  await openFitness(page, "/fitness?p=reminders");
  const dialog = page.getByRole("dialog", { name: "Reminders" });
  await expect(dialog.getByLabel("Remind me in the evening")).toHaveValue("");
  await expect(dialog.getByLabel("Remind me on the days I train")).toHaveCount(0);
  await dialog.getByLabel("Remind me in the evening").selectOption("20:30");
  await dialog.getByRole("button", { name: "Monday" }).click();
  await dialog.getByRole("button", { name: "Thursday" }).click();
  await dialog.getByLabel("Remind me on the days I train").selectOption("18:00");
  await expect
    .poll(async () => (await serverData(page)).settings)
    .toMatchObject({ eveningAt: "20:30", trainDays: [1, 4], trainAt: "18:00", recap: false });
  await page.reload();
  await expect(dialog.getByLabel("Remind me in the evening")).toHaveValue("20:30");
  await expect(dialog.getByRole("button", { name: "Thursday" })).toHaveAttribute("aria-pressed", "true");
});

test("last week offered on a Tuesday, to look back on and share; put off, it stays away", async ({ page }) => {
  // The last Tuesday there was, at noon.
  const back = (new Date(`${lisbonToday()}T12:00:00Z`).getUTCDay() + 5) % 7;
  const tuesday = daysAgo(back);
  await page.clock.setFixedTime(new Date(`${tuesday}T12:00:00Z`));
  // No share sheet: the picture is saved.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "canShare", { value: undefined }));
  await openFitness(page, "/fitness/stats");
  await post(page.request, "/workouts", workout(before(tuesday, 5), "Bench press", 60));
  await post(page.request, "/runs", { date: before(tuesday, 4), distanceM: 5000, durationS: 1500 });
  await page.reload();
  const offer = page.getByRole("region", { name: "Last week" });
  await expect(offer).toContainText("1 workout · 5 km run · 2 of 4 days counted");
  await offer.getByRole("button", { name: "Look back" }).click();
  const dialog = page.getByRole("dialog", { name: "Your week" });
  await expect(dialog).toContainText("1 of 3");
  const picture = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Share as a picture" }).click();
  expect((await picture).suggestedFilename()).toBe(`fitness-week-${before(tuesday, 8)}.png`);
  await expect(dialog.getByText("The picture is in your downloads.")).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  // Looked at: it isn't offered again.
  await expect(offer).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Days that counted" })).toBeVisible();
  await expect(offer).toHaveCount(0);
});

test("the muscles trained in Stats, a year to look back on, and the days in a row on home", async ({ page }) => {
  await openFitness(page);
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Fitness" })).toHaveCount(0);
  await post(page.request, "/workouts", workout(lisbonToday(), "Bench press", 60));
  await post(page.request, "/workouts", workout(lisbonToday(), "Sled drag", 40));
  await page.goto("/fitness/stats");
  await page.getByRole("group", { name: "Period" }).getByRole("button", { name: "Week" }).click();
  await page.getByRole("group", { name: "Show", exact: true }).getByRole("button", { name: "Lifting" }).click();
  const muscles = page.getByRole("region", { name: "Muscles trained" });
  await expect(muscles.getByRole("listitem")).toHaveText([
    "Chest2 sets",
    "Back0 sets",
    "Shoulders1 sets",
    "Arms1 sets",
    "Core0 sets",
    "Legs0 sets",
  ]);
  await expect(muscles).toContainText("aren’t known here: Sled drag.");

  await page.goto(`/fitness/stats?p=year:${lisbonToday().slice(0, 4)}`);
  await expect(page.getByRole("dialog", { name: `Your ${lisbonToday().slice(0, 4)}` })).toContainText("1 day trained");

  await page.goto("/");
  await expect(page.getByRole("region", { name: "Fitness" }).getByRole("link")).toHaveText([
    "1-day streakToday counts.",
  ]);
});
