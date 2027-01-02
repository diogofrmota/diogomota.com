import { randomBytes } from "node:crypto";
import type { Browser, Locator, Page } from "@playwright/test";
import { expect, newUser, signUp, test } from "./fixtures";
import { checkView } from "./checks";
import { withDatabase } from "./db";
import { dateLabel, datePlus, localParts } from "../lib/calendar";
import type { Group } from "../lib/group-types";
import type { Task, TaskList } from "../lib/task-types";

const base = "/api/planner/tasks";
const contextOptions = () => ({ extraHTTPHeaders: { "X-Forwarded-For": `10.${[...randomBytes(3)].join(".")}` } });

async function setup(page: Page) {
  await signUp(page, newUser(), "/signup?next=/calendar");
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  return (await (await page.request.get("/api/planner/spaces")).json()).data as Group;
}
/** Tasks (/tasks), its own app in Planner since docs/decisions/0023. */
async function openTasks(page: Page) {
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();
  await expect(page.getByText("Loading tasks…")).toHaveCount(0);
}
async function createFirstList(page: Page, name: string) {
  await page.getByLabel("List name").fill(name);
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(chips(page).getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
}
// Resolves once the API has answered a request that changed something.
function saved(page: Page, path: RegExp, method = "POST") {
  return page.waitForResponse((r) => r.request().method() === method && path.test(new URL(r.url()).pathname) && r.ok());
}
// From the last to the first, as each new one goes on top: they end up in the order given.
async function addTasks(page: Page, ...titles: string[]) {
  for (const title of titles.toReversed()) {
    const created = saved(page, /\/lists\/[^/]+\/tasks$/);
    await page.getByLabel("Write a task").fill(title);
    await page.getByLabel("Write a task").press("Enter");
    await created;
  }
}
async function readLists(page: Page): Promise<TaskList[]> {
  return (await (await page.request.get(base)).json()).data;
}
const chips = (page: Page) => page.getByRole("group", { name: "Task lists" });
// What is due is first, in a list of its own.
const todo = (page: Page) => page.getByRole("list", { name: /^(Due|To do)$/ });
const todoTitles = (page: Page) =>
  todo(page)
    .getByRole("checkbox")
    .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
const row = (page: Page, title: string) =>
  page.getByRole("listitem").filter({ has: page.getByRole("checkbox", { name: title, exact: true }) });
const handle = (page: Page, title: string) => page.getByRole("button", { name: `Reorder ${title}`, exact: true });

// Moves an item from one position to another (1-based) with the keyboard, as a
// screen reader user would, waiting for each announcement: dnd-kit only listens
// for the arrow keys a moment after the item is picked up.
async function keyboardMove(page: Page, title: string, from: number, to: number, of: number) {
  const announced = (text: string) => expect(page.getByRole("status").filter({ hasText: text })).toHaveCount(1);
  await handle(page, title).focus();
  await page.keyboard.press("Space");
  await announced(`Picked up ${title}, position ${from} of ${of}.`);
  // dnd-kit announces pickup before attaching its key listener in setTimeout.
  // Cross that timer turn before sending the first arrow, without a fixed sleep.
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  for (let at = from; at !== to;) {
    at += to < from ? -1 : 1;
    await page.keyboard.press(to < from ? "ArrowUp" : "ArrowDown");
    await announced(`${title} moved to position ${at} of ${of}.`);
  }
  await page.keyboard.press("Space");
  await announced(`${title} dropped at position ${to} of ${of}.`);
}
async function mouseDrag(page: Page, from: Locator, to: Locator) {
  const start = (await from.boundingBox())!,
    end = (await to.boundingBox())!;
  const x = start.x + start.width / 2,
    y = start.y + start.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 8, { steps: 2 });
  await page.mouse.move(x, end.y + 4, { steps: 12 });
  await page.mouse.up();
}
// Lifted: held for a moment first, as a finger that moves at once scrolls or swipes.
async function holdDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await touchDrag(page, from, to, 400);
}
// Real touch input (Chrome turns it into pointer events), from one point to another.
// At a finger's pace, about a move per frame, held still before lifting: moves sent
// all at once make Chrome start a fling, and the next tap only stops it (no click).
async function touchDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, holdMs = 0) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  await page.waitForTimeout(holdMs);
  for (let i = 1; i <= 12; i++) {
    await page.waitForTimeout(16);
    const point = { x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
  }
  await page.waitForTimeout(100);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}
