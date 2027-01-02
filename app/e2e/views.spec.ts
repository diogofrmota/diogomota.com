import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { checkView, emulateHomeIndicator } from "./checks";
import { accountSetting, expect, newUser, signUp, test } from "./fixtures";
import { card, grid, loadSections, mockBase, openShows, otherPerson, section, tab, userId, viewHeading } from "./shows";

// Every view of the site and of both apps, with their dialogs open and in their
// empty, loading-failed and filled states, through checks.ts: the layout at the
// project's sizes and axe in both themes. Each app's walk-through closes every
// dialog and leaves every view with Back, as a phone's back gesture does.

test.beforeEach(async ({ page, isMobile }) => {
  if (isMobile) await emulateHomeIndicator(page);
  // Each test checks a dozen views or more, with axe twice at each.
  test.slow();
});

async function goBackTo(page: Page, view: string) {
  await page.goBack();
  await expect(viewHeading(page)).toHaveText(view);
}

test("Books shelves and panels @smoke", async ({ page }) => {
  await signUp(page, newUser(), "/signup?next=%2Fbooks");
  await expect(page).toHaveURL("/books");
  await expect(page.getByRole("heading", { name: "Start by discovering books!" })).toBeVisible();
  await checkView(page, "Books empty library");
  const booksTab = (view: string) =>
    page.getByRole("navigation", { name: "Books", exact: true }).getByRole("button", { name: view, exact: true });
  await booksTab("Discover").click();
  await page.getByRole("main").getByRole("searchbox", { name: "Search books" }).fill("a book");
  const search = page.getByRole("main").getByRole("region", { name: "Search results" });
  await expect(search.getByRole("button", { name: "Add a book yourself" })).toBeVisible();
  await checkView(page, "Books search");
  await search.getByRole("button", { name: "Add a book yourself" }).click();
  const form = page.getByRole("dialog", { name: "Add a book" });
  await form.getByLabel("Title").fill("A book with a long title for a narrow shelf");
  await form.getByLabel("Author").fill("A. Reader");
  await form.getByLabel(/^Number of pages/).fill("300");
  await form.getByRole("group", { name: "Shelf" }).getByRole("button", { name: "Reading" }).click();
  await form.getByLabel("Pages read").fill("75");
  await checkView(page, "Books add a book");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(form).toBeHidden();
  await booksTab("Library").click();
  await expect(page.getByText("75 of 300 pages · 25%")).toBeVisible();
  await checkView(page, "Books library");

  await page.getByRole("button", { name: /^A book with a long title for a narrow shelf,/ }).click();
  const panel = page.getByRole("dialog", { name: "A book with a long title for a narrow shelf" });
  await expect(panel.getByRole("group", { name: "Shelf" })).toBeVisible();
  await checkView(page, "Books book panel");
  await page.goBack();
  await expect(panel).toBeHidden();

  await page
    .getByRole("button", { name: "Quick actions for A book with a long title for a narrow shelf" })
    .press("Enter");
  const actions = page.getByRole("dialog", { name: "A book with a long title for a narrow shelf" });
  await expect(actions.getByLabel("Pages read")).toBeVisible();
  await checkView(page, "Books quick actions");
  await page.goBack();
  await expect(actions).toBeHidden();
});

/** A popup's text field starts focused with a mouse; on a touch screen it doesn't (the keyboard would cover the popup). */
async function expectFocusedWithMouse(page: Page, field: Locator) {
  if (await page.evaluate(() => matchMedia("(pointer: fine)").matches)) await expect(field).toBeFocused();
  else await expect(field).not.toBeFocused();
}

