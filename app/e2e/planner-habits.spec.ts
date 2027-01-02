import type { Page } from "@playwright/test";
import { datePlus, localParts } from "../lib/calendar";
import type { TaskList } from "../lib/task-types";
import { expect, newUser, signUp, test } from "./fixtures";

// What brings one back to Planner (docs/decisions/0048): what was ticked off, by day, and
// the day's last task celebrated.

const today = localParts(new Date()).date;

/** A new account with a list, at noon. */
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
const main = (page: Page) => page.getByRole("main");
const celebration = (page: Page) => page.getByTestId("celebration");

test("ticked off to the last task of the day: celebrated, and no streak or plan anywhere", async ({ page }) => {
  const add = await openTasks(page);
  await add("Call the dentist", datePlus(today, -2));
  await add("Pay the rent", today);
  await add("Read the contract", null);
  // The links from before, to what is gone, are Tasks.
  for (const gone of ["streak", "plan"]) {
    await page.goto(`/tasks?p=${gone}`);
    await expect(main(page).getByRole("checkbox", { name: "Pay the rent", exact: true })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await expect(main(page).getByRole("button", { name: /streak|plan my day|plan tomorrow/i })).toHaveCount(0);

  await main(page).getByRole("checkbox", { name: "Call the dentist", exact: true }).check();
  await main(page).getByRole("checkbox", { name: "Pay the rent", exact: true }).check();
  await expect(celebration(page)).toContainText("All done for today");
  await expect(page.getByRole("status").filter({ hasText: "2 tasks ticked off" })).toHaveCount(1);
  // With reduced motion, as here, it is only said.
  await expect(page.getByTestId("confetti")).toHaveCount(0);

  // Nothing is due any more, and nothing else is used: home has no Today over nothing.
  const ticks = async () => (await (await page.request.get("/api/planner/progress")).json()).data.ticks;
  await expect.poll(ticks).toHaveLength(2);
  await page.goto("/");
  await expect(main(page).getByRole("link", { name: "Planner", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tasks due" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Today", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /streak/i })).toHaveCount(0);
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