async function center(locator: Locator) {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("lists: empty state, create, rename, reorder with the keyboard and delete, all persisted", async ({ page }) => {
  await setup(page);
  await openTasks(page);
  await expect(page.getByRole("heading", { name: "Start your first list" })).toBeVisible();
  await createFirstList(page, "House");
  await expect(page.getByText("Nothing to do yet. Write the first task above.")).toBeVisible();

  await chips(page).getByRole("button", { name: "New list" }).click();
  // A small panel of its own, from the chips and from Edit lists: the list made is the one open.
  const adding = page.getByRole("dialog", { name: "New list" });
  const name = adding.getByLabel("List name");
  await expect(name).toBeFocused();
  let created = saved(page, /\/lists$/);
  await name.fill("Trip");
  await name.press("Enter");
  await created;
  await expect(adding).toHaveCount(0);
  await expect(chips(page).getByRole("button", { name: "Trip" })).toHaveAttribute("aria-pressed", "true");
  const dialog = page.getByRole("dialog", { name: "Lists" });
  await page.getByRole("button", { name: "Edit lists" }).click();
  await dialog.getByRole("button", { name: "New list" }).click();
  await expect(name).toBeFocused();
  // Closed by mistake, what was typed is there again.
  await name.fill("Groceries");
  await page.keyboard.press("Escape");
  await expect(adding).toHaveCount(0);
  await dialog.getByRole("button", { name: "New list" }).click();
  await expect(name).toHaveValue("Groceries");
  created = saved(page, /\/lists$/);
  await adding.getByRole("button", { name: "Create list" }).click();
  await created;
  await expect(adding).toHaveCount(0);
  const names = () =>
    dialog
      .getByRole("textbox", { name: /^Name of list/ })
      .evaluateAll((inputs) => inputs.map((i) => (i as HTMLInputElement).value));
  await expect.poll(names).toEqual(["House", "Trip", "Groceries"]);

  const renamed = saved(page, /\/lists\/[^/]+$/, "PATCH");
  await dialog.getByLabel("Name of list Trip").fill("Trip planning");
  await dialog.getByLabel("Name of list Trip").press("Enter");
  await renamed;

  const moved = saved(page, /\/lists\/[^/]+\/move$/);
  await keyboardMove(page, "Groceries", 3, 1, 3);
  await moved;
  await expect.poll(names).toEqual(["Groceries", "House", "Trip planning"]);

  // Deleting a list: gone at once, on the server too, and its row says so, with Undo (no "are you sure?").
  let deleted = saved(page, /\/lists\/[^/]+$/, "DELETE");
  await dialog.getByRole("button", { name: "Delete House" }).click();
  const deletedRow = dialog.getByRole("status").filter({ hasText: "Deleted “House”" });
  await expect(deletedRow).toBeVisible();
  await deleted;
  // Its bin took the focus with it: the next Tab goes to Undo, and Ctrl+Z does it too.
  await page.keyboard.press("Tab");
  await expect(deletedRow.getByRole("button", { name: "Undo" })).toBeFocused();
  const restored = saved(page, /\/lists\/[^/]+\/restore$/);
  await page.keyboard.press("Control+z");
  await restored;
  await expect(dialog.getByLabel("Name of list House")).toBeVisible();
  await expect.poll(names).toEqual(["Groceries", "House", "Trip planning"]);
  deleted = saved(page, /\/lists\/[^/]+$/, "DELETE");
  await dialog.getByRole("button", { name: "Delete House" }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Deleted “House”" })).toBeVisible();
  await deleted;
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(chips(page).getByRole("button")).toHaveText(["Groceries", "Trip planning", "New list", "Edit lists"]);

  // The open list is remembered on this device.
  await chips(page).getByRole("button", { name: "Trip planning" }).click();
  await page.reload();
  await openTasks(page);
  await expect(chips(page).getByRole("button")).toHaveText(["Groceries", "Trip planning", "New list", "Edit lists"]);
  await expect(chips(page).getByRole("button", { name: "Trip planning" })).toHaveAttribute("aria-pressed", "true");
  expect((await readLists(page)).map((l) => l.name)).toEqual(["Groceries", "Trip planning"]);

  // Back closes the dialog without leaving the app.
  await page.getByRole("button", { name: "Edit lists" }).click();
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL("/tasks");
});

test("tasks: add, reorder with mouse and keyboard (persists after reload), complete, assign and delete with undo", async ({
  page,
  browser,
  isMobile,
}) => {
  // Two sign-ups, two reloads and the 10 s undo window, twice: ~55 s on its own,
  // over the 60 s limit when the other workers keep the dev server busy.
  test.slow();
  const group = await setup(page);
  const friend = newUser();
  const context = await browser.newContext(contextOptions());
  try {
    const other = await context.newPage();
    await signUp(other, friend, "/signup?next=/calendar");
    await expect(other.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
    const code = (await (await page.request.post(`/api/planner/spaces/${group.id}/invites`, { data: {} })).json()).data
      .code;
    expect((await other.request.post("/api/planner/spaces/join", { data: { code } })).ok()).toBe(true);
  } finally {
    await context.close();
  }
  await page.reload();
  const members: Group["members"] = (await (await page.request.get("/api/planner/spaces")).json()).data.members;
  const member = members.find((m) => m.username === friend.username)!;
  await openTasks(page);
  await createFirstList(page, "House");
  await addTasks(page, "Buy milk", "Fix the door", "Water plants");
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Fix the door", "Water plants"]);
  await expect(page.getByLabel("Write a task")).toBeFocused();
  // How many are left to do, beside the list's name.
  await expect(page.getByRole("heading", { level: 2, name: "House", exact: true })).toBeVisible();
  await expect(page.getByText("3 to do", { exact: true })).toBeVisible();

  let moved = saved(page, /\/move$/);
  await mouseDrag(page, handle(page, "Water plants"), row(page, "Buy milk"));
  await moved;
  await expect.poll(() => todoTitles(page)).toEqual(["Water plants", "Buy milk", "Fix the door"]);
  await page.reload();
  await openTasks(page);
  await expect.poll(() => todoTitles(page)).toEqual(["Water plants", "Buy milk", "Fix the door"]);

  moved = saved(page, /\/move$/);
  await keyboardMove(page, "Water plants", 1, 3, 3);
  await moved;
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Fix the door", "Water plants"]);
  await page.reload();
  await openTasks(page);
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Fix the door", "Water plants"]);

  // Ticked off, a task stays where it is for a moment, ticked (it no longer
  // counts as one to do), before it moves; unticked in that moment, it stays
  // and nothing is sent. Clicked from inside the page, so the moment is timed
  // there and not by the test's round trips.
  const patches: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") patches.push(request.url());
  });
  const tick = page.getByRole("list", { name: "To do" }).getByRole("checkbox", { name: "Fix the door" });
  expect(
    await tick.evaluate(async (box: HTMLInputElement) => {
      box.click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const shown = { checked: box.checked, inToDo: box.closest("ul")?.getAttribute("aria-label") === "To do" };
      box.click();
      return shown;
    }),
  ).toEqual({ checked: true, inToDo: true });
  await expect(tick).not.toBeChecked();
  await expect(page.getByText("3 to do", { exact: true })).toBeVisible();
  // Longer than ticked tasks stay (useTasks.ts, tickedMs).
  await page.waitForTimeout(2500);
  expect(patches).toEqual([]);
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Fix the door", "Water plants"]);

  // Complete: into the collapsed Done section, and back out at the end of the list.
  let changed = saved(page, /\/tasks\/[^/]+$/, "PATCH");
  await page.getByRole("checkbox", { name: "Fix the door" }).click();
  await expect(page.getByText("2 to do", { exact: true })).toBeVisible();
  await changed;
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Water plants"]);
  const done = page.getByRole("list", { name: "Done", exact: true });
  const doneFold = page.getByRole("button", { name: "Done (1)" });
  await expect(doneFold).toHaveAttribute("aria-expanded", "false");
  await expect(done).toHaveCount(0);
  await page.reload();
  await openTasks(page);
  await doneFold.click();
  await expect(done.getByRole("checkbox", { name: "Fix the door" })).toBeChecked();
  await expect(done.getByRole("button", { name: "Reorder Fix the door" })).toHaveCount(0);
  changed = saved(page, /\/tasks\/[^/]+$/, "PATCH");
  await done.getByRole("checkbox", { name: "Fix the door" }).click();
  await changed;
  await expect(done).toHaveCount(0);
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Water plants", "Fix the door"]);
  expect((await readLists(page))[0].tasks.map((t) => [t.title, t.isComplete])).toEqual([
    ["Buy milk", false],
    ["Water plants", false],
    ["Fix the door", false],
  ]);

  // Assign, with a due date and notes, then unassign.
  const tomorrow = datePlus(localParts(new Date()).date, 1);
  await row(page, "Buy milk")
    .getByRole("button", { name: /^Buy milk/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  // When it's due, then who it's for. Nothing to save yet: Done; Save once something was changed, and Delete last.
  const assigneePicker = dialog.getByRole("group", { name: "Who?" });
  const assigneeBox = (await assigneePicker.boundingBox())!;
  const dueBox = (await dialog.getByLabel("Due date", { exact: true }).boundingBox())!;
  expect(dueBox.y).toBeLessThan(assigneeBox.y);
  await expect(dialog.getByRole("button", { name: /^(Done|Save|Cancel|Delete)$/ })).toHaveText(["Delete", "Done"]);
  // Each member's picture (or initial), by their name, then All, for nobody in particular: the one
  // select is how often it repeats.
  await expect(dialog.getByRole("combobox")).toHaveCount(1);
  await expect(dialog.getByRole("combobox", { name: "Repeat?" })).toHaveValue("");
  await expect(assigneePicker.getByRole("checkbox")).toHaveCount(members.length);
  await expect(assigneePicker.getByRole("checkbox", { name: "All", exact: true })).toHaveCount(0);
  await assigneePicker.getByRole("checkbox", { name: friend.name, exact: true }).check();
  // Typed day first: dd/mm/yyyy.
  await dialog
    .getByLabel("Due date", { exact: true })
    .fill(`${tomorrow.slice(8, 10)}/${tomorrow.slice(5, 7)}/${tomorrow.slice(0, 4)}`);
  await dialog.getByLabel("Notes").fill("Two litres, semi-skimmed");
  await expect(dialog.getByRole("button", { name: /^(Done|Save|Cancel|Delete)$/ })).toHaveText(["Delete", "Save"]);
  changed = saved(page, /\/tasks\/[^/]+$/, "PATCH");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await changed;
  const assignee = row(page, "Buy milk").locator('[data-size="md"]');
  await expect(row(page, "Buy milk")).toContainText(friend.name);
  await expect(row(page, "Buy milk")).toContainText("Tomorrow");
  await expect(row(page, "Buy milk")).toContainText("Two litres, semi-skimmed");
  // The title, under it when it's due, and their picture at the right of both.
  const [titleBox, pictureBox, dueLineBox] = await Promise.all(
    [
      row(page, "Buy milk").getByText("Buy milk", { exact: true }),
      assignee,
      row(page, "Buy milk").getByText("Tomorrow", { exact: true }),
    ].map(async (part) => (await part.boundingBox())!),
  );
  expect(pictureBox.x).toBeGreaterThan(titleBox.x + titleBox.width);
  expect(pictureBox.x).toBeGreaterThan(dueLineBox.x + dueLineBox.width);
  expect(dueLineBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height - 1);
  const [top, bottom] = [titleBox.y, dueLineBox.y + dueLineBox.height];
  expect(Math.abs(pictureBox.y + pictureBox.height / 2 - (top + bottom) / 2)).toBeLessThan(6);
  await page.reload();
  await openTasks(page);
  await expect(assignee).toBeVisible();
  const milk = (await readLists(page))[0].tasks.find((t) => t.title === "Buy milk")!;
  expect(milk).toMatchObject({ assigneeId: member.id, dueDate: tomorrow, notes: "Two litres, semi-skimmed" });
  await row(page, "Buy milk")
    .getByRole("button", { name: /^Buy milk/ })
    .click();
  await expect(assigneePicker.getByRole("checkbox", { name: friend.name, exact: true })).toBeChecked();
  await expect(dialog.getByLabel("Due date", { exact: true })).toHaveValue(
    `${tomorrow.slice(8, 10)}/${tomorrow.slice(5, 7)}/${tomorrow.slice(0, 4)}`,
  );
  await assigneePicker.getByRole("checkbox", { name: friend.name, exact: true }).uncheck();
  await dialog.getByRole("button", { name: "Clear" }).click();
  changed = saved(page, /\/tasks\/[^/]+$/, "PATCH");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await changed;
  await expect(row(page, "Buy milk").getByText(friend.username)).toHaveCount(0);
  await expect(row(page, "Buy milk")).not.toContainText("Tomorrow");
  expect((await readLists(page))[0].tasks.find((t) => t.title === "Buy milk")).toMatchObject({
    assigneeId: null,
    dueDate: null,
  });

  // Delete with undo: nothing is sent until the undo window closes. With the bin
  // button where there is a mouse; phones swipe (the phone test) or use the dialog.
  const deleteTask = async (title: string) => {
    if (!isMobile)
      return row(page, title)
        .getByRole("button", { name: `Delete ${title}` })
        .click();
    await row(page, title)
      .getByRole("button", { name: new RegExp(`^${title}`) })
      .click();
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    // A finger lifts after the tap; the emulated mouse stays where it clicked, at
    // the foot of the sheet, where the undo message then shows (and pauses while
    // a pointer is on it).
    await page.mouse.move(0, 0);
  };
  const deletes: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "DELETE") deletes.push(r.url());
  });
  await deleteTask("Water plants");
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Fix the door"]);
  const toast = page.getByRole("status").filter({ hasText: "Deleted “Water plants”" });
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(toast).toHaveCount(0);
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk", "Water plants", "Fix the door"]);
  expect(deletes).toEqual([]);
  await deleteTask("Water plants");
  const gone = saved(page, /\/tasks\/[^/]+$/, "DELETE");
  await expect(toast).toBeVisible();
  await gone;
  await expect(toast).toHaveCount(0);
  expect(deletes).toHaveLength(1);
  // From the task's dialog too.
  await row(page, "Fix the door")
    .getByRole("button", { name: /^Fix the door/ })
    .click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Deleted “Fix the door”" })).toBeVisible();
  // Leaving the page (for Calendar, a page of its own now) ends the undo window: the delete is sent as it goes.
  await page.goto("/calendar");
  await expect.poll(async () => (await readLists(page))[0].tasks.map((t) => t.title)).toEqual(["Buy milk"]);
  await openTasks(page);
  await expect.poll(() => todoTitles(page)).toEqual(["Buy milk"]);
});

