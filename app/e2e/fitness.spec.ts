import type { APIRequestContext, Page } from "@playwright/test";
import { withDatabase } from "./db";
import { exportedData } from "./export";
import { expect, newUser, signUp, test } from "./fixtures";
import { otherPerson } from "./shows";

// The Fitness app (/fitness): a routine made, started at the gym and its sets
// logged (the last time's weights, a personal record), Diet's meals, kcal calculator, water,
// body weight and supplements (and home's count of them), a day gone by filled in later, a run with its pace,
// the history and records, exercises renamed and counted in reps or time, the
// rest timer, the cards chosen, the steps and goals of the day and the week, a race
// planned and its result, a lift's goal reached, and the API's rules: only your own data, and what
// it refuses.

const tab = (page: Page, view: "Diet" | "Workout" | "Stats") =>
  page.getByRole("navigation", { name: "Fitness", exact: true }).getByRole("button", { name: view, exact: true });

/** Today in Lisbon, and `n` days before it: the app's days. */
const lisbonToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
const daysAgo = (n: number) =>
  new Date(Date.parse(`${lisbonToday()}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

async function openFitness(page: Page, path = "/fitness") {
  await signUp(page, newUser(), `/signup?next=${encodeURIComponent(path)}`);
  await expect(page).toHaveURL(path);
}

/** Allows body weight and supplements to be kept, as Diet's Allow does. */
async function allowHealthData(request: APIRequestContext) {
  expect((await request.patch("/api/fitness/health-consent", { data: { allowed: true } })).status()).toBe(200);
}

async function post(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(`/api/fitness${path}`, { data });
  expect(response.status(), `${path} ${JSON.stringify(data)}`).toBe(201);
  return (await response.json()).data;
}

/** The day's workouts and runs, on Workout. */
const training = (page: Page) => page.getByRole("region", { name: "Training" });

/** What the server has now. */
const serverData = async (page: Page) => (await (await page.request.get("/api/fitness")).json()).data;

/** Waits for the next change the app sends to the API. */
const changeSent = (page: Page, method: string, path: RegExp) =>
  page.waitForResponse((r) => path.test(new URL(r.url()).pathname) && r.request().method() === method);

test("a routine: made, started at the gym, its sets logged with the last time's weights, a record on the way", async ({
  page,
}) => {
  await openFitness(page, "/fitness/workout");
  await expect(page.getByRole("heading", { name: "Plan your workouts" })).toBeVisible();
  await page.getByRole("button", { name: "Create your first routine" }).click();
  const form = page.getByRole("dialog", { name: "New routine" });
  await expect(page).toHaveURL("/fitness/workout?p=new-routine");

  // A name and an exercise are needed; Save says what to fix.
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Enter a name, like Push day.")).toBeVisible();
  await expect(form.getByText("Add at least one exercise.")).toBeVisible();

  await form.getByLabel("Name").fill("Push day");
  await form.getByLabel("Exercise 1", { exact: true }).fill("Bench press");
  await form.getByLabel("Reps of exercise 1").fill("8");
  await form.getByRole("button", { name: "Add exercise" }).click();
  await form.getByLabel("Exercise 2", { exact: true }).fill("Dips");
  await form.getByLabel("Sets of exercise 2").fill("2");
  await form.getByLabel("Reps of exercise 2").fill("0");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Enter from 1 to 100 reps.")).toBeVisible();
  await form.getByLabel("Reps of exercise 2").fill("12");
  // Moved first, then back down.
  await form.getByRole("button", { name: "Move exercise 2 up" }).click();
  await expect(form.getByLabel("Exercise 1", { exact: true })).toHaveValue("Dips");
  await form.getByRole("button", { name: "Move exercise 1 down" }).click();
  await expect(form.getByLabel("Exercise 1", { exact: true })).toHaveValue("Bench press");
  const saved = changeSent(page, "POST", /^\/api\/fitness\/routines$/);
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  expect((await saved).status()).toBe(201);
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Push day" }) });
  await expect(card.getByRole("listitem")).toHaveText(["Bench press3 × 8", "Dips2 × 12"]);

  // Last week's session, from another device.
  await post(page.request, "/workouts", {
    date: daysAgo(7),
    name: "Push day",
    exercises: [
      {
        id: crypto.randomUUID(),
        name: "bench press",
        sets: [
          { reps: 8, weightKg: 60, done: true },
          { reps: 7, weightKg: 60, done: true },
        ],
      },
    ],
  });
  // The page shows what it kept from before at once: Start once the new session has loaded.
  const loaded = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/fitness");
  await page.reload();
  await loaded;

  // Started: its sets at its reps and the last time's weights, none done yet.
  await training(page).getByRole("button", { name: "Start Push day" }).click();
  const workout = page.getByRole("dialog", { name: "Push day" });
  await expect(page).toHaveURL(/\/fitness\/workout\?p=workout%3A[0-9a-f-]{36}$/);
  const bench = workout.getByRole("region", { name: "Bench press" });
  await expect(bench).toContainText("60 kg × 8, 7");
  await expect(bench.getByLabel("Set 1 weight in kg")).toHaveValue("60");
  await expect(bench.getByLabel("Set 3 weight in kg")).toHaveValue("60");
  await expect(bench.getByLabel("Set 1 reps")).toHaveValue("8");
  await expect(workout).toContainText("2 exercises · 0 of 5 sets");

  // A heavier first set, ticked off: a personal record.
  await bench.getByLabel("Set 1 weight in kg").fill("62,5");
  const ticked = changeSent(page, "PATCH", /^\/api\/fitness\/workouts\//);
  await bench.getByRole("button", { name: "Set 1 done" }).click();
  await expect(bench.getByRole("button", { name: "Set 1 done" })).toHaveAttribute("aria-pressed", "true");
  expect((await ticked).status()).toBe(200);
  await expect(bench.getByLabel("Set 1 weight in kg")).toHaveValue("62.5");
  await expect(workout).toContainText("2 exercises · 1 of 5 sets · 500 kg");
  await expect(workout.getByText("A personal record", { exact: true })).toBeVisible();
  await expect(bench.getByRole("rowheader", { name: /^1 ?, a personal record$/ })).toBeVisible();
  await bench.getByRole("button", { name: "Set 2 done" }).click();
  await expect(workout).toContainText("2 of 5 sets");

  // Add set copies the last; Remove set takes it off.
  await bench.getByRole("button", { name: "Add set to Bench press" }).click();
  await expect(bench.getByLabel("Set 4 weight in kg")).toHaveValue("62.5");
  await bench.getByRole("button", { name: "Remove set from Bench press" }).click();
  await expect(bench.getByLabel("Set 4 weight in kg")).toHaveCount(0);

  // An exercise added; one removed waits for its Undo, here in the workout.
  await workout.getByLabel("Add an exercise").fill("Squat");
  await workout.getByLabel("Add an exercise").press("Enter");
  const squat = workout.getByRole("region", { name: "Squat" });
  await expect(squat.getByLabel("Set 1 reps")).toHaveValue("");
  await squat.getByRole("button", { name: "Remove Squat" }).click();
  await expect(workout.getByRole("status").filter({ hasText: "Squat removed." })).toBeVisible();
  await expect(squat).toHaveCount(0);
  await workout.getByRole("button", { name: "Undo" }).click();
  await expect(squat).toBeVisible();

  // All of it is saved: a reload opens the workout as it was.
  await expect
    .poll(async () => {
      const today = (await serverData(page)).workouts.find((w: { date: string }) => w.date === lisbonToday());
      return today?.exercises.map((e: { name: string; sets: unknown[] }) => [e.name, e.sets.length]);
    })
    .toEqual([
      ["Bench press", 3],
      ["Dips", 2],
      ["Squat", 1],
    ]);
  await page.reload();
  await expect(workout.getByRole("region", { name: "Bench press" }).getByLabel("Set 1 weight in kg")).toHaveValue(
    "62.5",
  );
  await expect(workout.getByRole("region", { name: "Squat" })).toBeVisible();
  await workout.getByRole("button", { name: "Continue later" }).click();
  await expect(workout).toBeHidden();

  // It is the first thing there, and Stats has the record.
  const going = page.getByRole("region", { name: "Push day" });
  await expect(going).toContainText("2 of 6 sets");
  await expect(going.getByRole("button", { name: "Continue workout" })).toBeVisible();
  await tab(page, "Stats").click();
  const records = page.getByRole("list", { name: "Lifts" });
  await expect(records.getByRole("button", { name: /^Bench press\s*62\.5 kg × 8/ })).toBeVisible();
  // Its charts are on their own side.
  await page.getByRole("group", { name: "Show", exact: true }).getByRole("button", { name: "Lifting" }).click();
  await expect(page.getByRole("combobox", { name: "Exercise" })).toHaveValue("bench press");

  // A routine deleted waits for its Undo; the workouts started from it stay.
  await tab(page, "Workout").click();
  await page.getByRole("button", { name: "Edit Push day" }).click();
  await page.getByRole("dialog", { name: "Edit routine" }).getByRole("button", { name: "Delete routine" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Deleted “Push day”" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Plan your workouts" })).toBeVisible();
  const deleted = changeSent(page, "DELETE", /^\/api\/fitness\/routines\//);
  expect((await deleted).status()).toBe(200);
  const data = await serverData(page);
  expect(data.routines).toEqual([]);
  expect(data.workouts).toHaveLength(2);
});

test("a set typed in a workout is saved when it's closed or loaded again with the field still open", async ({
  page,
}) => {
  await openFitness(page, "/fitness/workout");
  const { id } = await post(page.request, "/workouts", {
    date: lisbonToday(),
    name: "Push day",
    exercises: [{ id: crypto.randomUUID(), name: "Bench press", sets: [{ reps: 8, weightKg: 60, done: false }] }],
  });
  const kg = page.getByRole("dialog", { name: "Push day" }).getByLabel("Set 1 weight in kg");
  const weight = async () =>
    (await serverData(page)).workouts.find((w: { id: string }) => w.id === id).exercises[0].sets[0].weightKg;
  await page.goto(`/fitness/workout?p=workout:${id}`);

  await kg.fill("62,5");
  await page.keyboard.press("Escape");
  await expect(kg).toHaveCount(0);
  await expect.poll(weight).toBe(62.5);

  await page.goto(`/fitness/workout?p=workout:${id}`);
  await kg.fill("65");
  await page.reload();
  await expect(kg).toHaveValue("65");
  await expect.poll(weight).toBe(65);
});

test("a workout gone on with: Continue, a tick that asks for the reps, the rest timer, and Undo for a set removed", async ({
  page,
}) => {
  await openFitness(page, "/fitness/workout");
  await page.getByRole("button", { name: "Start workout" }).click();
  await page
    .getByRole("dialog", { name: "Start a workout" })
    .getByRole("button", { name: "Start without a routine" })
    .click();
  const workout = page.getByRole("dialog", { name: "Workout", exact: true });
  await workout.getByLabel("Add an exercise").fill("Pull-up");
  // One that is known isn't asked about: counted in reps, with a weight added or none.
  await expect(workout.getByLabel("Counted in")).toHaveCount(0);
  await workout.getByRole("button", { name: "Add", exact: true }).click();
  const pullUp = workout.getByRole("region", { name: "Pull-up" });
  // Typed isn't done: it says what counts, until a set is ticked.
  await expect(workout.getByText("only ticked sets count")).toBeVisible();
  const tick = pullUp.getByRole("button", { name: "Set 1 done" });

  // Without reps it wouldn't count, so it isn't done.
  await tick.click();
  await expect(pullUp.getByText("Enter how many reps you did, then tick it.")).toBeVisible();
  await expect(tick).toHaveAttribute("aria-pressed", "false");
  await expect(pullUp.getByLabel("Set 1 reps")).toBeFocused();
  await pullUp.getByLabel("Set 1 reps").fill("8");
  await tick.click();
  await expect(tick).toHaveAttribute("aria-pressed", "true");

  await expect(workout.getByText("only ticked sets count")).toHaveCount(0);

  // The rest starts, and goes on after a reload.
  const timer = workout.getByRole("timer");
  await expect(timer).toHaveText(/^1:[12]\d$/);
  await page.reload();
  await expect(timer).toHaveText(/^1:[12]\d$/);
  await workout.getByRole("button", { name: "Skip" }).click();
  await expect(timer).toHaveCount(0);

  // Off, a tick doesn't start it.
  await workout.getByRole("button", { name: "Rest timer: 1:30" }).click();
  const rest = page.getByRole("dialog", { name: "Rest timer" });
  await rest.getByLabel("Rest between sets").selectOption("Off");
  await rest.getByRole("button", { name: "Done" }).click();
  await expect(workout.getByRole("button", { name: "Rest timer: off" })).toBeVisible();
  await pullUp.getByRole("button", { name: "Add set to Pull-up" }).click();
  await pullUp.getByRole("button", { name: "Set 2 done" }).click();
  await expect(workout).toContainText("1 exercise · 2 sets");
  await expect(timer).toHaveCount(0);

  // A finished set removed comes back as it was.
  await pullUp.getByRole("button", { name: "Remove set from Pull-up" }).click();
  await expect(workout).toContainText("1 exercise · 1 set");
  await workout.getByRole("button", { name: "Undo" }).click();
  await expect(pullUp.getByRole("button", { name: "Set 2 done" })).toHaveAttribute("aria-pressed", "true");

  // A filled field tapped: what is typed takes its place.
  await pullUp.getByLabel("Set 1 reps").click();
  await expect
    .poll(() =>
      pullUp.getByLabel("Set 1 reps").evaluate((field: HTMLInputElement) => [field.selectionStart, field.selectionEnd]),
    )
    .toEqual([0, 1]);
  await page.keyboard.type("9");
  await expect(pullUp.getByLabel("Set 1 reps")).toHaveValue("9");
  await pullUp.getByRole("button", { name: "Add set to Pull-up" }).click();
  await workout.getByRole("button", { name: "Continue later" }).click();

  // Not finished: Continue, and Start another asks first.
  await page.getByRole("button", { name: "Start another" }).click();
  const start = page.getByRole("dialog", { name: "Start a workout" });
  await expect(start).toContainText("Workout isn’t finished: 1 exercise · 2 of 3 sets.");
  await start.getByRole("button", { name: "Continue workout" }).click();
  await expect(pullUp).toBeVisible();
  await workout.getByRole("button", { name: "Continue later" }).click();
  await page.getByRole("button", { name: "Continue workout" }).click();
  await expect(pullUp).toBeVisible();
  expect((await serverData(page)).workouts).toHaveLength(1);
});

test("an exercise renamed keeps its history, one with that name asked about first; a routine asks which it is", async ({
  page,
}) => {
  await openFitness(page, "/fitness/workout");
  const session = (n: number, name: string, weightKg: number) =>
    post(page.request, "/workouts", {
      date: daysAgo(n),
      name: "Push day",
      exercises: [{ id: crypto.randomUUID(), name, sets: [{ reps: 8, weightKg, done: true }] }],
    });
  await session(9, "Bench", 50);
  await session(7, "Flat bench", 60);
  await post(page.request, "/routines", { name: "Push day", exercises: [{ name: "Bench", sets: 3, reps: 8 }] });
  const names = async () =>
    (await serverData(page)).workouts.map((w: { exercises: { name: string }[] }) => w.exercises[0].name);

  // From a routine: the same exercise under a new name.
  await page.goto("/fitness/workout");
  await page.getByRole("button", { name: "Edit Push day" }).click();
  const routine = page.getByRole("dialog", { name: "Edit routine" });
  await routine.getByLabel("Exercise 1", { exact: true }).fill("Barbell bench");
  await routine.getByRole("button", { name: "Save" }).click();
  await expect(routine.getByText("“Bench” is now “Barbell bench”. Is it the same exercise?")).toBeFocused();
  await routine.getByRole("button", { name: "The same exercise" }).click();
  await expect(routine).toBeHidden();
  await expect.poll(names).toEqual(["Flat bench", "Barbell bench"]);

  // From Stats, to a name another has: asked first.
  await page.goto("/fitness/stats?p=exercise:Flat%20bench");
  const exercise = page.getByRole("dialog", { name: "Edit exercise" });
  await exercise.getByLabel("Name").fill("Barbell bench");
  await exercise.getByRole("button", { name: "Save" }).click();
  await expect(exercise.getByText("You already have “Barbell bench”.")).toBeVisible();
  await exercise.getByRole("button", { name: "Put them together" }).click();
  await expect(exercise).toBeHidden();
  await expect.poll(names).toEqual(["Barbell bench", "Barbell bench"]);
  await expect(page.getByRole("list", { name: "Lifts" }).getByRole("button")).toHaveText(/^Barbell bench60 kg × 8/);
});

test("someone new: whose the goals are, no to the health data, and a workout with nothing in it isn't kept", async ({
  page,
}) => {
  await openFitness(page);
  const habits = page.getByRole("region", { name: "Daily habits" });
  await expect(habits).toContainText("Meet 1 goal, or train");
  await habits.getByRole("button", { name: "Change goals" }).click();
  const goals = page.getByRole("dialog", { name: "Your goals" });
  await expect(goals).toContainText("These are only a start.");
  await page.keyboard.press("Escape");
  await expect(goals).toBeHidden();

  // Not now takes the card away, for good; Choose cards has it back.
  const health = page.getByRole("region", { name: "Body weight and supplements" });
  const saved = changeSent(page, "PATCH", /^\/api\/fitness\/settings$/);
  await health.getByRole("button", { name: "Not now" }).click();
  expect((await saved).status()).toBe(200);
  await expect(health).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Choose cards" })).toBeFocused();
  await page.reload();
  await expect(habits).toBeVisible();
  await expect(health).toHaveCount(0);

  // The first routine is one tap from Start workout.
  await tab(page, "Workout").click();
  await page.getByRole("button", { name: "Start workout" }).click();
  const start = page.getByRole("dialog", { name: "Start a workout" });
  await start.getByRole("button", { name: "Make a routine first" }).click();
  await expect(page.getByRole("dialog", { name: "New routine" })).toBeVisible();
  await page.goBack();

  // Started and closed with nothing in it: it isn't in progress.
  await page.getByRole("button", { name: "Start workout" }).click();
  await start.getByRole("button", { name: "Start without a routine" }).click();
  const workout = page.getByRole("dialog", { name: "Workout", exact: true });
  await workout.getByRole("button", { name: "Continue later" }).click();
  await expect(workout).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue workout" })).toHaveCount(0);
  await expect.poll(async () => (await serverData(page)).workouts).toEqual([]);
});

test("a card that folds keeps the focus, however late it is drawn", async ({ page }) => {
  await openFitness(page);
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  const weight = page.getByRole("region", { name: "Body weight" });
  await weight.getByLabel("Body weight in kg").fill("78");
  // A slow device: the next frame comes before React has drawn the change.
  await page.evaluate(() => {
    const frame = window.requestAnimationFrame.bind(window);
    let within = false;
    window.requestAnimationFrame = (callback) => {
      if (within) return frame(callback);
      within = true;
      try {
        callback(performance.now());
      } finally {
        within = false;
      }
      return 0;
    };
  });
  await weight.getByRole("button", { name: "Log 78 kg" }).click();
  const folded = weight.getByRole("button", { name: /^Body weight/, expanded: false });
  await expect(folded).toBeFocused();
  await folded.press("Enter");
  const less = weight.getByRole("button", { name: "Show less" });
  await expect(less).toBeFocused();
  await less.press("Enter");
  await expect(folded).toBeFocused();
  // Shown again after another tab, it doesn't take the focus back.
  await tab(page, "Workout").click();
  await expect(weight).toBeHidden();
  await tab(page, "Diet").click();
  await expect(folded).toBeVisible();
  await expect(folded).not.toBeFocused();
});

test("the day's cards: hidden and shown again, kept with the account", async ({ page }) => {
  await openFitness(page);
  const water = page.getByRole("region", { name: "Water" });
  await expect(water).toBeVisible();
  await page.getByRole("button", { name: "Choose cards" }).click();
  const cards = page.getByRole("dialog", { name: "Choose cards" });
  const saved = changeSent(page, "PATCH", /^\/api\/fitness\/settings$/);
  await cards.getByRole("checkbox", { name: "Water" }).uncheck();
  expect((await saved).status()).toBe(200);
  await cards.getByRole("button", { name: "Done" }).click();
  await expect(water).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("region", { name: "Meals" })).toBeVisible();
  await expect(water).toHaveCount(0);
  await page.getByRole("button", { name: "Choose cards" }).click();
  await cards.getByRole("checkbox", { name: "Water" }).check();
  await cards.getByRole("button", { name: "Done" }).click();
  await expect(water).toBeVisible();
});

test("Diet: water, body weight and supplements, day by day; home counts what's left to take", async ({ page }) => {
  await openFitness(page);
  await expect(page.getByRole("heading", { level: 2, name: "Today" })).toBeVisible();
  // Body weight and supplements are asked about first: they can say something about their health.
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 3 })).toHaveText(["Meals", "Water", "Body weight and supplements"]);
  const allowed = changeSent(page, "PATCH", /^\/api\/fitness\/health-consent$/);
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  expect((await allowed).status()).toBe(200);
  // The meals first.
  await expect(page.getByRole("main").getByRole("heading", { level: 3 })).toHaveText([
    "Meals",
    "Water",
    "Supplements",
    "Body weight",
  ]);
  const water = page.getByRole("region", { name: "Water" });
  await expect(water).toContainText("0 of 2,000 ml");
  await water.getByRole("button", { name: "250 ml", exact: true }).click();
  await water.getByRole("button", { name: "500 ml", exact: true }).click();
  await water.getByRole("button", { name: "250 ml", exact: true }).click();
  await expect(water).toContainText("1,000 of 2,000 ml");
  await water.getByRole("button", { name: "250 ml less" }).click();
  await expect(water).toContainText("750 of 2,000 ml");

  const weight = page.getByRole("region", { name: "Body weight" });
  await expect(weight).toContainText("Weigh yourself at the same time each day");
  await weight.getByLabel("Body weight in kg").fill("78,4");
  await weight.getByRole("button", { name: "Log 78.4 kg" }).click();
  // Logged, the card folds to a line, green, focus on it; opened, all of it, until Show less.
  const folded = weight.getByRole("button", { name: /^Body weight/, expanded: false });
  await expect(folded).toHaveText(/^Body weight\s*78\.4 kg$/);
  await expect(folded).toBeFocused();
  await expect(weight).toHaveAttribute("data-done");
  await folded.click();
  await expect(weight).toContainText("Your first weigh-in.");
  await weight.getByRole("button", { name: "Show less" }).click();
  await expect(folded).toBeFocused();

  // The day before has its own log.
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Yesterday" })).toBeVisible();
  await expect(water).toContainText("0 of 2,000 ml");
  await weight.getByLabel("Body weight in kg").fill("79");
  await weight.getByRole("button", { name: "Log 79 kg" }).click();
  await expect(page.getByRole("button", { name: "Next day" })).toBeEnabled();
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page.getByRole("button", { name: "Next day" })).toBeDisabled();
  // The change since the day before.
  await expect(folded).toHaveText(/−0\.6 kg since /);

  // The goal.
  await water.getByRole("button", { name: "Goal 2,000 ml" }).click();
  const goals = page.getByRole("dialog", { name: "Your goals" });
  await goals.getByLabel("Water in ml").fill("100");
  await goals.getByRole("button", { name: "Save" }).click();
  await expect(goals.getByText("Enter from 250 to 10,000 ml.")).toBeVisible();
  await goals.getByLabel("Water in ml").fill("2500");
  await goals.getByRole("button", { name: "Save" }).click();
  await expect(goals).toBeHidden();
  await expect(water).toContainText("750 of 2,500 ml");

  // Supplements: added, ticked off; home counts the ones left today.
  const supplements = page.getByRole("region", { name: "Supplements" });
  await supplements.getByRole("button", { name: "Add supplements" }).click();
  const list = page.getByRole("dialog", { name: "Supplements" });
  await list.getByRole("button", { name: "Add", exact: true }).click();
  await expect(list.getByText("Enter the supplement's name, like Creatine.")).toBeVisible();
  // By name only.
  await expect(list.getByRole("textbox")).toHaveCount(1);
  for (const name of ["Creatine", "Vitamin D", "Magnesium"]) {
    await list.getByLabel("Name").fill(name);
    await list.getByRole("button", { name: "Add", exact: true }).click();
  }
  await expect(list.getByRole("list", { name: "Your supplements" }).getByRole("listitem")).toHaveCount(3);
  // Removed at once, with its Undo in the dialog.
  const removed = changeSent(page, "DELETE", /^\/api\/fitness\/supplements\//);
  await list.getByRole("button", { name: "Remove Magnesium" }).click();
  await expect(list.getByRole("status")).toHaveText("Magnesium removed.Undo");
  await list.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Removed “Magnesium”" })).toBeVisible();
  await expect(supplements.getByRole("checkbox")).toHaveCount(2);
  await supplements.getByRole("checkbox", { name: "Creatine" }).check();
  await expect(supplements).toContainText("1 of 2 taken");
  expect((await removed).status()).toBe(200);
  const taken = async () =>
    (await serverData(page)).days.find((d: { date: string }) => d.date === lisbonToday())?.taken;
  await expect.poll(taken).toHaveLength(1);

  await page.goto("/");
  // Its icon on home says what is waiting (docs/decisions/0025): "Fitness, 1 supplement to take".
  const icon = page.getByRole("main").getByRole("link", { name: /^Fitness\b/ });
  await expect(icon).toHaveAccessibleName("Fitness, 1 supplement to take");
  await page.goto("/fitness");
  // A click, not check(): ticked, the last one folds the card, and its box goes.
  await supplements.getByRole("checkbox", { name: "Vitamin D" }).click();
  // All taken: the card folds to its icon and name, green; opened, they can be unticked.
  await expect(supplements.getByRole("checkbox")).toHaveCount(0);
  await expect(supplements.getByRole("button", { name: "Supplements", expanded: false })).toHaveText("Supplements");
  await expect(supplements).toHaveAttribute("data-done");
  await expect.poll(taken).toHaveLength(2);
  await supplements.getByRole("button", { name: "Supplements" }).click();
  await expect(supplements).toContainText("All taken.");
  await expect(supplements.getByRole("checkbox", { name: "Vitamin D" })).toBeChecked();
  await page.goto("/");
  await expect(icon).toHaveAccessibleName("Fitness");

  // All of it on the server, by day.
  const data = await serverData(page);
  expect(data.goals).toMatchObject({ waterMl: 2500, steps: 10000, weightKg: null, workoutsWeek: 3 });
  expect(data.supplements.map((s: { name: string }) => s.name)).toEqual(["Creatine", "Vitamin D"]);
  expect(data.days).toEqual([
    { date: daysAgo(1), steps: null, waterMl: 0, weightKg: 79, taken: [] },
    {
      date: lisbonToday(),
      steps: null,
      waterMl: 750,
      weightKg: 78.4,
      taken: expect.arrayContaining(data.supplements.map((s: { id: string }) => s.id)),
    },
  ]);
});

test("a run: its pace as it's typed, in the history and the records; changed, then deleted with Undo", async ({
  page,
}) => {
  await openFitness(page, "/fitness/workout");
  await page.getByRole("button", { name: "Log a run" }).click();
  const form = page.getByRole("dialog", { name: "Log a run" });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Enter the distance in km, like 5.2.")).toBeVisible();
  await form.getByLabel("Distance in km").fill("5,2");
  await form.getByLabel("Minutes").fill("28");
  await form.getByLabel("Seconds").fill("30");
  await expect(form.locator("output")).toHaveText("5:29 /km");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(training(page).getByRole("button", { name: /^Run\s*5\.2 km · 28:30 · 5:29 \/km/ })).toBeVisible();

  // An older, longer one: Stats has the longest, and the fastest of each distance.
  await post(page.request, "/runs", { date: daysAgo(3), distanceM: 10000, durationS: 3300 });
  await page.reload();
  await tab(page, "Stats").click();
  const runs = page.getByRole("list", { name: "Runs" });
  await expect(runs.getByRole("button", { name: /^Longest run\s*10 km/ })).toBeVisible();
  await expect(runs.getByRole("button", { name: /^Fastest, 5 to 10 km\s*5:29 \/km/ })).toBeVisible();
  await expect(runs.getByRole("button", { name: /^Fastest, 10 to 21 km\s*5:30 \/km/ })).toBeVisible();
  await page.getByRole("group", { name: "Show", exact: true }).getByRole("button", { name: "Running" }).click();
  await expect(page.getByRole("group", { name: /^Distance run each week/ })).toBeVisible();
  await expect(page.getByRole("group", { name: /^Pace of runs of/ })).toBeVisible();

  // In Workout's Running side too, with every run; opened, changed.
  await tab(page, "Workout").click();
  await page.getByRole("button", { name: "Running", exact: true }).click();
  const history = page.getByRole("region", { name: "All runs" });
  await expect(history.getByRole("button", { name: /Run\s*5\.2 km/ })).toBeVisible();
  await training(page)
    .getByRole("button", { name: /Run\s*5\.2 km/ })
    .click();
  const run = page.getByRole("dialog", { name: "Run" });
  await expect(run.getByLabel("Distance in km")).toHaveValue("5.2");
  await run.getByLabel("Distance in km").fill("6");
  // A whole time in one field goes to the three; over an hour, in minutes, is fine.
  await run.getByLabel("Minutes").fill("75:30");
  await run.getByLabel("Seconds").focus();
  await expect(run.getByLabel("Hours")).toHaveValue("1");
  await expect(run.getByLabel("Minutes")).toHaveValue("15");
  await run.getByLabel("Hours").fill("");
  await run.getByLabel("Minutes").fill("75");
  await expect(run.locator("output")).toHaveText("12:35 /km");
  await run.getByLabel("Minutes").fill("28");
  await run.getByRole("button", { name: "Save" }).click();
  await expect(history.getByRole("button", { name: /Run\s*6 km · 28:30 · 4:45 \/km/ })).toBeVisible();

  // Deleted with Undo, then for good.
  await history.getByRole("button", { name: /Run\s*6 km/ }).click();
  await run.getByRole("button", { name: "Delete run" }).click();
  await expect(history.getByRole("button", { name: /Run\s*6 km/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(history.getByRole("button", { name: /Run\s*6 km/ })).toBeVisible();
  await history.getByRole("button", { name: /Run\s*6 km/ }).click();
  await run.getByRole("button", { name: "Delete run" }).click();
  const deleted = changeSent(page, "DELETE", /^\/api\/fitness\/runs\//);
  expect((await deleted).status()).toBe(200);
  const data = await serverData(page);
  expect(data.runs).toEqual([expect.objectContaining({ distanceM: 10000, durationS: 3300 })]);
});

test("steps, and the goals of the day and the week: logged, set, met, and what clears one", async ({ page }) => {
  await openFitness(page, "/fitness/workout");
  const steps = page.getByRole("region", { name: "Steps", exact: true });
  await steps.getByRole("textbox", { name: "Steps" }).fill("6.500");
  await steps.getByRole("button", { name: "Save" }).click();
  await expect(steps).toContainText("6,500 of 10,000");
  await steps.getByRole("button", { name: "Add 1,000 steps" }).click();
  await expect(steps).toContainText("7,500 of 10,000");

  await steps.getByRole("button", { name: /^Goal 10,000/ }).click();
  const goals = page.getByRole("dialog", { name: "Your goals" });
  // Body weight's is only there once it may be kept.
  await expect(goals.getByLabel("Goal weight in kg")).toHaveCount(0);
  await goals.getByLabel("Steps a day").fill("7000");
  await goals.getByLabel("Workouts a week").fill("4");
  await goals.getByLabel("Distance run in km a week").fill("20");
  await goals.getByLabel("Training pace in minutes a km").fill("5:30");
  const saved = changeSent(page, "PATCH", /^\/api\/fitness\/goals$/);
  await goals.getByRole("button", { name: "Save" }).click();
  expect((await saved).status()).toBe(200);
  await expect(goals).toBeHidden();
  await expect(steps).toContainText("7,500 of 7,000");
  await tab(page, "Diet").click();
  const day = page.getByRole("region", { name: "Daily habits" });
  // Steps met, water not: half of them, so the day counts.
  await expect(day.getByRole("button", { name: /^1-day streak/ })).toContainText("Today counts");
  expect((await serverData(page)).goals).toMatchObject({
    steps: 7000,
    workoutsWeek: 4,
    runWeekM: 20000,
    runPaceS: 330,
  });

  // Emptied, there is no goal for it.
  await page.goto("/fitness?p=goals");
  await goals.getByLabel("Training pace in minutes a km").fill("");
  await goals.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await serverData(page)).goals.runPaceS).toBeNull();
});

test("a race planned with a goal pace, its result logged against it, and a casual one by hand", async ({ page }) => {
  await openFitness(page, "/fitness/workout");
  await page.getByRole("button", { name: "Running", exact: true }).click();
  await page.getByRole("button", { name: "Plan a race" }).first().click();
  const plan = page.getByRole("dialog", { name: "Plan a race" });
  await plan.getByLabel("Race name").fill("City 10K");
  await plan.getByLabel("Day", { exact: true }).fill(lisbonToday().split("-").reverse().join(""));
  await plan.getByRole("button", { name: "10K", exact: true }).click();
  await plan.getByLabel("Goal pace per km").fill("5:00");
  // The time follows from the pace.
  await expect(plan.getByLabel("Minutes")).toHaveValue("50");
  await plan.getByRole("button", { name: "Save" }).click();
  await expect(plan).toBeHidden();
  await expect(page.getByRole("main")).toContainText("City 10K");
  await expect
    .poll(async () => (await serverData(page)).races)
    .toEqual([expect.objectContaining({ name: "City 10K", kind: "official", distanceM: 10000, goalS: 3000 })]);

  // Its day has come: the result starts with what the race says.
  const [race] = (await serverData(page)).races;
  await page.goto(`/fitness/workout?p=new-run:${lisbonToday()}:${race.id}`);
  const form = page.getByRole("dialog", { name: "Log a run" });
  await expect(form.getByLabel("Race name")).toHaveValue("City 10K");
  await expect(form.getByLabel("Distance in km")).toHaveValue("10");
  await expect(form.getByLabel("Goal pace per km")).toHaveValue("5:00");
  await form.getByLabel("Minutes").fill("49");
  await form.getByLabel("Seconds").fill("10");
  await expect(form).toContainText("0:05 /km faster than your goal");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  const results = page.getByRole("list", { name: "Race results" });
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await expect(results).toContainText("Official");
  await expect(results).toContainText("0:05 /km faster than your goal");

  // A casual one, told apart.
  await page.getByRole("button", { name: "Log a run" }).first().click();
  await form.getByRole("button", { name: "Casual race" }).click();
  await form.getByLabel("Race name").fill("Parkrun");
  await form.getByRole("button", { name: "5K", exact: true }).click();
  await form.getByLabel("Minutes").fill("26");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect(results.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("group", { name: "Show races" }).getByRole("button", { name: "Casual" }).click();
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await expect(results).toContainText("Parkrun");
  await expect
    .poll(async () =>
      (await serverData(page)).runs.map((r: { kind: string; raceId: string | null }) => [r.kind, r.raceId]),
    )
    .toEqual(
      expect.arrayContaining([
        ["official", race.id],
        ["casual", null],
      ]),
    );
});

test("a goal for a lift: set from its best, seen in the workout, reached, deleted with Undo", async ({ page }) => {
  await openFitness(page, "/fitness/workout");
  const lift = (weightKg: number, n: number) =>
    post(page.request, "/workouts", {
      date: daysAgo(n),
      name: "Push day",
      exercises: [{ id: crypto.randomUUID(), name: "Bench press", sets: [{ reps: 5, weightKg, done: true }] }],
    });
  await lift(70, 3);
  await page.goto("/fitness/workout?p=new-lift-goal:Bench%20press");
  const form = page.getByRole("dialog", { name: "New lift goal" });
  await expect(form).toContainText("70 kg");
  await form.getByLabel("Target in kg").fill("80");
  await form.getByLabel("For how many reps").fill("5");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  const goal = page.getByRole("button", { name: /Bench press.*80 kg/ }).first();
  await expect(goal).toContainText("70");
  await expect
    .poll(async () => (await serverData(page)).liftGoals)
    .toEqual([
      expect.objectContaining({ exercise: "Bench press", measure: "weight", target: 80, reps: 5, byDate: null }),
    ]);

  await lift(80, 0);
  const loaded = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/fitness");
  await page.reload();
  await loaded;
  await expect(goal).toContainText("Reached");

  await goal.click();
  await page.getByRole("dialog", { name: "Lift goal" }).getByRole("button", { name: "Delete goal" }).click();
  await expect(goal).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(goal).toBeVisible();
});

test("the API: only your own data, and what it refuses @smoke", async ({ page, browser, request }) => {
  await openFitness(page);
  const routine = await post(page.request, "/routines", {
    name: "Legs",
    exercises: [{ name: "Squat", sets: 5, reps: 5 }],
  });
  const workout = await post(page.request, "/workouts", { date: daysAgo(0), name: "Legs", routineId: routine.id });
  const run = await post(page.request, "/runs", { date: daysAgo(1), distanceM: 5000, durationS: 1500 });
  const meal = await post(page.request, "/meals", { date: daysAgo(1), title: "Porridge", kcal: 320 });
  // Nothing about their health is kept before they allow it.
  expect((await page.request.post("/api/fitness/supplements", { data: { name: "Creatine" } })).status()).toBe(403);
  const maintenance = { sex: "female", birthYear: 1990, heightCm: 165, activity: "light" };
  const calculator = () => page.request.patch("/api/fitness/maintenance", { data: { maintenance } });
  expect((await calculator()).status()).toBe(403);
  await allowHealthData(page.request);
  expect((await calculator()).status()).toBe(200);
  const supplement = await post(page.request, "/supplements", { name: "Creatine" });

  // Sent twice (a change that waited offline), a new workout is answered with what is there.
  const again = await page.request.post("/api/fitness/workouts", {
    data: { id: workout.id, date: daysAgo(0), name: "Other" },
  });
  expect(again.status()).toBe(201);
  expect((await again.json()).data).toMatchObject({ id: workout.id, name: "Legs", routineId: routine.id });

  // Download my data has it all.
  const exported = await exportedData(page.request);
  expect(exported.fitness).toMatchObject({
    routines: [expect.objectContaining({ name: "Legs" })],
    workouts: [expect.objectContaining({ id: workout.id })],
    runs: [expect.objectContaining({ distanceM: 5000 })],
    supplements: [expect.objectContaining({ name: "Creatine" })],
    meals: [expect.objectContaining({ title: "Porridge", kcal: 320 })],
    maintenance,
    goals: { waterMl: 2000, steps: 10000 },
    settings: { hiddenCards: [], restSeconds: 90, restSound: true },
  });

  // Someone else sees none of it, and can't change it.
  const other = await otherPerson(browser);
  const theirs = other.page.request;
  expect((await (await theirs.get("/api/fitness")).json()).data).toMatchObject({
    routines: [],
    workouts: [],
    runs: [],
    supplements: [],
    meals: [],
    maintenance: null,
    days: [],
  });
  for (const [path, data] of [
    [`/routines/${routine.id}`, { name: "Mine" }],
    [`/workouts/${workout.id}`, { name: "Mine" }],
    [`/runs/${run.id}`, { distanceM: 1000 }],
    [`/meals/${meal.id}`, { kcal: 1 }],
  ] as const) {
    expect((await theirs.patch(`/api/fitness${path}`, { data })).status()).toBe(404);
    expect((await theirs.delete(`/api/fitness${path}`)).status()).toBe(404);
  }
  expect((await theirs.delete(`/api/fitness/supplements/${supplement.id}`)).status()).toBe(404);
  // Their ids can't be taken over, and a workout from their routine is from no routine.
  expect((await theirs.post("/api/fitness/runs", { data: { id: run.id, ...run } })).status()).toBe(409);
  const fromTheirs = await post(theirs, "/workouts", { date: daysAgo(0), name: "Legs", routineId: routine.id });
  expect(fromTheirs.routineId).toBeNull();
  await other.context.close();

  // What it refuses, and why.
  const refused = async (response: Promise<{ status(): number; json(): Promise<{ error: string }> }>) => {
    const r = await response;
    return [r.status(), (await r.json()).error];
  };
  expect(await refused(page.request.post("/api/fitness/routines", { data: { name: "Empty", exercises: [] } }))).toEqual(
    [400, "Add at least one exercise."],
  );
  expect(
    await refused(
      page.request.patch(`/api/fitness/workouts/${workout.id}`, {
        data: {
          exercises: [{ id: crypto.randomUUID(), name: "Squat", sets: [{ reps: 5, weightKg: 2000, done: true }] }],
        },
      }),
    ),
  ).toEqual([400, "Enter a weight from 0 to 1000 kg."]);
  expect(
    await refused(page.request.patch(`/api/fitness/workouts/${workout.id}`, { data: { date: "2026-02-30" } })),
  ).toEqual([400, "Enter a date as dd/mm/yyyy."]);
  expect(await refused(page.request.patch(`/api/fitness/days/${daysAgo(0)}`, { data: { weightKg: 10 } }))).toEqual([
    400,
    "Enter a weight from 20 to 400 kg.",
  ]);
  expect((await page.request.patch("/api/fitness/days/yesterday", { data: { steps: 10 } })).status()).toBe(404);
  expect(await refused(page.request.patch("/api/fitness/goals", { data: { steps: 1 } }))).toEqual([
    400,
    "Enter a steps goal from 500 to 100,000.",
  ]);

  // A day with nothing logged any more has no row; null clears a value.
  await page.request.patch(`/api/fitness/days/${daysAgo(0)}`, { data: { steps: 4000, weightKg: 80 } });
  const cleared = await page.request.patch(`/api/fitness/days/${daysAgo(0)}`, { data: { steps: null } });
  expect((await cleared.json()).data).toEqual({
    date: daysAgo(0),
    steps: null,
    waterMl: 0,
    weightKg: 80,
    taken: [],
  });
  await page.request.patch(`/api/fitness/days/${daysAgo(0)}`, { data: { weightKg: null } });
  expect((await (await page.request.get("/api/fitness")).json()).data.days).toEqual([]);

  // Changes only from this site; logged out, nothing.
  const crossSite = await page.request.patch(`/api/fitness/runs/${run.id}`, {
    data: { distanceM: 1 },
    headers: { Origin: "https://evil.example" },
  });
  expect(crossSite.status()).toBe(403);
  expect((await request.get("/api/fitness")).status()).toBe(401);
});

test("body weight and supplements: hidden until allowed, for who logged them before too; taking it back deletes them", async ({
  page,
}) => {
  await openFitness(page);
  await allowHealthData(page.request);
  const { id } = await post(page.request, "/supplements", { name: "Creatine" });
  const today = `/api/fitness/days/${daysAgo(0)}`;
  expect((await page.request.patch(today, { data: { weightKg: 70, waterMl: 500 } })).ok()).toBe(true);
  // As it is for those who logged them before anything was asked.
  await withDatabase((db) =>
    db.query(
      "UPDATE users SET health_consent_at = NULL WHERE id = (SELECT user_id FROM fitness_supplements WHERE id = $1)",
      [id],
    ),
  );
  await page.reload();
  const card = page.getByRole("region", { name: "Body weight and supplements" });
  await expect(card).toContainText("You logged some before this was asked.");
  await expect(page.getByRole("checkbox", { name: "Creatine" })).toHaveCount(0);
  const allowed = changeSent(page, "PATCH", /^\/api\/fitness\/health-consent$/);
  await card.getByRole("button", { name: "Allow", exact: true }).click();
  expect((await allowed).status()).toBe(200);
  await expect(page.getByRole("checkbox", { name: "Creatine" })).toBeVisible();

  await page.getByRole("button", { name: "Health data", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Health data" });
  const stopped = changeSent(page, "PATCH", /^\/api\/fitness\/health-consent$/);
  await dialog.getByRole("button", { name: "Stop and delete them" }).click();
  expect((await stopped).status()).toBe(200);
  await expect(dialog).toBeHidden();
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("You logged some before");
  await expect(page.getByRole("region", { name: "Water" })).toContainText("500 of 2,000 ml");
  const data = await serverData(page);
  expect(data).toMatchObject({ healthConsent: false, supplements: [] });
  expect(data.days).toEqual([expect.objectContaining({ waterMl: 500, weightKg: null, taken: [] })]);
});

test("a set changed without the keyboard, the rest followed from another view, and a workout finished early with Undo", async ({
  page,
}) => {
  await openFitness(page, "/fitness/workout");
  const set = { reps: 8, weightKg: 60, done: false };
  const { id } = await post(page.request, "/workouts", {
    date: lisbonToday(),
    name: "Push day",
    exercises: [
      { id: crypto.randomUUID(), name: "Bench press", sets: [set, set, set] },
      { id: crypto.randomUUID(), name: "Dips", sets: [{ ...set, weightKg: null }] },
    ],
  });
  const sets = async () =>
    (await serverData(page)).workouts
      .find((w: { id: string }) => w.id === id)
      .exercises.map((e: { sets: { weightKg: number | null; reps: number; done: boolean }[] }) =>
        e.sets.map((s) => `${s.weightKg}x${s.reps}${s.done ? " done" : ""}`),
      );
  await page.goto(`/fitness/workout?p=workout:${id}`);
  const workout = page.getByRole("dialog", { name: "Push day" });
  const bench = workout.getByRole("region", { name: "Bench press" });
  await bench.getByRole("button", { name: "2.5 kg more" }).click();
  await bench.getByRole("button", { name: "1 rep less" }).click();
  await expect(bench.getByLabel("Set 1 weight in kg")).toHaveValue("62.5");
  await bench.getByRole("button", { name: "Set 1 done" }).click();
  // The sets still to do, planned with the same weight, take the new one; their reps stay.
  await expect(bench.getByLabel("Set 2 weight in kg")).toHaveValue("62.5");
  await expect.poll(sets).toEqual([["62.5x7 done", "62.5x8", "62.5x8"], ["nullx8"]]);

  // The rest goes on over every view, and is the way back.
  await workout.getByRole("button", { name: "Continue later" }).click();
  await expect(workout).toBeHidden();
  await tab(page, "Stats").click();
  await page.getByRole("button", { name: /of rest left, back to Push day$/ }).click();
  await expect(bench.getByRole("button", { name: "Set 1 done" })).toHaveAttribute("aria-pressed", "true");

  // Finished early: what wasn't done goes, and Undo brings it back as it was.
  await workout.getByRole("button", { name: "Finish without the 3 sets left" }).click();
  await expect.poll(sets).toEqual([["62.5x7 done"]]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect.poll(sets).toEqual([["62.5x7 done", "62.5x8", "62.5x8"], ["nullx8"]]);
});

test("fast taps: one workout started, one run saved, and one Undo for the water of all of them", async ({ page }) => {
  await openFitness(page);
  const water = page.getByRole("region", { name: "Water" });
  for (const amount of ["250 ml", "500 ml", "250 ml"])
    await water.getByRole("button", { name: amount, exact: true }).click();
  await expect(water).toContainText("1,000 of 2,000 ml");
  await water.getByRole("button", { name: "Undo" }).click();
  await expect(water).toContainText("0 of 2,000 ml");

  await tab(page, "Workout").click();
  await page.getByRole("button", { name: "Start workout" }).click();
  await page
    .getByRole("dialog", { name: "Start a workout" })
    .getByRole("button", { name: "Start without a routine" })
    .dblclick();
  await expect(page.getByRole("dialog", { name: "Workout", exact: true })).toBeVisible();

  await page.goto("/fitness/workout?p=new-run:" + lisbonToday());
  const form = page.getByRole("dialog", { name: "Log a run" });
  await form.getByLabel("Distance in km").fill("5");
  await form.getByLabel("Minutes").fill("25");
  await form.getByRole("button", { name: "Save" }).dblclick();
  await expect(form).toBeHidden();
  await expect.poll(async () => (await serverData(page)).runs.length).toBe(1);
  const { workouts, runs, days } = await serverData(page);
  expect([workouts.length, runs.length]).toEqual([1, 1]);
  expect(days.filter((day: { waterMl: number }) => day.waterMl > 0)).toEqual([]);
});

test("a run half typed is there again after Back and a reload, until it is saved", async ({ page }) => {
  await openFitness(page, "/fitness/workout");
  await page.getByRole("button", { name: "Log a run" }).click();
  const form = page.getByRole("dialog", { name: "Log a run" });
  const distance = form.getByLabel("Distance in km");
  await distance.fill("7,5");
  await page.goBack();
  await expect(form).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: "Log a run" }).click();
  await expect(distance).toHaveValue("7,5");
  await form.getByRole("button", { name: "Start over" }).click();
  await expect(distance).toHaveValue("");
  await distance.fill("8");
  await form.getByLabel("Minutes").fill("40");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await page.getByRole("button", { name: "Log a run" }).click();
  await expect(distance).toHaveValue("");
});

test("meals: added with a name and kcal, suggested, changed and deleted with Undo, today and on a past day", async ({
  page,
}) => {
  await openFitness(page);
  const meals = page.getByRole("region", { name: "Meals" });
  const form = meals.getByRole("form", { name: "Add a meal" });
  const list = meals.getByRole("list", { name: "Meals of the day" });
  const title = form.getByLabel("Meal", { exact: true });
  const kcal = form.getByLabel("Kcal", { exact: true });
  await form.getByRole("button", { name: "Add meal" }).click();
  await expect(form.getByText("Enter what you ate, like Porridge.")).toBeVisible();

  // Enter goes on to the kcal, then keeps it; the next one starts at once.
  await title.fill("Porridge");
  await title.press("Enter");
  await expect(kcal).toBeFocused();
  await page.keyboard.type("320");
  await page.keyboard.press("Enter");
  await expect(title).toBeFocused();
  await expect(title).toHaveValue("");
  await page.keyboard.type("Chicken and rice");
  await kcal.fill("1,130");
  await form.getByRole("button", { name: "Add meal" }).click();
  await expect(list.getByRole("listitem")).toHaveText(["Change Porridge320 kcal", "Change Chicken and rice1,130 kcal"]);
  await expect(meals.locator("data")).toHaveText("1,450");
  // Only to know: no goal is met, and the day doesn't count.
  await expect(meals).not.toHaveAttribute("data-done");
  await expect(page.getByRole("button", { name: /-day streak/ })).toHaveCount(0);

  // Yesterday, forgotten: the one from before is a tap away.
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page.getByText("Filling in yesterday").filter({ visible: true })).toHaveCount(1);
  await expect(list).toHaveCount(0);
  await title.fill("por");
  await form.getByRole("button", { name: "Porridge, 320 kcal" }).click();
  await expect(title).toHaveValue("Porridge");
  await expect(kcal).toHaveValue("320");
  await page.keyboard.press("Enter");
  await expect(list.getByRole("listitem")).toHaveText(["Change Porridge320 kcal"]);

  await list.getByRole("button", { name: "Change Porridge 320 kcal" }).click();
  const change = list.getByRole("form", { name: "Change Porridge" });
  await expect(change.getByLabel("Meal", { exact: true })).toBeFocused();
  await change.getByLabel("Kcal", { exact: true }).fill("350");
  await change.getByRole("button", { name: "Save" }).click();
  const changed = list.getByRole("button", { name: "Change Porridge 350 kcal" });
  await expect(changed).toBeFocused();
  await changed.click();
  await change.getByRole("button", { name: "Delete Porridge" }).click();
  await expect(list).toContainText("Porridge deleted.");
  await expect(meals.locator("data")).toHaveText("0");
  await list.getByRole("button", { name: "Undo" }).click();
  await expect(changed).toBeVisible();

  const kept = async () =>
    (await serverData(page)).meals.map((m: { date: string; title: string; kcal: number }) => [m.date, m.title, m.kcal]);
  await expect.poll(kept).toEqual([
    [daysAgo(1), "Porridge", 350],
    [daysAgo(0), "Porridge", 320],
    [daysAgo(0), "Chicken and rice", 1130],
  ]);
  await changed.click();
  const deleted = changeSent(page, "DELETE", /^\/api\/fitness\/meals\//);
  await change.getByRole("button", { name: "Delete Porridge" }).click();
  // Not over its Undo, which would wait for it.
  await page.mouse.move(0, 0);
  expect((await deleted).status()).toBe(200);
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(list.getByRole("listitem")).toHaveCount(2);

  // Stats: the average of the days with a meal.
  await tab(page, "Stats").click();
  await page.getByRole("group", { name: "Show", exact: true }).getByRole("button", { name: "Habits" }).click();
  await expect(page.getByRole("region", { name: "Kcal" })).toContainText("1,450 kcal a day");
});

test("the kcal calculator: asked about first, worked out as it's filled in, and it follows the weight", async ({
  page,
}) => {
  await openFitness(page);
  const meals = page.getByRole("region", { name: "Meals" });
  await post(page.request, "/meals", { date: lisbonToday(), title: "Soup", kcal: 1000 });
  await page.reload();
  await expect(meals.locator("data")).toHaveText("1,000");
  await meals.getByRole("button", { name: "Work out your daily maintenance" }).click();
  const dialog = page.getByRole("dialog", { name: "Your daily maintenance" });
  await expect(page).toHaveURL("/fitness?p=maintenance");
  // Health data: nothing to fill in before they allow it.
  await expect(dialog.getByRole("textbox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Allow", exact: true }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Enter the year you were born, like 1990.")).toBeVisible();

  const year = Number(lisbonToday().slice(0, 4));
  await dialog.getByRole("button", { name: "Male", exact: true }).click();
  await dialog.getByLabel("Year you were born").fill(String(year - 10));
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("The calculator is for adults, from 18.")).toBeVisible();
  await dialog.getByLabel("Year you were born").fill(String(year - 30));
  await dialog.getByLabel("Height in cm").fill("180");
  await dialog.getByLabel("Body weight in kg").fill("80");
  await expect(dialog.locator("output")).toContainText("Fill in all of it");
  await dialog.getByRole("radio", { name: /^Active/ }).check();
  await expect(dialog.locator("output")).toContainText("2,760 kcal");
  await dialog.getByRole("radio", { name: /^Mostly sitting/ }).check();
  await expect(dialog.locator("output")).toContainText("2,140 kcal");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(meals).toContainText("1,000 of 2,140 kcal");
  await expect(meals).toContainText("1,140 under maintenance");
  // The weight typed there is today's.
  await expect(page.getByRole("region", { name: "Body weight" })).toContainText("80 kg");
  await expect
    .poll(async () => (await serverData(page)).maintenance)
    .toEqual({ sex: "male", birthYear: year - 30, heightCm: 180, activity: "sitting" });
  await expect.poll(async () => (await serverData(page)).days[0]?.weightKg).toBe(80);
  await page.request.patch(`/api/fitness/days/${daysAgo(0)}`, { data: { weightKg: 70 } });
  await page.reload();
  await expect(meals).toContainText("1,000 of 2,020 kcal");

  // Taken back, it goes; the meals stay.
  await page.getByRole("button", { name: "Health data", exact: true }).click();
  await page.getByRole("button", { name: "Stop and delete them" }).click();
  await expect(meals.getByRole("button", { name: "Work out your daily maintenance" })).toBeVisible();
  await expect(meals.locator("data")).toHaveText("1,000");
  await expect.poll(async () => (await serverData(page)).maintenance).toBeNull();
});

test("yesterday filled in later, in both tabs: water, steps, a workout and a run", async ({ page }) => {
  await openFitness(page);
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("region", { name: "Water" }).getByRole("button", { name: "500 ml", exact: true }).click();
  // Workout is on the same day.
  await tab(page, "Workout").click();
  await expect(page.getByRole("heading", { level: 2, name: "Yesterday" })).toBeVisible();
  // Diet, not shown, says it too.
  await expect(page.getByText("Filling in yesterday").filter({ visible: true })).toHaveCount(1);
  const steps = page.getByRole("region", { name: "Steps", exact: true });
  await steps.getByRole("textbox", { name: "Steps" }).fill("10000");
  await steps.getByRole("button", { name: "Save" }).click();
  await expect(steps).toContainText("10,000 of 10,000");

  await training(page).getByRole("button", { name: "Add workout" }).click();
  await page.getByRole("dialog", { name: "Add a workout" }).getByRole("button", { name: "Without a routine" }).click();
  const workout = page.getByRole("dialog", { name: "Workout", exact: true });
  await workout.getByLabel("Add an exercise").fill("Pull-up");
  await workout.getByRole("button", { name: "Add", exact: true }).click();
  await workout.getByLabel("Set 1 reps").fill("8");
  await workout.getByRole("button", { name: "Set 1 done" }).click();
  // Not being done now: no rest to time.
  await expect(workout.getByRole("timer")).toHaveCount(0);
  await page.goBack();
  await expect(workout).toBeHidden();

  await training(page).getByRole("button", { name: "Log a run" }).click();
  const run = page.getByRole("dialog", { name: "Log a run" });
  await run.getByLabel("Distance in km").fill("5");
  await run.getByLabel("Minutes").fill("25");
  await run.getByRole("button", { name: "Save" }).click();
  await expect(run).toBeHidden();
  await expect(training(page).getByRole("listitem")).toHaveCount(2);

  await expect
    .poll(async () => {
      const { days, workouts, runs } = await serverData(page);
      return [days, workouts, runs].map((all) => all.map((one: { date: string }) => one.date));
    })
    .toEqual([[daysAgo(1)], [daysAgo(1)], [daysAgo(1)]]);
  expect((await serverData(page)).days[0]).toMatchObject({ steps: 10000, waterMl: 500 });

  // Any earlier day, by its date.
  await page.getByLabel("Go to a day").filter({ visible: true }).fill(daysAgo(40));
  await expect(training(page)).toContainText("No workout or run on this day.");
  await page.getByRole("button", { name: "Back to today" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Today" })).toBeVisible();
  await expect(steps).toContainText("0 of 10,000");
  // The day made up for starts the days in a row, and today can go on with them.
  await tab(page, "Diet").click();
  await expect(page.getByRole("button", { name: /^1-day streak/ })).toBeVisible();
});

test("the addresses from before go to the new ones, with what was open", async ({ page }) => {
  await openFitness(page);
  for (const [old, now] of [
    ["/fitness/today", "/fitness"],
    ["/fitness/workouts", "/fitness/workout"],
    ["/fitness/progress", "/fitness/stats"],
  ]) {
    await page.goto(old);
    await expect(page).toHaveURL(now);
  }
  await page.goto("/fitness/workouts?p=new-race");
  await expect(page).toHaveURL("/fitness/workout?p=new-race");
  await expect(page.getByRole("dialog", { name: "Plan a race" })).toBeVisible();
});