test("the site's pages @smoke", async ({ page }) => {
  for (const [path, view] of [
    ["/", "home"],
    ["/about", "about"],
    ["/privacy", "privacy"],
    ["/report-bug", "report a bug"],
    ["/home-screen", "add to home screen"],
    ["/login", "login"],
    ["/signup", "sign up"],
    ["/forgot-password", "forgot password"],
    ["/reset-password", "expired reset link"],
    ["/no-such-page", "404"],
  ]) {
    await page.goto(path);
    await checkView(page, view);
  }

  await page.goto(`/test/error?id=${randomUUID()}`);
  await expect(page.getByRole("heading", { name: "something went wrong" })).toBeVisible();
  await checkView(page, "error page");

  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Movies & TV Shows", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Log in to open Movies & TV Shows" })).toBeVisible();
  await checkView(page, "login prompt");
  await page.keyboard.press("Escape");
  // The website's menu: Apps on a wide screen, the menu on a phone.
  const header = page.getByRole("banner");
  const menu = header.getByRole("button", { name: "Menu" });
  await ((await menu.isVisible()) ? menu : header.getByRole("button", { name: "Apps" })).click();
  await checkView(page, "the website's menu");

  await page.goto("/signup");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  await checkView(page, "sign up with errors");

  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await checkView(page, "apps, logged in");
  // Planner opens on a calendar ready to use, with its apps as tabs.
  await page.getByRole("main").getByRole("link", { name: "Planner", exact: true }).click();
  await expect(page).toHaveURL("/calendar");
  await expect(page.getByRole("navigation", { name: "Planner", exact: true })).toBeVisible();
  await checkView(page, "Planner");
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.getByRole("main").getByRole("link", { name: "Account settings", exact: true }).click();
  await expect(page).toHaveURL("/account");
  await checkView(page, "account");

  // A setting's popup, and the profile picture's, then a photo chosen for it: Adjust your picture.
  await accountSetting(page, "Email").click();
  const email = page.getByRole("dialog", { name: "Email", exact: true });
  // A field focused with a mouse; on a touch screen, the keyboard waits for a tap on it.
  await expectFocusedWithMouse(page, email.getByLabel("Email", { exact: true }));
  await checkView(page, "account, a setting's popup");
  await page.keyboard.press("Escape");
  await expect(email).toBeHidden();
  await page.getByRole("main").getByRole("button", { name: "Profile picture", exact: true }).click();
  const picture = page.getByRole("dialog", { name: "Profile picture", exact: true });
  await expect(picture).toBeVisible();
  await checkView(page, "account, the profile picture's popup");
  await picture.locator('input[type="file"]').setInputFiles({
    name: "me.png",
    mimeType: "image/png",
    buffer: await sharp({ create: { width: 800, height: 600, channels: 3, background: "#3366cc" } })
      .png()
      .toBuffer(),
  });
  const crop = page.getByRole("dialog", { name: "Adjust your picture" });
  await expect(crop.getByRole("button", { name: "Save picture" })).toBeEnabled();
  await checkView(page, "adjust your picture");
  await crop.getByRole("button", { name: "Cancel" }).click();
  await expect(crop).toBeHidden();
});

test("Planner: Calendar, Tasks and the group's settings, every view and dialog, each closed with Back @smoke", async ({
  page,
}) => {
  await signUp(page, newUser(), "/signup?next=/calendar");
  await expect(viewHeading(page)).toHaveText("Calendar");
  await expect(page.getByRole("region", { name: /^(agenda|month|week|day) calendar$/ })).toBeVisible();
  await checkView(page, "Calendar, empty");

  // It opens quick add, whose More options is the form.
  const addEvent = async () => {
    await page.getByRole("button", { name: "Add event", exact: true }).click();
    const quick = page.getByRole("dialog", { name: "New event" });
    await checkView(page, "quick add");
    await quick.getByRole("button", { name: "More options" }).click();
  };
  await addEvent();
  const newEvent = page.getByRole("dialog", { name: "New event" });
  await expectFocusedWithMouse(page, newEvent.getByLabel("Event title"));
  await checkView(page, "new event");
  await page.goBack();
  await expect(newEvent).toBeHidden();
  await page.getByRole("button", { name: "Search events" }).click();
  await expect(page.getByRole("dialog", { name: "Search events" })).toBeVisible();
  await checkView(page, "search events");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await addEvent();
  await newEvent.getByLabel("Event title").fill("Dinner");
  await newEvent.getByRole("button", { name: "Save", exact: true }).click();
  await expect(newEvent).toBeHidden();

  // At 9 today: over by now, most of the day, and folded in the agenda.
  const over = page.getByRole("button", { name: "1 earlier today", expanded: false });
  const dinner = page.getByRole("button", { name: /^(Dinner, 09:00|09:00 Dinner)/ });
  await expect(over.or(dinner).first()).toBeVisible();
  if (await over.isVisible()) await over.click();
  await dinner.click();
  const event = page.getByRole("dialog", { name: "Dinner" });
  await expect(event.getByRole("button", { name: "Edit event" })).toBeVisible();
  await checkView(page, "event");
  await page.goBack();
  await expect(event).toBeHidden();
  // The week is for wider screens: a phone has no Week.
  for (const view of ["Agenda", "Week", "Month"]) {
    const toggle = page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name: view, exact: true });
    if (await toggle.isVisible()) await toggle.click();
    await checkView(page, `Calendar, ${view.toLowerCase()}`);
  }

  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Start your first list" })).toBeVisible();
  await checkView(page, "Tasks, no lists");
  await page.getByLabel("List name").fill("Groceries");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page.getByText("Nothing to do yet. Write the first task above.")).toBeVisible();
  await checkView(page, "Tasks, empty list");
  for (const title of ["Apples", "Bread", "Coffee"]) {
    await page.getByLabel("Write a task").fill(title);
    await page.getByLabel("Write a task").press("Enter");
  }
  // Ticked off, it moves to the Done section, which opens with a click.
  await page.getByRole("checkbox", { name: "Coffee" }).click();
  await page.getByText("Done (1)").click();
  await expect(page.getByRole("list", { name: "Done" }).getByRole("checkbox", { name: "Coffee" })).toBeChecked();
  // Once saved: "Saving…" fades in when saving is slow, and axe would catch it half faded.
  await expect(page.getByText("Saving…")).toHaveCount(0);
  await checkView(page, "Tasks");
  // What is beside the field while it is used, and the whole form of a new task.
  await page.getByLabel("Write a task").fill("Milk tomorrow");
  await expect(page.getByRole("button", { name: "Pick the due date" })).toBeVisible();
  await checkView(page, "Tasks, writing one");
  await page.getByRole("button", { name: "More", exact: true }).click();
  const starting = page.getByRole("dialog", { name: "New task" });
  await checkView(page, "a new task");
  await page.goBack();
  await expect(starting).toBeHidden();
  await page.getByLabel("Write a task").fill("");

  await page.getByRole("button", { name: /^Apples/ }).click();
  const task = page.getByRole("dialog", { name: "Edit task" });
  await checkView(page, "task");
  await page.goBack();
  await expect(task).toBeHidden();
  await page.getByRole("button", { name: "Edit lists" }).click();
  const lists = page.getByRole("dialog", { name: "Lists" });
  await checkView(page, "lists");
  await page.goBack();
  await expect(lists).toBeHidden();
  await page.getByRole("button", { name: /^Bread/ }).click();
  await task.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Deleted “Bread”" })).toBeVisible();
  await checkView(page, "undo delete");
  // From 48rem up (not on a phone), the board: every list a column.
  const tasksView = page.getByRole("group", { name: "Tasks view" });
  if (await tasksView.isVisible()) {
    await tasksView.getByRole("button", { name: "Board" }).click();
    await expect(page.getByRole("region", { name: "Groceries", exact: true })).toBeVisible();
    await checkView(page, "Tasks, board");
    await tasksView.getByRole("button", { name: "List" }).click();
  }

  await page.goto("/planner/settings");
  await expect(viewHeading(page)).toHaveText("Group settings");
  // Without a share sheet: the link is copied, and shown.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => Object.defineProperty(Navigator.prototype, "share", { value: undefined }));
  await page.getByRole("region", { name: "Members" }).getByRole("button", { name: "Share invite link" }).click();
  await expect(page.getByLabel("Invite link")).toHaveValue(/\/join\/.{8}$/);
  // The settings rows start folded.
  await page.getByRole("button", { name: /^Calendar in your phone/ }).click();
  await expect(page.getByLabel("Calendar link")).toHaveValue(/\/api\/calendar\//);
  await checkView(page, "Group settings");
  // The last member: leaving deletes the group, so it asks first.
  await page.getByRole("button", { name: /^Delete this group/ }).click();
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  await checkView(page, "Group settings, confirm leave");
  await page.goto("/planner/notifications");
  await expect(viewHeading(page)).toHaveText("Notifications");
  await expect(page.getByRole("region", { name: "What to tell you" })).toBeVisible();
  await checkView(page, "Notifications");

  await goBackTo(page, "Group settings");
  await goBackTo(page, "Tasks");
  await goBackTo(page, "Calendar");
});