test("a list says how many of its tasks are due, and so does the Tasks tab, in all of Planner's apps", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "Home");
  await addTasks(page, "Pay the bill today", "Call the plumber", "Wash the car tomorrow");
  const list = chips(page).getByRole("button", { name: "Home 1 due", exact: true });
  const tab = page.getByRole("navigation", { name: "Planner", exact: true }).getByRole("link", { name: /^Tasks/ });
  await expect(list).toBeVisible();
  await expect(tab).toHaveAccessibleName("Tasks (1 due)");
  for (const path of ["/recipes", "/calendar"]) {
    await page.goto(path);
    await expect(tab).toHaveAccessibleName("Tasks (1 due)");
  }
  // Ticked off: gone from both.
  await openTasks(page);
  await page.getByRole("checkbox", { name: "Pay the bill" }).click();
  await expect(chips(page).getByRole("button", { name: "Home", exact: true })).toBeVisible();
  await expect(tab).toHaveAccessibleName("Tasks");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("touch drag reorders, swipe deletes with undo, and the dialog is a bottom sheet", async ({ page }) => {
    await setup(page);
    await openTasks(page);
    await createFirstList(page, "Groceries");
    await addTasks(page, "Apples", "Bread", "Coffee");
    await expect(row(page, "Apples").getByRole("button", { name: "Delete Apples" })).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);

    const moved = saved(page, /\/move$/);
    // Held for a moment, then dragged by any part of the row but its checkbox.
    const coffee = await center(row(page, "Coffee"));
    const apples = (await row(page, "Apples").boundingBox())!;
    await holdDrag(page, coffee, { x: coffee.x, y: apples.y + 4 });
    await moved;
    await expect.poll(() => todoTitles(page)).toEqual(["Coffee", "Apples", "Bread"]);
    await page.reload();
    await openTasks(page);
    await expect.poll(() => todoTitles(page)).toEqual(["Coffee", "Apples", "Bread"]);

    // A short swipe snaps back; a long one deletes, with undo.
    const bread = (await row(page, "Bread").boundingBox())!;
    const y = bread.y + bread.height / 2;
    await touchDrag(page, { x: 320, y }, { x: 290, y });
    await expect(page.getByRole("status").filter({ hasText: "Deleted" })).toHaveCount(0);
    await expect.poll(() => todoTitles(page)).toEqual(["Coffee", "Apples", "Bread"]);
    await touchDrag(page, { x: 320, y }, { x: 60, y });
    await expect.poll(() => todoTitles(page)).toEqual(["Coffee", "Apples"]);
    const toast = page.getByRole("status").filter({ hasText: "Deleted “Bread”" });
    // At the bottom of the screen, just over Planner's tabs, all of it in view.
    const tabs = (await page.getByRole("navigation", { name: "Planner", exact: true }).boundingBox())!;
    const box = (await toast.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);
    expect(box.y + box.height).toBeGreaterThan(tabs.y - 100);
    await toast.getByRole("button", { name: "Undo" }).tap();
    await expect.poll(() => todoTitles(page)).toEqual(["Coffee", "Apples", "Bread"]);
    const gone = saved(page, /\/tasks\/[^/]+$/, "DELETE");
    await touchDrag(page, { x: 320, y }, { x: 60, y });
    await gone;
    await page.reload();
    await openTasks(page);
    await expect.poll(() => todoTitles(page)).toEqual(["Coffee", "Apples"]);

    // A tap still opens the task, in a sheet at the bottom.
    await row(page, "Apples")
      .getByRole("button", { name: /^Apples/ })
      .tap();
    const sheet = await page.getByRole("dialog", { name: "Edit task" }).boundingBox();
    expect(sheet!.y).toBeGreaterThan(0);
    expect(sheet!.y + sheet!.height).toBeLessThan(844);
  });

  test("ticked one after another, tasks stay in place, leave together, and Undo puts them back", async ({ page }) => {
    await setup(page);
    await openTasks(page);
    await createFirstList(page, "Groceries");
    await addTasks(page, "Olive oil", "Bacalhau", "Potatoes", "Pay rent every month on the 1st");
    const all = ["Olive oil", "Bacalhau", "Potatoes", "Pay rent"];
    await expect.poll(async () => (await readLists(page))[0]?.tasks.map((t) => t.title)).toEqual(all);
    const due = (await readLists(page))[0].tasks[3].dueDate;
    const box = (title: string) => page.getByRole("checkbox", { name: title, exact: true });
    const toast = (text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

    // The second tap is where Bacalhau was before the first, over half a second later: it is still there.
    const oil = await center(box("Olive oil"));
    const bacalhau = await center(box("Bacalhau"));
    await page.touchscreen.tap(oil.x, oil.y);
    await page.waitForTimeout(700);
    await page.touchscreen.tap(bacalhau.x, bacalhau.y);
    await expect(box("Bacalhau")).toBeChecked();
    await expect(box("Potatoes")).not.toBeChecked();
    await expect.poll(() => todoTitles(page)).toEqual(["Potatoes", "Pay rent"]);
    await toast("Ticked off 2 tasks").getByRole("button", { name: "Undo" }).tap();
    await expect.poll(() => todoTitles(page)).toEqual(all);
    const saved = async () =>
      (await readLists(page))[0].tasks.map((t) => `${t.title}${t.isComplete ? " (done)" : ""} ${t.dueDate}`);
    const asBefore = ["Olive oil null", "Bacalhau null", "Potatoes null", `Pay rent ${due}`];
    await expect.poll(saved).toEqual(asBefore);

    // A repeating one says when it's due next, and Undo puts its date back.
    await box("Pay rent").tap();
    const next = toast(/^Next due .*“Pay rent”/);
    await expect(next).toBeVisible();
    await expect.poll(async () => (await readLists(page))[0].tasks[3].dueDate).not.toBe(due);
    await next.getByRole("button", { name: "Undo" }).tap();
    await expect.poll(saved).toEqual(asBefore);

    // Put away before they leave (another app, the screen locked): sent at once.
    await box("Potatoes").tap();
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(toast("Ticked off “Potatoes”")).toBeVisible({ timeout: 1000 });
  });

  test("swiped right, a task goes to the other one of two, with undo", async ({ page, browser }) => {
    const group = await setup(page);
    await openTasks(page);
    await createFirstList(page, "Groceries");
    await addTasks(page, "Apples");
    const apples = (await row(page, "Apples").boundingBox())!;
    const y = apples.y + apples.height / 2;
    // Alone in the group, there is nothing behind it.
    await touchDrag(page, { x: 150, y }, { x: 330, y });
    await expect(row(page, "Apples").getByRole("button", { name: /^(To |Tomorrow)/ })).toHaveCount(0);

    // In a group of two: To the other one, by their first name.
    const code = (await (await page.request.post(`/api/planner/spaces/${group.id}/invites`, { data: {} })).json()).data
      .code;
    const context = await browser.newContext(contextOptions());
    const other = await context.newPage();
    const partner = newUser();
    await signUp(other, partner, "/signup?next=/calendar");
    await expect(other.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
    expect((await other.request.post("/api/planner/spaces/join", { data: { code } })).ok()).toBe(true);
    await context.close();
    const joined: Group = (await (await page.request.get("/api/planner/spaces")).json()).data;
    const partnerId = joined.members.find((m) => m.id !== group.ownerId)!.id;
    await page.reload();
    await openTasks(page);
    const again = (await row(page, "Apples").boundingBox())!;
    const middle = again.y + again.height / 2;
    const give = row(page, "Apples").getByRole("button", { name: `To ${partner.name.split(" ")[0]}`, exact: true });
    // A short swipe goes back; a long one leaves it out, until a tap elsewhere.
    await touchDrag(page, { x: 150, y: middle }, { x: 170, y: middle });
    await expect(give).toHaveCount(0);
    await touchDrag(page, { x: 150, y: middle }, { x: 330, y: middle });
    await expect(give).toBeVisible();
    await page.getByRole("heading", { name: /^Groceries/ }).tap();
    await expect(give).toHaveCount(0);
    await touchDrag(page, { x: 150, y: middle }, { x: 330, y: middle });
    const given = saved(page, /\/tasks\/[^/]+$/, "PATCH");
    await give.tap();
    await given;
    const message = page.getByRole("status").filter({ hasText: `Gave “Apples” to ${partner.name}` });
    await expect(message).toBeVisible();
    expect((await readLists(page))[0].tasks[0].assigneeIds).toEqual([partnerId]);
    await message.getByRole("button", { name: "Undo" }).tap();
    await expect.poll(async () => (await readLists(page))[0].tasks[0].assigneeIds).toEqual([]);
  });
});

