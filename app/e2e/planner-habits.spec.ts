import type { Page } from "@playwright/test";
import { datePlus, localParts } from "../lib/calendar";
import type { TaskList } from "../lib/task-types";
import { checkView } from "./checks";
import { expect, newUser, signUp, test } from "./fixtures";

// What brings one back to Planner (docs/decisions/0048): planning the day, how much of it
// is done, the days in a row, and the day's last task celebrated.

const today = localParts(new Date()).date;

/** A new account with a list, at noon: in the evening it is tomorrow that is planned. */
async function openTasks(page: Page) {
  await page.clock.install({ time: new Date(`${today}T12:00:00Z`) });
  await signUp(page, newUser(), "/signup?next=/tasks");
  await expect(page).toHaveURL("/tasks");
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/planner/tasks${path}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).data;
  };
  const list: TaskList = await post("/lists", { name: "Home" });
  return (title: string, dueDate: string | null) => post(`/lists/${list.id}/tasks`, { title, dueDate });
}
/** The tasks' dates, by their titles, as the server has them. */
const dates = async (page: Page) =>
  Object.fromEntries(
    ((await (await page.request.get("/api/planner/tasks")).json()).data as TaskList[]).flatMap((list) =>
      list.tasks.map(({ title, dueDate }) => [title, dueDate]),
    ),
  );
const main = (page: Page) => page.getByRole("main");
const celebration = (page: Page) => page.getByTestId("celebration");

test("the day planned in one go, with Undo, then ticked off to the last task: celebrated, a streak begun, and on home", async ({
  page,
}) => {
  const add = await openTasks(page);
  await add("Call the dentist", datePlus(today, -2));
  await add("Pay the rent", today);
  await add("Water the plants", today);
  await add("Read the contract", null);
  await page.goto("/tasks");
  await expect(main(page).getByRole("button", { name: /^Start a streak/ })).toBeVisible();
  const day = main(page).getByRole("button", { name: /^Plan my day/ });
  await checkView(page, "Tasks, with the day to plan");
  await day.click();

  const plan = page.getByRole("dialog", { name: "Plan my day" });
  const pick = (name: string) => plan.getByRole("button", { name: new RegExp(`^${name}`) });
  await expect(pick("Pay the rent")).toHaveAttribute("aria-pressed", "true");
  await expect(pick("Call the dentist")).toHaveAttribute("aria-pressed", "false");
  await expect(plan.getByRole("status")).toHaveText("2 picked for today.");
  await checkView(page, "Plan my day");
  await pick("Call the dentist").click();
  await pick("Read the contract").click();
  await pick("Water the plants").click();
  await expect(pick("Water the plants")).toContainText("moves to the day after");
  await plan.getByRole("textbox", { name: "Something else for today" }).fill("Send the card");
  await plan.getByRole("button", { name: "Add" }).click();
  await expect(pick("Send the card")).toHaveAttribute("aria-pressed", "true");
  const planned = {
    "Call the dentist": today,
    "Pay the rent": today,
    "Water the plants": datePlus(today, 1),
    "Read the contract": today,
    "Send the card": today,
  };
  await plan.getByRole("button", { name: "I’ll do these 4" }).click();
  await expect(plan).toBeHidden();
  await expect(main(page).getByRole("button", { name: /^0 of 4/ })).toBeVisible();
  await expect.poll(() => dates(page)).toEqual(planned);
  // One Undo for all of it, as it was; what was written meanwhile stays.
  await expect(page.getByText("Today has 4 tasks")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect
    .poll(() => dates(page))
    .toEqual({
      ...planned,
      "Call the dentist": datePlus(today, -2),
      "Water the plants": today,
      "Read the contract": null,
    });

  // To the last of what is due.
  for (const name of ["Call the dentist", "Pay the rent", "Water the plants", "Send the card"])
    await main(page).getByRole("checkbox", { name, exact: true }).check();
  await expect(main(page).getByRole("button", { name: /^4 of 4/ })).toBeVisible();
  await expect(celebration(page)).toContainText("All done for today");
  await expect(page.getByRole("status").filter({ hasText: "4 tasks ticked off" })).toHaveCount(1);
  // With reduced motion, as here, it is only said.
  await expect(page.getByTestId("confetti")).toHaveCount(0);

  await main(page)
    .getByRole("button", { name: /^1 day/ })
    .click();
  const streak = page.getByRole("dialog", { name: "Your streak" });
  await expect(streak).toContainText("Today counts.");
  await expect(streak).toContainText("Both free this week");
  const evening = streak.getByRole("switch", { name: /Evening message/ });
  await expect(evening).not.toBeChecked();
  await expect(celebration(page)).toHaveCount(0, { timeout: 15_000 });
  await checkView(page, "Planner, your streak");
  const saved = page.waitForResponse((r) => r.url().endsWith("/notifications") && r.request().method() === "PATCH");
  await evening.click();
  expect((await saved).ok()).toBe(true);
  await expect(evening).toBeChecked();

  await page.goto("/");
  const due = page.getByRole("region", { name: "Tasks due" });
  await expect(due.getByRole("link", { name: /^1-day streak/ })).toBeVisible();
  await due.getByRole("link", { name: /^1-day streak/ }).click();
  await expect(streak).toContainText("day in a row");
  await expect(evening).toBeChecked();
});

test("a task ticked off in Calendar counts too, its Undo takes it back, and the day is cleared once", async ({
  page,
}) => {
  const add = await openTasks(page);
  await add("Pay the rent", today);
  await page.goto("/calendar");
  await page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: "Agenda", exact: true }).click();
  await page.getByRole("button", { name: "1 task due" }).click();
  const tick = page.getByRole("button", { name: "Tick off Pay the rent" });
  await tick.click();
  await expect(celebration(page)).toContainText("1 task ticked off");
  await expect(celebration(page)).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole("button", { name: "Undo" }).click();
  const progress = async () => (await (await page.request.get("/api/planner/progress")).json()).data;
  await expect.poll(progress).toEqual({ days: [], ticks: [] });
  // Folded away again, as the day has nothing else.
  await page.getByRole("button", { name: "1 task due" }).click();
  await tick.click();
  await expect.poll(async () => (await progress()).ticks).toHaveLength(1);
  await expect(celebration(page)).toHaveCount(0);
});