test("Shows: every view and dialog, each closed with Back @smoke", async ({ page, browser }) => {
  const me = await openShows(page);
  // A new account's guide.
  const main = page.getByRole("main");
  const guide = main.getByRole("region", { name: "Add a few TV shows" });
  const glass = card(grid(guide, "TV shows to choose from"), "Glass Meridian");
  await expect(glass).toBeVisible();
  await expect(guide.getByTestId("skeleton")).toHaveCount(0);
  await glass.click();
  const chooser = guide.getByRole("group", { name: "Add Glass Meridian as" });
  await expect(chooser.getByRole("button")).toHaveText(["Planned", "Watching", "Completed", "Cancel"]);
  await checkView(page, "Library, the guide's status chooser");
  await chooser.getByRole("button", { name: "Watching" }).click();
  const lastWatched = guide.getByRole("group", { name: "Last watched" });
  await expect(lastWatched.getByLabel("Season", { exact: true })).toBeFocused();
  await checkView(page, "Library, the guide's last episode watched");
  await lastWatched.getByRole("button", { name: "Save" }).click();
  await expect(glass).toHaveAccessibleName(/, in your library as Watching$/);
  await checkView(page, "Library, the guide");
  await main.getByRole("button", { name: "Done", exact: true }).click();
  await expect(card(grid(section(page, "Watching"), "Watching TV shows"), "Glass Meridian")).toBeVisible();

  await tab(page, "Discover").click();
  await expect(card(grid(page, "Popular TV shows"), "Harbor Lights")).toBeVisible();
  await loadSections(page);
  await checkView(page, "Discover");

  await page.route("**/api/books/search?*", (route) =>
    route.fulfill({
      json: {
        data: [{ catalogId: "OL999000001W", title: "The Harbor", author: "Someone", coverId: null, totalPages: 200 }],
      },
    }),
  );
  const input = page.getByRole("main").getByRole("searchbox", { name: "Search movies, TV shows and books" });
  await input.fill("harbor");
  const search = page.getByRole("main").getByRole("region", { name: "Search results" });
  await expect(card(grid(search, "Movies and TV shows found"), "Harbor Lights")).toBeVisible();
  await checkView(page, "search");
  await card(grid(search, "Movies and TV shows found"), "Harbor Lights").click();
  const title = page.getByRole("dialog", { name: "Harbor Lights" });
  await expect(title.getByRole("group", { name: "Add to Library" })).toBeVisible();
  await checkView(page, "title");
  // It is where the card was: sooner, it would be the second tap of a double tap (second-tap.ts).
  await page.waitForTimeout(400);
  await title.getByRole("group", { name: "Add to Library" }).getByRole("button", { name: "Watching" }).click();
  await expect(title.getByRole("status")).toHaveText("In your library");
  await checkView(page, "title in the library");
  await page.goBack();
  await expect(title).toBeHidden();
  await expect(search).toBeVisible();
  await input.fill("");
  await expect(search).toBeHidden();

  await tab(page, "Library").click();
  await expect(card(grid(section(page, "Watching"), "Watching TV shows"), "Harbor Lights")).toBeVisible();
  await checkView(page, "Library");
  await page.getByRole("button", { name: "Quick actions for Harbor Lights" }).press("Enter");
  const actions = page.getByRole("dialog", { name: "Harbor Lights" });
  await expect(actions.getByRole("group", { name: "Status" })).toBeVisible();
  await checkView(page, "quick actions");
  await page.goBack();
  await expect(actions).toBeHidden();

  // A friend, with a title in their library, and someone asking to be one.
  const friend = await otherPerson(browser);
  const asker = await otherPerson(browser);
  const myId = await userId(me.username);
  await friend.page.request.post("/api/shows/library", {
    data: { type: "tv", tmdbId: mockBase + 101, status: "watching" },
  });
  expect((await page.request.post("/api/social/friends", { data: { username: friend.user.username } })).status()).toBe(
    201,
  );
  expect((await friend.page.request.post(`/api/social/friends/${myId}/accept`, { data: {} })).status()).toBe(200);
  expect((await asker.page.request.post("/api/social/friends", { data: { username: me.username } })).status()).toBe(
    201,
  );

  expect(
    (
      await friend.page.request.post("/api/books", {
        data: {
          title: "A friend's current book",
          author: "A. Reader",
          shelf: "currently-reading",
          totalPages: 240,
          pagesRead: 60,
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/shows/profile");
  await expect(page.getByRole("button", { name: `Accept ${asker.user.username}` })).toBeVisible();
  const friendLink = page
    .getByRole("list", { name: "Your friends" })
    .getByRole("link", { name: new RegExp(friend.user.username) });
  await expect(friendLink).toBeVisible();
  await checkView(page, "Shows Profile friends");
  await page.getByText("Blocked people").click();
  await checkView(page, "Shows Profile blocked people");
  await friendLink.click();
  // Their own page (its first visit can take a while to load): your profile has Harbor Lights too.
  await expect(page).toHaveURL(`/shows/profile/${friend.id}`);
  const profile = page.getByRole("main");
  await expect(profile.getByRole("heading", { name: friend.user.name, level: 1 })).toBeVisible();
  await expect(profile.getByRole("link", { name: /Harbor Lights/ })).toBeVisible();
  await checkView(page, "Shows friend's profile");
  await page.goBack();
  await expect(friendLink).toBeVisible();
  await page.goto(`/books/profile/${friend.id}`);
  await expect(page.getByRole("main")).toContainText("A friend's current book");
  await checkView(page, "Books friend's profile");
  await page.getByRole("navigation", { name: "Books", exact: true }).getByRole("button", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: me.name, level: 1 })).toBeVisible();
  await checkView(page, "Books Profile");
  await friend.context.close();
  await asker.context.close();
});

test("Recipes: every view and dialog, each closed with Back @smoke", async ({ page }) => {
  await signUp(page, newUser(), "/signup?next=/recipes");
  await expect(page.getByRole("heading", { name: "Your recipes, in one place" })).toBeVisible();
  await checkView(page, "Recipes, empty");
  // One page: no tab bar.
  await expect(page.getByRole("navigation", { name: "Recipes", exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Add your first recipe" }).click();
  const form = page.getByRole("dialog", { name: "New recipe" });
  await expectFocusedWithMouse(page, form.getByLabel("Import from a link"));
  await checkView(page, "new recipe");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Enter a title.")).toBeVisible();
  await checkView(page, "new recipe with errors");
  await page.goBack();
  await expect(form).toBeHidden();

  // Filled: a recipe with everything (two photos), and a plain one.
  const created = await page.request.post("/api/recipes", {
    data: {
      title: "Roast chicken with lemon, garlic and thyme, and a very long name to wrap",
      servings: 4,
      ingredients: ["For the chicken:", "1 whole chicken (1.5 kg)", "2 lemons", "6 cloves garlic", "Salt, to taste"],
      steps: ["Heat the oven to 200°C.", "Stuff the chicken with the lemons and garlic, and roast for 90 minutes."],
      notes: "Rest it for 15 minutes before carving.",
      sourceUrl: "https://www.bbcgoodfood.com/recipes/roast-chicken",
      tags: ["Dinner", "Sunday", "Family"],
    },
  });
  const recipe = (await created.json()).data;
  for (const background of ["#d35400", "#16a085"]) {
    const buffer = await sharp({ create: { width: 800, height: 600, channels: 3, background } })
      .png()
      .toBuffer();
    const added = await page.request.post(`/api/recipes/${recipe.id}/photos`, {
      multipart: { photo: { name: "dish.png", mimeType: "image/png", buffer } },
    });
    expect(added.status()).toBe(201);
  }
  expect(
    (await page.request.post("/api/recipes", { data: { title: "Toast", servings: 2, tags: ["Breakfast"] } })).ok(),
  ).toBe(true);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Toast/ })).toBeVisible();
  await checkView(page, "Recipes, filled");

  await page.getByRole("button", { name: /^Roast chicken/ }).click();
  const dialog = page.getByRole("dialog", { name: /^Roast chicken/ });
  await expect(dialog.getByRole("img", { name: /^Photo of Roast chicken/ })).toBeVisible();
  await checkView(page, "recipe");
  await dialog.getByRole("button", { name: "Photo 2" }).click();
  await expect(dialog.getByRole("img", { name: "Photo 2 of Roast chicken" })).toBeVisible();
  await checkView(page, "recipe, a photo picked");
  await dialog.getByRole("button", { name: "Add to a task list" }).click();
  const toTasks = page.getByRole("dialog", { name: "Add to a task list" });
  await expect(toTasks.getByRole("combobox", { name: "List" })).toBeVisible();
  await checkView(page, "ingredients to a task list");
  await page.goBack();
  await expect(toTasks).toBeHidden();
  // For six: 3 lemons.
  await dialog.getByRole("button", { name: "More servings" }).click();
  await dialog.getByRole("button", { name: "More servings" }).click();
  await expect(dialog.getByText("3 lemons")).toBeVisible();
  // No shopping list, and no favourites.
  await expect(dialog.getByRole("button", { name: /shopping list|Favourite/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit recipe" });
  await expect(edit.getByRole("button", { name: "Remove the tag Sunday" })).toBeVisible();
  await checkView(page, "edit recipe");
  await page.goBack();
  await expect(edit).toBeHidden();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /^Favourite Toast/ })).toHaveCount(0);

  expect((await page.request.delete(`/api/recipes/${recipe.id}`)).ok()).toBe(true);
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  const bin = page.getByRole("dialog", { name: "Bin" });
  await expect(bin.getByRole("button", { name: /^Restore Roast chicken/ })).toBeVisible();
  await checkView(page, "recipes' bin");
  await page.goBack();
  await expect(bin).toBeHidden();
});

test("Fitness: every view and dialog, each closed with Back @smoke", async ({ page }) => {
  // The most views of any app: over a minute alone, and near three with four tests at once.
  test.setTimeout(300_000);
  const fitnessTab = (view: string) =>
    page.getByRole("navigation", { name: "Fitness", exact: true }).getByRole("button", { name: view, exact: true });
  await signUp(page, newUser(), "/signup?next=/fitness");
  await expect(page.getByRole("button", { name: "Work out your daily maintenance" })).toBeVisible();
  await checkView(page, "Diet, empty");
  await fitnessTab("Workout").click();
  await expect(page.getByRole("heading", { name: "Plan your workouts" })).toBeVisible();
  await expect(page.getByText("No workout or run yet today.")).toBeVisible();
  await checkView(page, "Workout, empty");
  await fitnessTab("Stats").click();
  await expect(page.getByRole("heading", { name: "Your stats, over time" })).toBeVisible();
  await checkView(page, "Stats, empty");
  await goBackTo(page, "Workout");

  await page.getByRole("button", { name: "Create your first routine" }).click();
  const routine = page.getByRole("dialog", { name: "New routine" });
  await expectFocusedWithMouse(page, routine.getByLabel("Name"));
  await checkView(page, "new routine");
  await routine.getByRole("button", { name: "Save" }).click();
  await expect(routine.getByText("Enter a name, like Push day.")).toBeVisible();
  await checkView(page, "new routine with errors");
  await page.goBack();
  await expect(routine).toBeHidden();

  // The day's dialogs, with nothing yet.
  await page.getByRole("button", { name: "Start workout" }).click();
  const start = page.getByRole("dialog", { name: "Start a workout" });
  await expect(start.getByRole("button", { name: "Start without a routine" })).toBeVisible();
  await checkView(page, "start a workout, no routines");
  await page.goBack();
  await expect(start).toBeHidden();
  await page.getByRole("button", { name: "Log a run" }).click();
  const newRun = page.getByRole("dialog", { name: "Log a run" });
  await expectFocusedWithMouse(page, newRun.getByLabel("Distance in km"));
  await newRun.getByRole("button", { name: "Save" }).click();
  await expect(newRun.getByText("Enter the distance in km, like 5.2.")).toBeVisible();
  await checkView(page, "log a run with errors");
  await page.goBack();
  await expect(newRun).toBeHidden();
  await goBackTo(page, "Diet");
  await page.getByRole("button", { name: "Work out your daily maintenance" }).click();
  const maintenance = page.getByRole("dialog", { name: "Your daily maintenance" });
  await expect(maintenance.getByRole("button", { name: "Allow", exact: true })).toBeVisible();
  await checkView(page, "the kcal calculator, asked first");
  await page.goBack();
  await expect(maintenance).toBeHidden();
  // Asked first (Diet above was seen without them).
  await page.getByRole("button", { name: "Allow", exact: true }).click();
  await page.getByRole("button", { name: "Health data", exact: true }).click();
  const health = page.getByRole("dialog", { name: "Health data" });
  await checkView(page, "health data");
  await page.goBack();
  await expect(health).toBeHidden();
  await page.getByRole("button", { name: "Work out your daily maintenance" }).click();
  await maintenance.getByRole("button", { name: "Save" }).click();
  await expect(maintenance.locator("[aria-invalid='true']").first()).toBeVisible();
  await checkView(page, "the kcal calculator with errors");
  await page.goBack();
  await expect(maintenance).toBeHidden();
  await page.getByRole("button", { name: "Add supplements" }).click();
  const supplements = page.getByRole("dialog", { name: "Supplements" });
  await checkView(page, "supplements, none");
  await page.goBack();
  await expect(supplements).toBeHidden();
  await page.getByRole("button", { name: "Goal 2,000 ml" }).click();
  const goals = page.getByRole("dialog", { name: "Your goals" });
  await checkView(page, "your goals");
  await page.goBack();
  await expect(goals).toBeHidden();
  await page.getByRole("button", { name: "Choose cards" }).click();
  const cards = page.getByRole("dialog", { name: "Choose cards" });
  await checkView(page, "choose cards");
  await page.goBack();
  await expect(cards).toBeHidden();

  // Filled: a routine, six weeks of workouts and runs, two months of days, supplements.
  const lisbonToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
  const day = (n: number) =>
    new Date(Date.parse(`${lisbonToday}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/fitness${path}`, { data });
    expect(response.status(), path).toBe(201);
    return (await response.json()).data;
  };
  await post("/routines", {
    name: "Push day, with a very long name to see that it wraps and pushes nothing out",
    exercises: [
      { name: "Bench press", sets: 3, reps: 8 },
      { name: "Overhead press", sets: 3, reps: 10 },
      { name: "Dips", sets: 3, reps: 12 },
    ],
  });
  for (let week = 6; week >= 1; week--) {
    await post("/workouts", {
      date: day(week * 7 - 2),
      name: "Push day",
      exercises: [
        {
          id: randomUUID(),
          name: "Bench press",
          sets: [8, 8, 7].map((reps) => ({ reps, weightKg: 70 - week * 2.5, done: true })),
        },
        { id: randomUUID(), name: "Dips", sets: [12, 10].map((reps) => ({ reps, weightKg: null, done: true })) },
      ],
    });
    await post("/runs", { date: day(week * 7 - 4), distanceM: 4000 + week * 700, durationS: 1500 + week * 240 });
  }
  for (let n = 60; n >= 0; n--) {
    const response = await page.request.patch(`/api/fitness/days/${day(n)}`, {
      data: { waterMl: 1000 + ((n * 250) % 1500), weightKg: 80 - n * 0.04 },
    });
    expect(response.ok()).toBe(true);
  }
  for (let n = 20; n >= 0; n--)
    await post("/meals", {
      date: day(n),
      title: n % 3 ? "Porridge" : "Chicken and rice",
      kcal: 1800 + ((n * 170) % 900),
    });
  await post("/meals", {
    date: day(0),
    title: "Leftovers, with a name long enough to see that it wraps and pushes nothing",
    kcal: 1450,
  });
  const told = { sex: "female", birthYear: 1990, heightCm: 165, activity: "light" };
  expect((await page.request.patch("/api/fitness/maintenance", { data: { maintenance: told } })).ok()).toBe(true);
  // Today: the water's goal met (its card green), and up on yesterday's weight
  // (body weight folded to a line, green, with the change).
  await page.request.patch(`/api/fitness/days/${day(0)}`, { data: { waterMl: 2000, weightKg: 80.5 } });
  await post("/supplements", { name: "Creatine" });
  await post("/supplements", { name: "Vitamin D" });
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Creatine" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Creatine" }).check();
  await expect(page.getByRole("button", { name: /^Body weight\s*80\.5 kg\s*\+0\.5 kg\s*since/ })).toBeVisible();
  await checkView(page, "Diet, filled");
  // A meal changed in its place, with one like it suggested for the next.
  await page.getByRole("button", { name: /^Change Leftovers/ }).click();
  await page.getByRole("form", { name: "Add a meal" }).getByLabel("Meal", { exact: true }).fill("por");
  await expect(page.getByRole("list", { name: "Meals from before" })).toBeVisible();
  await checkView(page, "Diet, a meal being changed");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("form", { name: "Add a meal" }).getByLabel("Meal", { exact: true }).fill("");
  await page.getByRole("button", { name: "Change your maintenance" }).click();
  await expect(maintenance.locator("output")).toContainText("kcal a day");
  await checkView(page, "the kcal calculator, filled");
  await page.goBack();
  await expect(maintenance).toBeHidden();
  // On a phone it is where the calculator's button was: not the second tap of a double tap (second-tap.ts).
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Previous day" }).click();
  await expect(page.getByText("Filling in yesterday").filter({ visible: true })).toHaveCount(1);
  await checkView(page, "Diet, yesterday");
  await page.getByRole("button", { name: "Back to today" }).click();
  await page.getByRole("button", { name: "Edit supplements" }).click();
  const list = page.getByRole("dialog", { name: "Supplements" });
  await list.getByRole("button", { name: "Remove Vitamin D" }).click();
  await expect(list.getByRole("status")).toBeVisible();
  // Focused, its Undo waits for the checks.
  await list.getByRole("button", { name: "Undo" }).focus();
  await checkView(page, "supplements, one just removed");
  await list.getByRole("button", { name: "Undo" }).click();
  await page.goBack();
  await expect(list).toBeHidden();

  await fitnessTab("Workout").click();
  await expect(page.getByRole("button", { name: /^Start Push day/ }).first()).toBeVisible();
  await checkView(page, "Workout, filled");
  await page
    .getByRole("button", { name: /^Start Push day/ })
    .first()
    .click();
  const workout = page.getByRole("dialog", { name: /^Push day/ });
  const bench = workout.getByRole("region", { name: "Bench press" });
  await bench.getByLabel("Set 1 weight in kg").fill("72.5");
  await bench.getByRole("button", { name: "Set 1 done" }).click();
  await expect(workout.getByText("A personal record", { exact: true })).toBeVisible();
  await expect(workout.getByRole("timer")).toBeVisible();
  await checkView(page, "workout, resting");
  await workout.getByRole("button", { name: "Skip" }).click();
  // With nothing to count yet, a tick asks for it.
  await workout.getByLabel("Add an exercise").fill("Plank");
  await workout.getByRole("button", { name: "Add", exact: true }).click();
  await workout.getByRole("region", { name: "Plank" }).getByRole("button", { name: "Set 1 done" }).click();
  await expect(workout.getByText("Enter how many seconds it lasted, then tick it.")).toBeVisible();
  await checkView(page, "workout, a set asked for its time");
  await workout.getByRole("button", { name: "Rest timer: 1:30" }).click();
  const rest = page.getByRole("dialog", { name: "Rest timer" });
  await checkView(page, "rest timer");
  await page.goBack();
  await expect(rest).toBeHidden();
  await workout.getByRole("button", { name: "Edit Plank" }).click();
  const exercise = page.getByRole("dialog", { name: "Edit exercise" });
  await exercise.getByLabel("Name").fill("Dips");
  await exercise.getByRole("button", { name: "Save" }).click();
  await expect(exercise.getByRole("button", { name: "Put them together" })).toBeVisible();
  await checkView(page, "edit exercise, joining another");
  await page.goBack();
  await expect(exercise).toBeHidden();
  await workout.getByRole("button", { name: "Remove Dips" }).click();
  await expect(workout.getByText("Dips removed.")).toBeVisible();
  await workout.getByRole("button", { name: "Undo" }).focus();
  await checkView(page, "workout, an exercise just removed");
  await workout.getByRole("button", { name: "Undo" }).click();
  await page.goBack();
  await expect(workout).toBeHidden();
  await expect(page.getByRole("button", { name: /^Continue Push day/ })).toBeVisible();
  await page.getByRole("button", { name: /^Edit Push day/ }).click();
  const edit = page.getByRole("dialog", { name: "Edit routine" });
  await expect(edit.getByLabel("Exercise 3", { exact: true })).toHaveValue("Dips");
  await checkView(page, "edit routine");
  await page.goBack();
  await expect(edit).toBeHidden();
  await page.getByRole("button", { name: "New routine" }).waitFor();
  await page.getByRole("button", { name: "Add goal" }).click();
  const liftGoal = page.getByRole("dialog", { name: "New lift goal" });
  await liftGoal.getByRole("button", { name: "Save" }).click();
  await expect(liftGoal.locator("[aria-invalid='true']").first()).toBeVisible();
  await checkView(page, "a lift's goal with errors");
  await page.goBack();
  await expect(liftGoal).toBeHidden();

  // The Running side: a race to come, one to log, results of both kinds.
  await post("/races", {
    date: day(-30),
    name: "Lisbon Half Marathon",
    kind: "official",
    distanceM: 21097,
    goalS: 7200,
  });
  await post("/races", { date: day(2), name: "Friday 5K", kind: "casual", distanceM: 5000, goalS: 1500 });
  await post("/runs", {
    date: day(9),
    distanceM: 5000,
    durationS: 1490,
    kind: "casual",
    name: "Parkrun",
    goalPaceS: 300,
  });
  await page.getByRole("button", { name: "Running", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Log result of Friday 5K" })).toBeVisible();
  await checkView(page, "Workout, Running, filled");
  await page.getByRole("button", { name: "Plan another race", exact: true }).click();
  const plan = page.getByRole("dialog", { name: "Plan a race" });
  await plan.getByRole("button", { name: "Save" }).click();
  await expect(plan.locator("[aria-invalid='true']").first()).toBeVisible();
  await checkView(page, "plan a race with errors");
  await page.goBack();
  await expect(plan).toBeHidden();
  await page
    .getByRole("main")
    .getByRole("button", { name: /Run\s*\d/ })
    .first()
    .click();
  const run = page.getByRole("dialog", { name: "Run" });
  await expect(run.getByLabel("Distance in km")).not.toHaveValue("");
  await checkView(page, "run");
  await page.goBack();
  await expect(run).toBeHidden();

  await fitnessTab("Stats").click();
  await expect(page.getByRole("heading", { name: "Personal records" })).toBeVisible();
  await page.getByText("Show as a table").first().click();
  await checkView(page, "Stats, filled");
  const side = (name: string) =>
    page.getByRole("group", { name: "Show", exact: true }).getByRole("button", { name, exact: true }).click();
  await side("Habits");
  await expect(page.getByText("Show as a table").first()).toBeVisible();
  await checkView(page, "Stats, habits");
  await side("Running");
  await expect(page.getByRole("group", { name: /^Distance run each week/ })).toBeVisible();
  await checkView(page, "Stats, running");
  await side("Lifting");
  // A chart's point, shown from the keyboard.
  await page.getByRole("group", { name: /^Bench press, 1-rep max each day/ }).focus();
  await checkView(page, "Stats, lifting");
  await goBackTo(page, "Workout");
  await goBackTo(page, "Diet");
});

// Apart from the walk above, which is long enough.
test("Fitness: the streak, the reminders, the ready-made routines, a week and a year @smoke", async ({ page }) => {
  await signUp(page, newUser(), "/signup?next=/fitness");
  await expect(page.getByRole("region", { name: "Meals" })).toBeVisible();
  const lisbonToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
  const day = (n: number) =>
    new Date(Date.parse(`${lisbonToday}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  // Two weeks of runs, all but the last days, which the rest days earned keep.
  for (let n = 15; n >= 2; n--) {
    const response = await page.request.post("/api/fitness/runs", {
      data: { date: day(n), distanceM: 4000 + n * 100, durationS: 1500 + n * 40 },
    });
    expect(response.status()).toBe(201);
  }
  const reminders = await page.request.patch("/api/fitness/settings", { data: { trainDays: [1, 3, 5] } });
  expect(reminders.ok()).toBe(true);
  /** The Monday of the week before this one. */
  const lastMonday = day(((new Date(`${lisbonToday}T12:00:00Z`).getUTCDay() + 6) % 7) + 7);
  for (const [panel, title] of [
    ["streak", "Your streak"],
    ["reminders", "Reminders"],
    ["programs:home", "Ready-made routines"],
    [`week:${lastMonday}`, /^Your week/],
    [`year:${day(15).slice(0, 4)}`, /^Your \d{4}$/],
  ] as const) {
    await page.goto(`/fitness?p=${encodeURIComponent(panel)}`);
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await checkView(page, `Fitness, ${panel.split(":")[0]}`);
  }
});

test("a load that fails says so, and Retry loads it again", async ({ page, isMobile }) => {
  // What a failed load says is the same at any size; the phone walks the views above.
  test.skip(isMobile, "the same on a phone");
  const offline = /Could not reach the server\. Check your connection\.|couldn’t be loaded\./;
  const failing = async (path: string | RegExp, view: () => Promise<void>, name: string) => {
    await page.route(path, (route) =>
      route.request().method() === "GET" ? route.abort("internetdisconnected") : route.fallback(),
    );
    await view();
    const alert = page.getByRole("main").getByRole("alert").filter({ hasText: offline });
    await expect(alert).toBeVisible();
    await checkView(page, `${name}, failed to load`);
    await page.unroute(path);
    await alert.getByRole("button", { name: "Retry" }).click();
    await expect(alert).toBeHidden();
  };

  await signUp(page, newUser(), "/signup?next=/calendar");
  await expect(viewHeading(page)).toHaveText("Calendar");
  // Persisted data from before stays shown under the alert (components/common/QueryProvider).
  await failing(
    /\/api\/planner\/events(\?|$)/,
    async () => {
      await page.reload();
    },
    "Calendar",
  );
  await expect(page.getByRole("region", { name: /^(agenda|month|week|day) calendar$/ })).toBeVisible();
  await failing(
    "**/api/planner/tasks",
    async () => {
      await page.goto("/tasks");
    },
    "Tasks",
  );
  await expect(page.getByRole("heading", { name: "Start your first list" })).toBeVisible();
  await failing(
    "**/api/planner/spaces",
    async () => {
      await page.goto("/planner/settings");
    },
    "Group settings",
  );
  await expect(page.getByRole("listitem").filter({ hasText: "· you" })).toBeVisible();

  await failing(
    "**/api/shows/library",
    async () => {
      await page.goto("/shows");
    },
    "Shows Library",
  );
  await expect(page.getByRole("heading", { name: "Add a few TV shows" })).toBeVisible();
  // Not Popular or Trending, which the guide just loaded: Discover shows those again without asking.
  await failing(
    "**/api/shows/discover/tv/top-rated",
    async () => {
      await tab(page, "Discover").click();
      await section(page, "Top Rated").scrollIntoViewIfNeeded();
    },
    "Discover",
  );
  await expect(grid(page, "Top Rated TV shows").getByRole("listitem").first()).toBeVisible();
  await failing("**/api/social/friends", () => page.goto("/shows/profile").then(() => {}), "Shows Profile friends");
  await expect(page.getByText("No friends yet.", { exact: false })).toBeVisible();
});