test("changes are optimistic, refusals undo them, and transport failures retry without losing work", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "House");
  await addTasks(page, "Call the plumber", "Pay rent");
  const alert = page.getByRole("main").getByRole("alert");

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**${base}/*`, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await held;
    await route.fulfill({ status: 500, json: { error: "The server is down." } });
  });
  await page.getByRole("checkbox", { name: "Call the plumber" }).click();
  await expect.poll(() => todoTitles(page)).toEqual(["Pay rent"]);
  await expect(page.getByText("Done (1)")).toBeVisible();
  release();
  await expect(alert).toContainText("The server is down. Your change was undone.");
  await expect.poll(() => todoTitles(page)).toEqual(["Call the plumber", "Pay rent"]);
  await expect(page.getByText("Done (1)")).toHaveCount(0);
  await page.unrouteAll();

  await page.route(`**${base}/*/move`, (route) =>
    route.fulfill({ status: 409, json: { error: "The order changed meanwhile. Try again." } }),
  );
  await keyboardMove(page, "Pay rent", 2, 1, 2);
  await expect(alert).toContainText("The order changed meanwhile. Try again. Your change was undone.");
  await expect.poll(() => todoTitles(page)).toEqual(["Call the plumber", "Pay rent"]);
  await page.unrouteAll();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(alert).toHaveCount(0);

  await page.route(`**${base}/lists/*/tasks`, (route) => route.abort());
  await page.getByLabel("Write a task").fill("Ghost task");
  await page.getByLabel("Write a task").press("Enter");
  await expect.poll(() => todoTitles(page)).toEqual(["Ghost task", "Call the plumber", "Pay rent"]);
  expect((await readLists(page))[0].tasks.some((task) => task.title === "Ghost task")).toBe(false);
  await expect(alert).toHaveCount(0);
  await page.unrouteAll();
  await expect
    .poll(async () => (await readLists(page))[0].tasks.filter((task) => task.title === "Ghost task").length)
    .toBe(1);
  await expect(alert).toHaveCount(0);
  await page.reload();
  await openTasks(page);
  await expect.poll(() => todoTitles(page)).toEqual(["Ghost task", "Call the plumber", "Pay rent"]);
});

test("the tasks API is scoped to the caller's current group and validates what it saves @smoke", async ({
  page,
  browser,
  request,
}) => {
  const group = await setup(page);
  const created = await page.request.post(`${base}/lists`, { data: { name: "  Private  " } });
  expect(created.status()).toBe(201);
  const list: TaskList = (await created.json()).data;
  expect(list).toMatchObject({ name: "Private", tasks: [] });
  const taskResponse = await page.request.post(`${base}/lists/${list.id}/tasks`, {
    data: { title: "Secret", notes: "Hidden", dueDate: "2026-12-24", assigneeId: group.ownerId },
  });
  expect(taskResponse.status()).toBe(201);
  const task: Task = (await taskResponse.json()).data;
  expect(task).toMatchObject({
    listId: list.id,
    title: "Secret",
    notes: "Hidden",
    dueDate: "2026-12-24",
    assigneeId: group.ownerId,
    isComplete: false,
  });
  const second: TaskList = (await (await page.request.post(`${base}/lists`, { data: { name: "Other" } })).json()).data;
  const elsewhere: Task = (
    await (await page.request.post(`${base}/lists/${second.id}/tasks`, { data: { title: "Elsewhere" } })).json()
  ).data;
  expect((await request.get(base)).status()).toBe(401);

  const context = await browser.newContext(contextOptions());
  try {
    const other = await context.newPage();
    const otherGroup = await setup(other);
    expect((await (await other.request.get(base)).json()).data).toEqual([]);
    const attempts = [
      other.request.patch(`${base}/${task.id}`, { data: { title: "Mine" } }),
      other.request.delete(`${base}/${task.id}`),
      other.request.post(`${base}/${task.id}/move`, { data: { beforeId: null } }),
      other.request.patch(`${base}/lists/${list.id}`, { data: { name: "Mine" } }),
      other.request.delete(`${base}/lists/${list.id}`),
      other.request.post(`${base}/lists/${list.id}/move`, { data: { beforeId: null } }),
      other.request.post(`${base}/lists/${list.id}/tasks`, { data: { title: "Planted" } }),
    ];
    for (const response of await Promise.all(attempts)) expect(response.status()).toBe(404);
    // Its own list can't take another group's ids or members either.
    const own: TaskList = (await (await other.request.post(`${base}/lists`, { data: { name: "Own" } })).json()).data;
    expect(
      (await other.request.post(`${base}/lists/${own.id}/tasks`, { data: { id: task.id, title: "Clash" } })).status(),
    ).toBe(409);
    expect(
      (
        await other.request.post(`${base}/lists/${own.id}/tasks`, {
          data: { title: "Theirs", assigneeId: group.ownerId },
        })
      ).status(),
    ).toBe(400);
    expect((await readLists(page)).find((l) => l.id === list.id)!.tasks).toEqual([task]);
    await other.request.post(`/api/planner/spaces/${otherGroup.id}/leave`, { data: {} });
    expect((await other.request.get(base)).status()).toBe(403);

    // A member who joins can work on the tasks; leaving drops their assignments.
    const code = (await (await page.request.post(`/api/planner/spaces/${group.id}/invites`, { data: {} })).json()).data
      .code;
    await other.request.post("/api/planner/spaces/join", { data: { code } });
    const joined: Group = (await (await other.request.get("/api/planner/spaces")).json()).data;
    const memberId = joined.members.find((m) => m.id !== group.ownerId)!.id;
    expect(
      (await other.request.patch(`${base}/${task.id}`, { data: { assigneeId: memberId, isComplete: true } })).status(),
    ).toBe(200);
    await other.request.post(`/api/planner/spaces/${group.id}/leave`, { data: {} });
    expect((await other.request.get(base)).status()).toBe(403);
    expect((await readLists(page)).find((l) => l.id === list.id)!.tasks[0]).toMatchObject({
      assigneeId: null,
      isComplete: true,
    });
  } finally {
    await context.close();
  }

  const invalid: [string, string, object][] = [
    ["POST", `${base}/lists`, { name: " " }],
    ["POST", `${base}/lists`, { name: "x".repeat(81) }],
    ["POST", `${base}/lists`, { id: "not-a-uuid", name: "Bad id" }],
    ["POST", `${base}/lists/${list.id}/tasks`, { title: "" }],
    ["POST", `${base}/lists/${list.id}/tasks`, { title: "x".repeat(201) }],
    ["POST", `${base}/lists/${list.id}/tasks`, { title: "Bad date", dueDate: "2026-02-30" }],
    ["POST", `${base}/lists/${list.id}/tasks`, { title: "Bad notes", notes: "x".repeat(10001) }],
    ["PATCH", `${base}/${task.id}`, { isComplete: "yes" }],
    ["PATCH", `${base}/${task.id}`, { assigneeId: "00000000-0000-4000-8000-000000000000" }],
    ["POST", `${base}/${task.id}/move`, { beforeId: 7 }],
  ];
  for (const [method, url, data] of invalid)
    expect((await page.request.fetch(url, { method, data })).status(), `${method} ${url} ${JSON.stringify(data)}`).toBe(
      400,
    );
  // Positions are only within a list (or the group's lists).
  expect((await page.request.post(`${base}/${task.id}/move`, { data: { beforeId: elsewhere.id } })).status()).toBe(409);
  expect((await page.request.post(`${base}/lists/${list.id}/move`, { data: { beforeId: task.id } })).status()).toBe(
    409,
  );
  // A task is read with its list (GET /api/planner/tasks): no GET of its own.
  expect((await page.request.get(`${base}/${task.id}`)).status()).toBe(405);
  expect((await page.request.patch(`${base}/not-a-uuid`, { data: { title: "x" } })).status()).toBe(404);
  expect(
    (
      await page.request.post(`${base}/lists`, {
        data: { name: "Cross" },
        headers: { origin: "https://elsewhere.example" },
      })
    ).status(),
  ).toBe(403);
  expect(
    (await page.request.post(`${base}/lists`, { data: "name=x", headers: { "content-type": "text/plain" } })).status(),
  ).toBe(415);

  // Deleting a list deletes its tasks.
  expect((await page.request.delete(`${base}/lists/${list.id}`)).status()).toBe(200);
  await withDatabase(async (db) =>
    expect((await db.query("SELECT 1 FROM tasks WHERE id = $1", [task.id])).rowCount).toBe(0),
  );
  expect((await readLists(page)).map((l) => l.name)).toEqual(["Other"]);
});

test("the lists to pick from, the first one open; due dates stand out, and a task's page moves it", async ({
  page,
}) => {
  const group = await setup(page);
  const me = group.members[0].id;
  const today = localParts(new Date()).date;
  const create = async (path: string, data: object) => {
    const response = await page.request.post(`${base}${path}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).data;
  };
  const home = await create("/lists", { name: "Home" });
  const shop = await create("/lists", { name: "Groceries" });
  await create(`/lists/${home.id}/tasks`, { title: "Pay rent", dueDate: today, assigneeIds: [me] });
  await create(`/lists/${home.id}/tasks`, { title: "Fix the shelf", dueDate: datePlus(today, -2) });
  await create(`/lists/${home.id}/tasks`, { title: "Book flights", dueDate: datePlus(today, 5) });
  await create(`/lists/${shop.id}/tasks`, { title: "Olive oil", dueDate: today });
  await create(`/lists/${shop.id}/tasks`, { title: "Eggs" });
  await openTasks(page);

  // The lists, then New list and Edit lists: no Today, nor all of them at once. None was picked before: the first.
  await expect(chips(page).getByRole("button")).toHaveText([
    "Home 2 due or overdue",
    "Groceries 1 due",
    "New list",
    "Edit lists",
  ]);
  await expect(chips(page).getByRole("button", { name: /^Home/ })).toHaveAttribute("aria-pressed", "true");
  // What is due first, overdue then today; the rest as it is.
  await expect(page.getByRole("list", { name: "Due", exact: true }).getByRole("checkbox")).toHaveCount(2);
  expect(await todoTitles(page)).toEqual(["Fix the shelf", "Pay rent", "Book flights"]);
  // Due today in the accent, Overdue in red.
  const accent = await page
    .locator("[data-theme]")
    .evaluate((shell) => getComputedStyle(shell).getPropertyValue("--accent"));
  await expect(row(page, "Pay rent").getByText("Today", { exact: true })).toHaveCSS("color", hexToRgb(accent.trim()));
  await expect(row(page, "Fix the shelf").getByText(/^Overdue/)).toBeVisible();

  // What was kept as open from when there was a Today, or an All lists, opens the first list instead.
  for (const gone of ["today", "all"]) {
    await page.evaluate((id) => localStorage.setItem("shared-tasks-list", id), gone);
    await page.reload();
    await openTasks(page);
    await expect(chips(page).getByRole("button", { name: /^Home/ })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Write a task")).toBeVisible();
  }

  // A task's page: only the date, no days a tap away; List moves it to the end of another.
  await chips(page)
    .getByRole("button", { name: /^Groceries/ })
    .click();
  await row(page, "Eggs").getByRole("button", { name: "Eggs", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  await expect(dialog.getByRole("button", { name: /^(Today|Tomorrow|Next week)$/ })).toHaveCount(0);
  const tomorrow = datePlus(today, 1);
  await dialog
    .getByLabel("Due date", { exact: true })
    .fill(`${tomorrow.slice(8, 10)}/${tomorrow.slice(5, 7)}/${tomorrow.slice(0, 4)}`);
  await dialog.getByLabel("List", { exact: true }).selectOption({ label: "Home" });
  const moved = saved(page, /\/tasks\/[^/]+\/move$/);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await moved;
  await expect(row(page, "Eggs")).toHaveCount(0);
  await expect
    .poll(async () => {
      const lists = await readLists(page);
      const eggs = lists.flatMap((list) => list.tasks).find((task) => task.title === "Eggs");
      return eggs && { listId: eggs.listId, dueDate: eggs.dueDate };
    })
    .toEqual({ listId: home.id, dueDate: tomorrow });
  await chips(page).getByRole("button", { name: /^Home/ }).click();
  expect((await todoTitles(page)).at(-1)).toBe("Eggs");
});

test("the board: every list a column, a card moved to a place in another list (kept), and filters", async ({
  page,
}) => {
  const group = await setup(page);
  const me = group.members[0].id;
  const today = localParts(new Date()).date;
  const create = async (path: string, data: object) => {
    const response = await page.request.post(`${base}${path}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).data;
  };
  const home = await create("/lists", { name: "Home" });
  const shop = await create("/lists", { name: "Groceries" });
  await create(`/lists/${home.id}/tasks`, { title: "Pay rent", dueDate: today, assigneeIds: [me] });
  await create(`/lists/${home.id}/tasks`, { title: "Fix the shelf", dueDate: datePlus(today, -2) });
  await create(`/lists/${shop.id}/tasks`, { title: "Olive oil" });
  await create(`/lists/${shop.id}/tasks`, { title: "Eggs", notes: "Free-range" });
  await openTasks(page);

  // Board, kept after a reload: the lists side by side, each its tasks as cards.
  const views = page.getByRole("group", { name: "Tasks view" });
  await views.getByRole("button", { name: "Board" }).click();
  await page.reload();
  await openTasks(page);
  await expect(views.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");
  const column = (name: string) => page.getByRole("region", { name, exact: true });
  const cards = (name: string) =>
    column(name)
      .getByRole("list", { name: `To do in ${name}` })
      .getByRole("checkbox")
      .evaluateAll((boxes) => boxes.map((box) => box.getAttribute("aria-label")));
  await expect(column("Home")).toBeVisible();
  expect(await cards("Home")).toEqual(["Pay rent", "Fix the shelf"]);
  expect(await cards("Groceries")).toEqual(["Olive oil", "Eggs"]);
  const [left, right] = [(await column("Home").boundingBox())!, (await column("Groceries").boundingBox())!];
  expect(right.x).toBeGreaterThanOrEqual(left.x + left.width);
  expect(Math.abs(right.y - left.y)).toBeLessThanOrEqual(1);
  await expect(chips(page)).toHaveCount(0);

  // With the keyboard, to the next list: beside the card it was level with, which makes room.
  const announced = (text: string) => expect(page.getByRole("status").filter({ hasText: text })).toHaveCount(1);
  await handle(page, "Fix the shelf").focus();
  await page.keyboard.press("Space");
  await announced("Picked up Fix the shelf, position 2 of 2 in Home.");
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
  await page.keyboard.press("ArrowRight");
  await announced("Fix the shelf moved to position 2 of 3 in Groceries.");
  const moved = saved(page, /\/tasks\/[^/]+\/move$/);
  await page.keyboard.press("Space");
  await announced("Fix the shelf dropped at position 2 of 3 in Groceries.");
  await moved;
  expect(await cards("Groceries")).toEqual(["Olive oil", "Fix the shelf", "Eggs"]);
  // Said, with Undo, which puts it back where it was.
  await page
    .getByRole("status")
    .filter({ hasText: "Moved “Fix the shelf” to Groceries" })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect.poll(() => cards("Home")).toEqual(["Pay rent", "Fix the shelf"]);
  await expect.poll(async () => (await readLists(page))[0].tasks.length).toBe(2);
  // Again, with the mouse, by any part of the card, to the middle of Eggs' place: once
  // the cards are back in theirs, as one measured on its way isn't where it will be.
  for (const title of ["Fix the shelf", "Eggs"])
    await expect.poll(() => row(page, title).evaluate((card) => card.getAnimations().length)).toBe(0);
  const shelf = await center(row(page, "Fix the shelf"));
  const eggs = (await row(page, "Eggs").boundingBox())!;
  const dragged = saved(page, /\/tasks\/[^/]+\/move$/);
  await page.mouse.move(shelf.x, shelf.y);
  await page.mouse.down();
  await page.mouse.move(shelf.x + 12, shelf.y, { steps: 3 });
  await page.mouse.move(eggs.x + eggs.width / 2, eggs.y + eggs.height / 2, { steps: 15 });
  await page.mouse.up();
  await dragged;
  await expect.poll(() => cards("Groceries")).toEqual(["Olive oil", "Fix the shelf", "Eggs"]);
  await page.reload();
  await openTasks(page);
  expect(await cards("Home")).toEqual(["Pay rent"]);
  expect(await cards("Groceries")).toEqual(["Olive oil", "Fix the shelf", "Eggs"]);

  // Each column's own field adds there.
  const added = saved(page, /\/lists\/[^/]+\/tasks$/);
  await page.getByLabel("Write a task in Groceries").fill("Bread");
  await page.getByLabel("Write a task in Groceries").press("Enter");
  await added;
  expect(await cards("Groceries")).toEqual(["Olive oil", "Fix the shelf", "Eggs", "Bread"]);

  // The filters: words in titles and notes (case and accents aside), who it's for, when it's due.
  // While one is on, the cards don't move.
  const summary = page.getByText(/^\d+ to do/);
  await expect(summary).toHaveText("5 to do · 1 overdue");
  await page.getByLabel("Search all lists").fill("FREE-RÁNGE");
  await expect(summary).toHaveText("1 to do");
  expect(await cards("Groceries")).toEqual(["Eggs"]);
  await expect(column("Home").getByText("None match")).toBeVisible();
  await expect(handle(page, "Eggs")).toHaveCount(0);
  await page.getByLabel("Search all lists").fill("");
  await page.getByLabel("Who it's for").selectOption(me);
  await expect(summary).toHaveText("1 to do");
  expect(await cards("Home")).toEqual(["Pay rent"]);
  await page.getByLabel("Who it's for").selectOption("nobody");
  await page.getByLabel("When it's due").selectOption("overdue");
  await expect(summary).toHaveText("1 to do · 1 overdue");
  expect(await cards("Groceries")).toEqual(["Fix the shelf"]);
  await page.getByLabel("Who it's for").selectOption("");
  await page.getByLabel("When it's due").selectOption("");
  await expect(handle(page, "Eggs")).toBeVisible();

  // New list, at the end of the columns.
  await page.getByRole("button", { name: "New list", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "New list" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "New list" })).toBeHidden();

  // A phone has no room for the board: it shows the list, and no switch.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(views).toBeHidden();
  await expect(chips(page)).toBeVisible();
  await expect(page.getByLabel("Write a task", { exact: true })).toBeVisible();
});

test("quick add: a task's day, repeat, people and list read from its words, with × to keep words", async ({ page }) => {
  await setup(page);
  const today = localParts(new Date()).date;
  const create = async (path: string, data: object) =>
    (await (await page.request.post(`${base}${path}`, { data })).json()).data;
  await create("/lists", { name: "Groceries" });
  const home = await create("/lists", { name: "Home" });
  await openTasks(page);
  const input = page.getByLabel("Write a task");
  const read = page.getByRole("list", { name: "Read from your words" });

  // As it's typed: each thing the words say, but a time, which a task doesn't have.
  await input.fill("Pay rent at 9am every month on the 1st @me #home");
  await expect(read.getByRole("listitem")).toHaveText([/^Every month · Due /, "For you", "In Home"]);
  // × keeps the words in the title.
  await read.getByRole("button", { name: "Keep “@me” in the title" }).click();
  await expect(read.getByRole("listitem")).toHaveText([/^Every month · Due /, "In Home"]);
  const added = saved(page, /\/lists\/[^/]+\/tasks$/);
  await input.press("Enter");
  await added;
  // Into Home, and it says so: Groceries stays open for the next one, until Home is asked for.
  const chip = (name: string) => chips(page).getByRole("button", { name, exact: true });
  await expect(chip("Groceries")).toHaveAttribute("aria-pressed", "true");
  const went = page.getByRole("status").filter({ hasText: "Added “Pay rent at 9am @me” to Home" });
  await expect(went).toBeVisible();
  await went.getByRole("button", { name: "Show", exact: true }).click();
  await expect(chip("Home")).toHaveAttribute("aria-pressed", "true");
  await expect(chip("Home")).toBeFocused();
  await expect(went).toHaveCount(0);
  await expect(input).toHaveValue("");
  await expect(read).toHaveCount(0);
  expect(await todoTitles(page)).toEqual(["Pay rent at 9am @me"]);
  const rent = (await readLists(page)).find((list) => list.id === home.id)!.tasks[0];
  expect(rent).toMatchObject({ title: "Pay rent at 9am @me", repeat: "monthly", assigneeIds: [] });
  expect(rent.dueDate!.endsWith("-01") && rent.dueDate! >= today).toBe(true);

  // A # that names no list offers them; picking one writes it.
  const offered = page.getByRole("group", { name: "Lists for it", exact: true });
  await input.fill("Milk #");
  await expect(offered.getByRole("button")).toHaveText(["#Groceries", "#Home"]);
  await input.fill("Milk #gro");
  await expect(offered).toHaveCount(0);
  await expect(read.getByRole("listitem")).toHaveText(["In Groceries"]);
  await input.fill("Milk #x");
  await offered.getByRole("button", { name: "#Groceries" }).click();
  await expect(input).toHaveValue("Milk #Groceries ");
  await expect(input).toBeFocused();
  await expect(read.getByRole("listitem")).toHaveText(["In Groceries"]);
  await input.fill("Call mum tomorrow");
  await expect(read.getByRole("listitem")).toHaveText(["Due tomorrow"]);
  // Words that are only a day are the title.
  await input.fill("Tomorrow");
  await expect(read).toHaveCount(0);
});

/** "#30507a" as getComputedStyle has colors: "rgb(48, 80, 122)". */
function hexToRgb(hex: string) {
  const value = parseInt(hex.replace("#", ""), 16);
  return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`;
}

test("a lost answer is asked for again and nothing is made twice; Clear done takes the tasks it showed, with Undo", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "House");
  await addTasks(page, "By milk", "Eggs", "Bread");
  const alert = page.getByRole("main").getByRole("alert");
  const list = (await readLists(page))[0];
  const id = (title: string) => list.tasks.find((task) => task.title === title)!.id;

  // The server makes the change, but its first answer never arrives.
  const losing = async (change: () => Promise<void>) => {
    let sent = 0;
    await page.route(`**${base}/**`, async (route) => {
      if (route.request().method() === "GET" || sent++) return route.continue();
      await route.fetch();
      await route.abort();
    });
    await change();
    await expect.poll(() => sent).toBe(2);
    await expect(alert).toHaveCount(0);
    await page.unrouteAll({ behavior: "wait" });
  };
  await losing(async () => {
    await page.getByLabel("Write a task").fill("Coffee");
    await page.getByLabel("Write a task").press("Enter");
  });
  await losing(() => page.getByRole("checkbox", { name: "Eggs" }).click());
  await expect
    .poll(async () => (await readLists(page))[0].tasks.map((task) => [task.title, task.isComplete]))
    .toEqual([
      ["Coffee", false],
      ["By milk", false],
      ["Eggs", true],
      ["Bread", false],
    ]);

  // The other one changes the notes while the dialog is open: a new title leaves them.
  await row(page, "By milk")
    .getByRole("button", { name: /^By milk/ })
    .click();
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  await dialog.getByLabel("Title", { exact: true }).fill("Buy milk");
  await page.request.patch(`${base}/${id("By milk")}`, { data: { notes: "Two litres" } });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await readLists(page))[0].tasks[1])
    .toMatchObject({ title: "Buy milk", notes: "Two litres" });

  // Done is only made once open. A task ticked off after Clear done was pressed stays.
  await expect(page.getByRole("checkbox", { name: "Eggs" })).toHaveCount(0);
  await page.getByText("Done (1)").click();
  await expect(page.getByRole("checkbox", { name: "Eggs" })).toBeChecked();
  const cleared = page.getByRole("status").filter({ hasText: "Cleared 1 done task" });
  await page.getByRole("button", { name: "Clear done" }).click();
  await cleared.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Done (1)")).toBeVisible();
  // Cleared again, and seen through: the pointer is off the message.
  if (!(await page.getByRole("button", { name: "Clear done" }).isVisible())) await page.getByText("Done (1)").click();
  await page.getByRole("button", { name: "Clear done" }).click();
  await page.request.patch(`${base}/${id("Bread")}`, { data: { isComplete: true } });
  await page.mouse.move(0, 0);
  await saved(page, /\/tasks\/clear$/);
  expect((await readLists(page))[0].tasks.map((task) => task.title)).toEqual(["Coffee", "Buy milk", "Bread"]);
});

/** A day in the calendar a date's button opens, by its whole name. */
const dayIn = (picker: Locator, date: string) =>
  picker.getByRole("button", {
    name: dateLabel(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    exact: true,
  });

test("beside the field for a new task: its day, people, repeat and notes, each by its symbol, over its words", async ({
  page,
  browser,
}) => {
  const group = await setup(page);
  const { other, user } = await join(page, browser, group);
  await other.context().close();
  const members: Group["members"] = (await (await page.request.get("/api/planner/spaces")).json()).data.members;
  const [me, them] = [group.ownerId, members.find((member) => member.id !== group.ownerId)!.id];
  const myName = members.find((member) => member.id === me)!.name!;
  const today = localParts(new Date()).date;
  // The 15th of next month: in the picker once it is a month on, whatever day it is.
  const day = `${datePlus(`${today.slice(0, 7)}-28`, 7).slice(0, 7)}-15`;
  await page.reload();
  await openTasks(page);
  await createFirstList(page, "House");
  const input = page.getByLabel("Write a task");
  const beside = page.getByRole("group", { name: "For this task" });
  const forWhom = beside.getByRole("button", { name: /^(Pick who it is for$|For: )/ });
  const who = page.getByRole("dialog", { name: "Who is it for?" });
  const person = (name: string) => who.getByRole("checkbox", { name, exact: true });
  const done = (sheet: Locator) => sheet.getByRole("button", { name: "Done", exact: true }).click();
  const read = page.getByRole("list", { name: "Read from your words" });
  const last = async () => (await readLists(page))[0].tasks[0];

  await input.fill("Coffee");
  await expect(beside.getByRole("button", { name: /^(Today|Tomorrow|Next week)$/ })).toHaveCount(0);
  const picker = page.getByRole("dialog", { name: "Due date" });
  const pick = async () => {
    await beside.getByRole("button", { name: /^(Pick the due date|Due date: )/ }).click();
    // It opens on the month of the day there is, so on a month's last day it can be there already.
    const month = dateLabel(day, { month: "long" });
    if (!(await picker.getByRole("heading").textContent())!.includes(month))
      await picker.getByRole("button", { name: "Next month" }).click();
    await dayIn(picker, day).click();
    await expect(picker).toHaveCount(0);
  };
  await pick();
  // What was typed is there, and the field has the focus, for more.
  await expect(input).toHaveValue("Coffee");
  await expect(input).toBeFocused();
  await expect(beside.getByRole("button", { name: /^Due date: 15 / })).toBeVisible();
  // On a narrow phone too the day leaves room for the other symbols.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 780 });
  await expect(beside.getByRole("button", { name: "Add notes" })).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize(size);
  await forWhom.click();
  await expect(who.getByRole("checkbox")).toHaveCount(2);
  for (const name of [user.name, myName]) {
    await expect(person(name)).not.toBeChecked();
    await person(name).check();
  }
  await done(who);
  await expect(input).toBeFocused();
  await expect(forWhom).toHaveAccessibleName(/^For: .+ and .+/);
  await beside.getByRole("button", { name: "Pick how it repeats" }).click();
  const repeats = page.getByRole("dialog", { name: "Does it repeat?" });
  await repeats.getByLabel("Repeat?").selectOption("fortnightly");
  await done(repeats);
  await expect(input).toBeFocused();
  await expect(beside.getByRole("button", { name: "Repeats: Every 2 weeks" })).toBeVisible();
  await beside.getByRole("button", { name: "Add notes" }).click();
  const notes = page.getByRole("dialog", { name: "Notes" });
  await expect(notes.getByRole("textbox", { name: "Notes" })).toBeFocused();
  await page.keyboard.type("The dark one");
  await done(notes);
  await expect(input).toBeFocused();
  await expect(beside.getByRole("button", { name: "Edit the notes" })).toBeVisible();
  let added = saved(page, /\/lists\/[^/]+\/tasks$/);
  await input.press("Enter");
  await added;
  const coffee = await last();
  expect(coffee).toMatchObject({
    title: "Coffee",
    dueDate: day,
    repeat: "weekly",
    repeatRule: { every: 2, weekdays: [] },
    notes: "The dark one",
  });
  expect(coffee.assigneeIds.toSorted()).toEqual([me, them].toSorted());
  // The next one starts with none of it.
  for (const name of ["Pick the due date", "Pick who it is for", "Pick how it repeats", "Add notes"])
    await expect(beside.getByRole("button", { name })).toBeVisible();

  // Words still say it, and what is picked goes over them.
  await input.fill("Tea tomorrow @me");
  await expect(read.getByRole("listitem")).toHaveText(["Due tomorrow", "For you"]);
  await pick();
  await forWhom.click();
  await expect(person(myName)).toBeChecked();
  await person(myName).uncheck();
  await person(user.name).check();
  await done(who);
  await expect(forWhom).toHaveAccessibleName(`For: ${user.name}`);
  await expect(read).toHaveCount(0);
  await beside.getByRole("button", { name: "Clear the due date" }).click();
  await expect(read.getByRole("listitem")).toHaveText(["Due tomorrow"]);
  added = saved(page, /\/lists\/[^/]+\/tasks$/);
  await input.press("Enter");
  await added;
  expect(await last()).toMatchObject({ title: "Tea", dueDate: datePlus(today, 1), assigneeIds: [them] });
});

test("what is picked for a new task only adds it with the field’s own Enter: on a small phone, and in a column", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "House");
  const input = page.getByLabel("Write a task");
  const beside = page.getByRole("group", { name: "For this task" });
  const read = page.getByRole("list", { name: "Read from your words" });
  const repeats = page.getByRole("dialog", { name: "Does it repeat?" });
  const notes = page.getByRole("dialog", { name: "Notes" });
  const noted = notes.getByRole("textbox", { name: "Notes" });
  const written = "Pack for the trip every monday";

  await input.fill(written);
  // Alone in the group: nobody to pick. The others are all there without scrolling the row.
  await expect(beside.getByRole("button", { name: /^(Pick|Add) / })).toHaveCount(3);
  await expect(beside.getByRole("button", { name: "Add notes" })).toBeInViewport({ ratio: 0.99 });
  await expect(read.getByRole("listitem")).toHaveText(/^Every week · Due /);

  // It starts as the words say. Enter in its number is Done, and adds nothing.
  await beside.getByRole("button", { name: "Pick how it repeats" }).click();
  await expect(repeats.getByLabel("Repeat?")).toHaveValue("weekly");
  await repeats.getByLabel("Repeat?").selectOption("custom");
  await repeats.getByLabel("Every how many").fill("3");
  await repeats.getByLabel("Every how many").press("Enter");
  await expect(repeats).toHaveCount(0);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(written);
  await expect(beside.getByRole("button", { name: "Repeats: Every 3 weeks" })).toBeVisible();
  // Of the words, the day is left.
  await expect(read.getByRole("listitem")).toHaveText(/^Due /);

  // Escape keeps the notes, and the words.
  await beside.getByRole("button", { name: "Add notes" }).click();
  await noted.fill("The small tent");
  await page.keyboard.press("Escape");
  await expect(notes).toHaveCount(0);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(written);
  await beside.getByRole("button", { name: "Edit the notes" }).click();
  await expect(noted).toHaveValue("The small tent");
  await notes.getByRole("button", { name: "Close" }).click();
  await expect(notes).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await readLists(page))[0].tasks).toEqual([]);

  await input.press("Enter");
  await expect(input).toHaveValue("");
  await expect.poll(async () => (await readLists(page))[0].tasks.length).toBe(1);
  const [task] = (await readLists(page))[0].tasks;
  expect(task).toMatchObject({
    title: "Pack for the trip",
    notes: "The small tent",
    repeat: "weekly",
    repeatRule: { every: 3, weekdays: [] },
  });
  expect(new Date(`${task.dueDate}T12:00:00Z`).getUTCDay()).toBe(1);

  // In a board's column too, for its list.
  await page.setViewportSize({ width: 800, height: 740 });
  await page.getByRole("group", { name: "Tasks view" }).getByRole("button", { name: "Board" }).click();
  const column = page.getByLabel("Write a task in House");
  await column.fill("Book the ferry");
  await beside.getByRole("button", { name: "Add notes" }).click();
  await noted.fill("Before May");
  await notes.getByRole("button", { name: "Done", exact: true }).click();
  await expect(column).toBeFocused();
  await column.press("Enter");
  await expect
    .poll(async () => (await readLists(page))[0].tasks.map(({ title, notes }) => [title, notes]))
    .toEqual([
      ["Pack for the trip", "The small tent"],
      ["Book the ferry", "Before May"],
    ]);
});

test("a deleted list stays deleted with the page closed right after, and Undo outlives its dialog", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "House");
  await addTasks(page, "Eggs");
  const remove = async () => {
    await page.getByRole("button", { name: "Edit lists" }).click();
    await page.getByRole("dialog", { name: "Lists" }).getByRole("button", { name: "Delete House" }).click();
  };
  await remove();
  await page.getByRole("dialog", { name: "Lists" }).getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Deleted “House” and its 1 task" })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect.poll(async () => (await readLists(page)).map((list) => list.tasks.length)).toEqual([1]);
  await expect.poll(() => todoTitles(page)).toEqual(["Eggs"]);
  await remove();
  await page.goto("/calendar");
  await expect.poll(() => readLists(page)).toEqual([]);
  await openTasks(page);
  await expect(page.getByRole("heading", { name: "Start your first list" })).toBeVisible();
});

test("repeats of every so many and on chosen days, from words and the form, which keeps a draft; links to tap", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "House");
  await addTasks(page, "Gym every mon and thu", "Bins every 2 weeks", "See www.example.com/a");
  await expect(row(page, "Gym")).toContainText("Every Mon and Thu");
  await expect(row(page, "Bins")).toContainText("Every 2 weeks");

  // The link is beside the text, and the text still opens the task.
  const link = row(page, "See www.example.com/a").getByRole("link");
  await expect(link).toHaveAttribute("href", "https://www.example.com/a");
  await row(page, "Bins").getByRole("button", { name: /^Bins/ }).click();
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  await expect(dialog.getByLabel("Repeat?")).toHaveValue("fortnightly");
  await dialog.getByLabel("Repeat?").selectOption("custom");
  await dialog.getByLabel("Every how many").fill("3");
  await dialog.getByRole("button", { name: "Friday" }).click();
  await dialog.getByLabel("Notes").fill("The green one");

  // Escape, then a reload: what was typed is still there.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await openTasks(page);
  await row(page, "Bins").getByRole("button", { name: /^Bins/ }).click();
  await expect(dialog.getByText("Kept from before, not saved yet.")).toBeVisible();
  await expect(dialog.getByLabel("Notes")).toHaveValue("The green one");
  const changed = saved(page, /\/tasks\/[^/]+$/, "PATCH");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await changed;
  await expect(row(page, "Bins")).toContainText(/Every 3 weeks/);
  await row(page, "Bins").getByRole("button", { name: /^Bins/ }).click();
  await expect(dialog.getByText("Kept from before")).toHaveCount(0);
});

/** A second person in the group, in a browser of their own. */
async function join(page: Page, browser: Browser, group: Group) {
  const code = (await (await page.request.post(`/api/planner/spaces/${group.id}/invites`, { data: {} })).json()).data
    .code;
  const other = await (await browser.newContext(contextOptions())).newPage();
  const user = newUser();
  await signUp(other, user, "/signup?next=/calendar");
  await expect(other.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  expect((await other.request.post("/api/planner/spaces/join", { data: { code } })).ok()).toBe(true);
  return { other, user };
}

test("two people at once: theirs beside yours, a task deleted under its page, a tick with their name", async ({
  page,
  browser,
}) => {
  test.slow();
  const group = await setup(page);
  const { other, user } = await join(page, browser, group);
  try {
    await page.reload();
    await openTasks(page);
    await createFirstList(page, "House");
    await addTasks(page, "Paint", "Eggs");
    const id = async (title: string) => (await readLists(page))[0].tasks.find((task) => task.title === title)!.id;
    const paint = await id("Paint");
    const dialog = page.getByRole("dialog", { name: "Edit task" });

    // They write other notes while these are typed: both are there, to choose; what is typed stays.
    await row(page, "Paint").getByRole("button", { name: "Paint", exact: true }).click();
    await dialog.getByLabel("Notes").fill("Blue");
    expect((await other.request.patch(`${base}/${paint}`, { data: { notes: "Green" } })).ok()).toBe(true);
    await expect(dialog.getByText("Changed meanwhile to")).toBeVisible();
    await expect(dialog.getByText("Green", { exact: true })).toBeVisible();
    await expect(dialog.getByLabel("Notes")).toHaveValue("Blue");
    // Save asks for the choice first.
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog.getByRole("button", { name: "Use that" })).toBeFocused();
    await dialog.getByRole("button", { name: "Keep mine" }).click();
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await readLists(page))[0].tasks.find((t) => t.id === paint)?.notes).toBe("Blue");

    // Deleted by them, its page stays, with a way to have it back.
    await row(page, "Paint").getByRole("button", { name: "Paint", exact: true }).click();
    const link = page.url();
    expect((await other.request.delete(`${base}/${paint}`)).ok()).toBe(true);
    await expect(dialog.getByRole("alert").filter({ hasText: "has just been deleted" })).toBeVisible();
    await dialog.getByRole("button", { name: "Add it again" }).click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await readLists(page))[0].tasks.map((t) => [t.title, t.notes]))
      .toEqual([
        ["Paint", "Blue"],
        ["Eggs", ""],
      ]);
    // A link to the one that is gone says so.
    await page.goto(link);
    await expect(dialog.getByText("This task isn’t there any more.")).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();

    // They tick one off: it shows, with their name, before it goes to Done.
    expect((await other.request.patch(`${base}/${await id("Eggs")}`, { data: { isComplete: true } })).ok()).toBe(true);
    await expect(row(page, "Eggs")).toContainText(`${user.name.split(" ")[0]} ticked this off`);
    await expect.poll(() => todoTitles(page)).toEqual(["Paint"]);
  } finally {
    await other.context().close();
  }
});

test("all of a row opens its task but its links, and a tick with the keyboard leaves the focus on the next one", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "House");
  await addTasks(page, "Bins", "Eggs", "Milk");
  const [{ tasks }] = await readLists(page);
  const today = localParts(new Date()).date;
  const fields = { dueDate: today, repeat: "weekly", notes: "By the gate, see https://example.com/bins" };
  expect((await page.request.patch(`${base}/${tasks[0].id}`, { data: fields })).ok()).toBe(true);
  await page.reload();
  await openTasks(page);

  // Its second line too.
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  for (const words of ["Today", "Every week", /By the gate/]) {
    const at = await center(row(page, "Bins").getByText(words, { exact: typeof words === "string" }));
    await page.mouse.click(at.x, at.y);
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  await page.context().route("https://example.com/**", (route) => route.fulfill({ body: "Bins" }));
  const opened = page.waitForEvent("popup");
  await row(page, "Bins").getByRole("link", { name: "example.com" }).click();
  await (await opened).close();
  await expect(dialog).toHaveCount(0);

  // Ticked down the list with Space; with none left, the list's name has the focus.
  const box = (title: string) => page.getByRole("checkbox", { name: title, exact: true });
  await box("Eggs").focus();
  await page.keyboard.press("Space");
  await expect(box("Milk")).toBeFocused();
  await page.keyboard.press("Space");
  await expect(box("Bins")).toBeFocused();
  expect((await page.request.delete(`${base}/${tasks[0].id}`)).ok()).toBe(true);
  await page.reload();
  await openTasks(page);
  await addTasks(page, "Last");
  await box("Last").focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("heading", { name: "House", exact: true })).toBeFocused();
});

test("no row moves under a finger or while the keyboard holds one, and a repeating task both tick moves on once", async ({
  page,
  browser,
}) => {
  test.slow();
  const group = await setup(page);
  const { other } = await join(page, browser, group);
  try {
    await page.reload();
    await openTasks(page);
    await createFirstList(page, "House");
    await addTasks(page, "Aaa", "Bbb", "Ccc", "Ddd");
    const tasks = async () => (await readLists(page))[0].tasks;
    const id = async (title: string) => (await tasks()).find((task) => task.title === title)!.id;
    const box = (title: string) => page.getByRole("checkbox", { name: title, exact: true });
    /** Theirs, written on top of the others. */
    async function addOnTop(title: string) {
      const list = (await readLists(page))[0].id;
      const made = await other.request.post(`${base}/lists/${list}/tasks`, { data: { title } });
      const { data } = (await made.json()) as { data: Task };
      const beforeId = (await tasks()).find((task) => task.id !== data.id)!.id;
      expect((await other.request.post(`${base}/${data.id}/move`, { data: { beforeId } })).ok()).toBe(true);
    }

    // Pressed for as long as a row above should have left and theirs should have come in: it is where it was, and ticked.
    await box("Aaa").click();
    const at = await center(box("Bbb"));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await addOnTop("Theirs");
    await page.waitForTimeout(5000);
    expect(await center(box("Bbb"))).toEqual(at);
    await page.mouse.up();
    await expect(box("Bbb")).toBeChecked();
    await expect.poll(() => todoTitles(page)).toEqual(["Theirs", "Ccc", "Ddd"]);

    // Held by the keyboard, it goes where it was moved to, whatever comes in above it.
    await handle(page, "Ddd").focus();
    await page.keyboard.press("Space");
    await expect(page.getByText("Picked up Ddd, position 3 of 3.")).toBeAttached();
    // As in keyboardMove: the arrows are listened to a moment later.
    await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    await page.keyboard.press("ArrowUp");
    await expect(page.getByText("Ddd moved to position 2 of 3.")).toBeAttached();
    await addOnTop("Late");
    await page.waitForTimeout(5000);
    await page.keyboard.press("Space");
    await expect.poll(() => todoTitles(page)).toEqual(["Late", "Theirs", "Ddd", "Ccc"]);

    // Ticked by both within the wait, it is due a week later, not two.
    const ccc = await id("Ccc");
    const today = localParts(new Date()).date;
    const due = datePlus(today, 1);
    expect((await other.request.patch(`${base}/${ccc}`, { data: { dueDate: due, repeat: "weekly" } })).ok()).toBe(true);
    await expect(row(page, "Ccc")).toContainText("Every week");
    const ticked = other.request.patch(`${base}/${ccc}`, { data: { isComplete: true, expectedDueDate: due } });
    await box("Ccc").click();
    expect((await ticked).ok()).toBe(true);
    await page.waitForTimeout(6000);
    expect((await tasks()).find((task) => task.id === ccc)?.dueDate).toBe(datePlus(due, 7));
  } finally {
    await other.context().close();
  }
});

test("several lines pasted are a task each, a tick keeps a delete's Undo, and moving to another list can be undone", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "House");
  await page.request.post(`${base}/lists`, { data: { name: "Garden" } });
  await page.reload();
  await openTasks(page);
  const input = page.getByLabel("Write a task");

  // N, with the focus in the page, as after Skip to content, goes to the field, which keeps it.
  await page.keyboard.press("n");
  await expect(input).not.toBeFocused();
  await page.locator("main").focus();
  await page.keyboard.press("n");
  await expect(input).toBeFocused();
  await input.evaluate((field) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "- Milk\n- Eggs\n- Bread");
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  await page.getByRole("button", { name: "Add 3 tasks" }).click();
  await expect.poll(() => todoTitles(page)).toEqual(["Milk", "Eggs", "Bread"]);
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");

  // Deleted, then another ticked off: each has its Undo.
  const message = (text: string) => page.getByRole("status").filter({ hasText: text });
  await row(page, "Milk").getByRole("button", { name: "Delete Milk" }).click();
  await page.getByRole("checkbox", { name: "Eggs" }).click();
  await expect(message("Ticked off “Eggs”")).toBeVisible();
  await message("Deleted “Milk”").getByRole("button", { name: "Undo" }).click();
  await expect.poll(() => todoTitles(page)).toEqual(["Milk", "Bread"]);
  await message("Ticked off “Eggs”").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await todoTitles(page)).toSorted()).toEqual(["Bread", "Eggs", "Milk"]);

  // To another list, and back where it was.
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  await row(page, "Milk").getByRole("button", { name: "Milk", exact: true }).click();
  await dialog.getByLabel("List", { exact: true }).selectOption({ label: "Garden" });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(message("Moved “Milk” to Garden").getByRole("button", { name: "Show" })).toBeVisible();
  await message("Moved “Milk” to Garden").getByRole("button", { name: "Undo" }).click();
  await expect.poll(async () => (await todoTitles(page))[0]).toBe("Milk");
});

test("a checklist inside a task: added, ticked, reworded and deleted on its page, with its progress on the card", async ({
  page,
}) => {
  await setup(page);
  await openTasks(page);
  await createFirstList(page, "Home");
  await addTasks(page, "Pack for the trip");
  const card = row(page, "Pack for the trip");
  await expect(card).not.toContainText("done");
  const items = async () => (await readLists(page))[0].tasks[0].checklist!.map(({ title, done }) => [title, done]);

  await card.getByRole("button", { name: /^Pack for the trip/ }).click();
  const dialog = page.getByRole("dialog", { name: "Edit task" });
  const checklist = dialog.getByRole("group", { name: "Checklist" });
  const field = checklist.getByLabel("Add to the checklist");
  await field.fill("Tent");
  await field.press("Enter");
  await expect(checklist.getByRole("checkbox", { name: "Tent" })).toBeVisible();
  await expect(field).toBeFocused();
  // A list pasted is an item each.
  await field.evaluate((input) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", "- Map\n- Rope\n- Stove");
    input.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(checklist.getByRole("checkbox")).toHaveCount(4);
  await checklist.getByRole("checkbox", { name: "Tent" }).check();
  await checklist.getByRole("checkbox", { name: "Rope" }).check();
  await expect(checklist.getByRole("status").first()).toHaveText("2 of 4 done");
  await checklist.getByLabel("Change Map").fill("Maps");
  await checklist.getByLabel("Change Map").press("Enter");
  await expect(checklist.getByRole("checkbox", { name: "Maps" })).toBeVisible();
  await expect.poll(items).toEqual([
    ["Tent", true],
    ["Maps", false],
    ["Rope", true],
    ["Stove", false],
  ]);
  await checkView(page, "a task with a checklist");

  // Deleted, with its Undo; and deleted.
  await checklist.getByRole("button", { name: "Delete Stove" }).click();
  await expect(checklist.getByRole("checkbox")).toHaveCount(3);
  await checklist.getByRole("button", { name: "Undo" }).click();
  await expect(checklist.getByRole("checkbox", { name: "Stove" })).toBeVisible();
  await checklist.getByRole("button", { name: "Delete Stove" }).click();
  // Typed and not added yet: closing the page adds it.
  await field.fill("Torch");
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText("2 of 4 done");
  await expect.poll(items).toEqual([
    ["Tent", true],
    ["Maps", false],
    ["Rope", true],
    ["Torch", false],
  ]);
  await page.reload();
  await expect(card).toContainText("2 of 4 done");
  await checkView(page, "a task's checklist on its card");
});
