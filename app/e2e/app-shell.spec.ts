import { type Locator, type Page } from "@playwright/test";
import {
  expect,
  followAccountMenu,
  homeLink,
  linkNames,
  newUser,
  openFromHome,
  putAway,
  saveTheme,
  signUp,
  test,
  type TestUser,
} from "./fixtures";

// The tabs, of the apps with views of their own. Shows (Movies and TV Shows)
// and Books are Trackers' tabs (docs/decisions/0025): Trackers in the top bar,
// over their own tabs. Calendar, Tasks and Recipes have one view each, and are
// Planner's tabs, each its page (docs/decisions/0027), with the group's settings
// (a page of their own, /planner/settings) before Account.
const appViews = [
  {
    path: "/shows",
    name: "Movies & TV Shows",
    title: "Trackers",
    page: "TV Shows",
    views: ["Library", "Discover", "Profile"],
  },
  {
    path: "/movies",
    name: "Movies & TV Shows",
    title: "Trackers",
    page: "Movies",
    views: ["Library", "Discover", "Profile"],
  },
  { path: "/books", name: "Books", title: "Trackers", views: ["Library", "Discover", "Profile"] },
  { path: "/fitness", name: "Fitness", title: "Fitness", views: ["Today", "Workouts", "Progress"] },
] as const;
const plannerApps = [
  { path: "/calendar", name: "Calendar" },
  { path: "/tasks", name: "Tasks" },
  { path: "/recipes", name: "Recipes" },
] as const;

/** A view's URL: the app's own path for its first view, the view under it for the others. */
const viewUrl = (app: (typeof appViews)[number], view: string) =>
  view === app.views[0] ? app.path : `${app.path}/${view.toLowerCase()}`;
/** A view's heading: its tab's name, but your own profile is your name. */
const headingOf = (view: string, user: TestUser) => (view === "Profile" ? user.name : view);

/** The top bar: ‹ Home, the app's name and Account; the app's tabs are in it too. */
const topBar = (page: Page) => page.getByRole("banner");
/** The app's tabs: in the middle of the top bar on a wide screen, along the bottom on a phone. */
const tabBar = (page: Page, app: string) => page.getByRole("navigation", { name: app, exact: true });
const tab = (page: Page, app: string, view: string) =>
  tabBar(page, app).getByRole("button", { name: view, exact: true });
/** The heading of the view that is showing (hidden views are out of the accessibility tree). */
const viewHeading = (page: Page) => page.getByRole("main").getByRole("heading", { level: 1 });

async function openApp(page: Page, path: string) {
  const user = newUser();
  await signUp(page, user, `/signup?${new URLSearchParams({ next: path })}`);
  await expect(page).toHaveURL(path, { timeout: 30000 });
  if (path === "/calendar") {
    await expect(viewHeading(page)).toHaveText("Calendar");
  }
  return user;
}

/** Saves a theme in Account (/account), opened from the account menu. */
async function chooseTheme(page: Page, theme: "Dark" | "Light") {
  await followAccountMenu(page, "Account");
  await expect(page).toHaveURL("/account");
  await saveTheme(page, theme);
}

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test("each app's tabs switch views, each at its own URL, without loading a page, in a header that stays at the top; ‹ Home goes to / @smoke", async ({
  page,
}) => {
  const user = await openApp(page, "/calendar");
  // Planner's apps, one view each: Planner in the top bar, the group's settings before Account, and its apps as
  // tabs, links to their pages.
  for (const app of plannerApps) {
    await page.goto(app.path);
    await expect(page).toHaveTitle(`${app.name} · diogo mota`);
    await expect(viewHeading(page)).toHaveText(app.name);
    await expect(topBar(page)).toContainText("Planner");
    expect(await linkNames(topBar(page))).toEqual([
      "Home",
      "Calendar",
      "Tasks",
      "Recipes",
      "Notifications",
      "Group settings",
      "Account",
    ]);
    // On the right: the gear, then the user's picture, side by side.
    const gear = (await topBar(page).getByRole("link", { name: "Group settings", exact: true }).boundingBox())!;
    const account = (await topBar(page).getByRole("link", { name: "Account", exact: true }).boundingBox())!;
    expect(Math.abs(gear.x + gear.width - account.x)).toBeLessThanOrEqual(1);
    expect(gear.y).toBe(account.y);
    const nav = topBar(page).getByRole("navigation", { name: "Planner", exact: true });
    await expect(nav.getByRole("link")).toHaveText(plannerApps.map((each) => each.name));
    await expect(nav.getByRole("link", { name: app.name, exact: true })).toHaveAttribute("aria-current", "page");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
  }
  // A tab opens its app's page; the gear, the group's settings, whose ‹ Planner goes back to it.
  await tabBar(page, "Planner").getByRole("link", { name: "Calendar", exact: true }).click();
  await expect(page).toHaveURL("/calendar");
  await expect(viewHeading(page)).toHaveText("Calendar");
  await topBar(page).getByRole("link", { name: "Group settings", exact: true }).click();
  await expect(page).toHaveURL("/planner/settings");
  await expect(viewHeading(page)).toHaveText("Group settings");
  await topBar(page).getByRole("link", { name: "Planner", exact: true }).click();
  await expect(page).toHaveURL("/calendar");
  for (const app of appViews) {
    await page.goto(app.path);
    await expect(page).toHaveTitle(
      app.title === app.name
        ? `${app.name} · diogo mota`
        : `${app.title}: ${"page" in app ? app.page : app.name} · diogo mota`,
    );
    await expect(viewHeading(page)).toHaveText(app.views[0]);
    // On desktop one header: ‹ Home and the app's name, the tabs, then Account.
    await expect(topBar(page)).toContainText(app.title);
    expect(await linkNames(topBar(page))).toEqual(["Home", "Account"]);
    const nav = tabBar(page, app.name);
    await expect(topBar(page).getByRole("navigation", { name: app.name, exact: true })).toBeVisible();
    await expect(nav.getByRole("button")).toHaveText([...app.views]);
    await expect(tab(page, app.name, app.views[0])).toHaveAttribute("aria-current", "page");
    // At the top as the page scrolls, its tabs keeping their widths.
    const box = (await nav.boundingBox())!;
    expect(box.y).toBe(0);
    expect(box.height).toBeLessThan(80);
    await page.mouse.wheel(0, 2000);
    expect((await nav.boundingBox())!.y).toBe(0);
    const widths = () =>
      nav.locator("li").evaluateAll((items) => items.map((item) => item.getBoundingClientRect().width));
    const before = await widths();
    // Survives only if the page is never reloaded.
    await page.evaluate(() => Object.assign(window, { sameDocument: true }));

    for (const view of [...app.views.slice(1), app.views[0]]) {
      await tab(page, app.name, view).click();
      await expect(viewHeading(page)).toHaveText(headingOf(view, user));
      await expect(tab(page, app.name, view)).toHaveAttribute("aria-current", "page");
      await expect(nav.locator("[aria-current]")).toHaveCount(1);
      await expect(page).toHaveURL(viewUrl(app, view));
      expect(await widths()).toEqual(before);
    }
    expect(await page.evaluate(() => "sameDocument" in window)).toBe(true);

    // ‹ Home goes to /, which has no header or tab bar: the profile, with Account settings, and the apps.
    await homeLink(page).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("banner")).toHaveCount(0);
    await expect(page.getByRole("navigation")).toHaveCount(0);
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Account settings", exact: true })).toHaveAttribute("href", "/account");
    await expect(main.getByRole("button", { name: "Log out" })).toHaveCount(0);
  }
});

test("back and forward move between views, and out of the app to home", async ({ page }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await openFromHome(page, "Movies & TV Shows");
  await expect(page).toHaveURL("/shows");
  await expect(viewHeading(page)).toHaveText("Library");

  await tab(page, "Movies & TV Shows", "Discover").click();
  await expect(viewHeading(page)).toHaveText("Discover");
  await followAccountMenu(page, "Account");
  await expect(page).toHaveURL("/account");

  // Back from Account, a page of its own, to the view it was opened on.
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(viewHeading(page)).toHaveText("Discover");
  await expect(tab(page, "Movies & TV Shows", "Discover")).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL("/shows/discover");
  await page.goBack();
  await expect(viewHeading(page)).toHaveText("Library");
  await page.goForward();
  await expect(viewHeading(page)).toHaveText("Discover");

  // Out of the app, to home (past Movies, where Trackers opened), and back into it on the view it was left on.
  await page.goBack();
  await expect(viewHeading(page)).toHaveText("Library");
  await page.goBack();
  await expect(page).toHaveURL("/movies");
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { level: 1, name: user.name })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL("/movies");
  await page.goForward();
  await expect(page).toHaveURL("/shows");
  await expect(viewHeading(page)).toHaveText("Library");
  await page.goForward();
  await expect(viewHeading(page)).toHaveText("Discover");

  // Same after leaving with Switch app, in the account menu.
  await followAccountMenu(page, "Switch app");
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(page).toHaveURL("/shows/discover");
  await expect(viewHeading(page)).toHaveText("Discover");
});

test("a reload keeps the view (it's in the URL), and back still works after it", async ({ page }) => {
  const user = await openApp(page, "/books");
  await tab(page, "Books", "Discover").click();
  await tab(page, "Books", "Profile").click();
  await expect(viewHeading(page)).toHaveText(user.name);

  await page.reload();
  await expect(viewHeading(page)).toHaveText(user.name);
  await expect(tab(page, "Books", "Profile")).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(viewHeading(page)).toHaveText("Discover");
  await expect(page).toHaveURL("/books/discover");
  // A view's URL opens it, and one that isn't a view is a 404.
  await page.goto("/books/profile");
  await expect(viewHeading(page)).toHaveText(user.name);
  expect((await page.goto("/books/watchlist"))!.status()).toBe(404);
});

test("back pressed while the page is still loading still goes to the previous view", async ({ page }) => {
  await openApp(page, "/shows");
  await tab(page, "Movies & TV Shows", "Discover").click();
  await tab(page, "Movies & TV Shows", "Library").click();
  await expect(viewHeading(page)).toHaveText("Library");

  // Holds the scripts, so back is pressed before the app can listen for it.
  let releaseScripts = () => {};
  const scriptsHeld = new Promise<void>((resolve) => (releaseScripts = resolve));
  const scripts = "**/_next/static/**/*.js";
  await page.route(scripts, async (route) => {
    await scriptsHeld;
    await route.continue();
  });
  await page.reload({ waitUntil: "commit" });
  // As rendered by the server, for its URL.
  await expect(viewHeading(page)).toHaveText("Library");
  await page.goBack({ waitUntil: "commit" });
  releaseScripts();

  await expect(viewHeading(page)).toHaveText("Discover");
  await expect(tab(page, "Movies & TV Shows", "Discover")).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(viewHeading(page)).toHaveText("Library");
});

test("Planner opens ready to use, on any of its pages; leaving the last group asks first, then opens a new one", async ({
  page,
}) => {
  await signUp(page, newUser(), "/signup?next=%2Fcalendar");
  await expect(viewHeading(page)).toHaveText("Calendar");
  await expect(topBar(page)).toContainText("Planner");
  // /planner opens Calendar, as /shared (what Planner was called) does.
  for (const path of ["/planner", "/shared"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/calendar");
  }
  await page.goto("/tasks");
  await expect(viewHeading(page)).toHaveText("Tasks");
  const group = async () => (await (await page.request.get("/api/planner/spaces")).json()).data.id as string;
  const first = await group();

  await page.goto("/planner/settings");
  await expect(viewHeading(page)).toHaveText("Group settings");
  await page.getByRole("button", { name: "Leave the group", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Leave and delete this group?" })).toBeFocused();
  await page.getByRole("button", { name: "Leave and delete" }).click();
  await expect(page).toHaveURL("/calendar");
  await expect(viewHeading(page)).toHaveText("Calendar");
  expect(await group()).not.toBe(first);

  // Back to the settings shows them as they are now (useGroup checks the group once shown).
  await page.goBack();
  await expect(page).toHaveURL("/planner/settings");
  await expect(viewHeading(page)).toHaveText("Group settings");
});

test("theme changes show on pages reached with the back button, and keep the view history", async ({ page }) => {
  await openApp(page, "/shows");
  const shell = page.locator("[data-theme]");
  await tab(page, "Movies & TV Shows", "Discover").click();
  await chooseTheme(page, "Dark");
  await expect(shell).toHaveAttribute("data-theme", "graphite");

  // Back in the app: in the new theme, on the view Account was opened from.
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(page).toHaveURL("/shows/discover");
  await expect(viewHeading(page)).toHaveText("Discover");
  await expect(shell).toHaveAttribute("data-theme", "graphite");

  // The same for a change in Account reached with forward.
  await page.goForward();
  await page.goForward();
  await expect(page).toHaveURL("/account");
  await saveTheme(page, "Light");
  await expect(shell).toHaveAttribute("data-theme", "minimal-neutrals");
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(page).toHaveURL("/shows/discover");
  await expect(viewHeading(page)).toHaveText("Discover");
  await expect(shell).toHaveAttribute("data-theme", "minimal-neutrals");
});

test("the tab that is open goes to the top of its view; a delete is sent as the page is put away", async ({ page }) => {
  await openApp(page, "/fitness/workouts");
  // The runs are on its Running side, kept over a reload.
  await page.getByRole("button", { name: "Running", exact: true }).click();
  for (let day = 1; day <= 12; day++) {
    const run = { date: `2026-01-${String(day).padStart(2, "0")}`, distanceM: 5000 + day * 10, durationS: 1500 };
    expect((await page.request.post("/api/fitness/runs", { data: run })).ok()).toBe(true);
  }
  await page.reload();
  const run = page.getByRole("button", { name: /5\.12 km/ });
  await expect(run).toBeVisible();
  const scrolled = () => page.evaluate(() => window.scrollY);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(scrolled).toBeGreaterThan(0);
  await tab(page, "Fitness", "Workouts").click();
  await expect.poll(scrolled).toBe(0);
  await expect(page).toHaveURL("/fitness/workouts");

  // Not after the 10 seconds of its Undo, which a phone may never run; back in the app, that Undo is gone.
  await run.click();
  await page.getByRole("button", { name: "Delete run" }).click();
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  const deleted = page.waitForResponse((response) => response.request().method() === "DELETE", { timeout: 4000 });
  await putAway(page);
  expect((await deleted).ok()).toBe(true);
  await putAway(page, "visible");
  await expect(undo).toBeHidden();
  await expect(run).toBeHidden();
});

test("Undo without a mouse: Ctrl+Z but in a field, and the next Tab, where it waits", async ({ page, isMobile }) => {
  test.skip(isMobile, "for a keyboard");
  await openApp(page, "/fitness/workouts");
  // The runs are on its Running side, kept over a reload.
  await page.getByRole("button", { name: "Running", exact: true }).click();
  const saved = await page.request.post("/api/fitness/runs", {
    data: { date: "2026-01-05", distanceM: 5120, durationS: 1500 },
  });
  expect(saved.ok()).toBe(true);
  await page.reload();
  const run = page.getByRole("button", { name: /5\.12 km/ });
  const remove = async () => {
    await run.click();
    await page.getByRole("button", { name: "Delete run" }).click();
    await expect(run).toBeHidden();
  };
  const toast = page.getByRole("status").filter({ hasText: "Deleted the run" });
  await remove();
  await page.keyboard.press("Control+z");
  await expect(run).toBeVisible();
  await expect(toast).toHaveCount(0);

  await remove();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Tab");
  await expect(toast.getByRole("button", { name: "Undo" })).toBeFocused();
  // Longer than it has: it waits while it has the focus.
  await page.waitForTimeout(11_000);
  await page.keyboard.press("Enter");
  await expect(run).toBeVisible();
  expect((await (await page.request.get("/api/fitness")).json()).data.runs).toHaveLength(1);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  test("at 320px, ‹ Home, the app's name and Account are in a top bar, and the tabs along the bottom (each its icon and name)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    const user = { ...newUser(), username: `e2e_${Date.now()}abc` };
    await signUp(page, user, "/signup?next=%2Fshows");
    await expect(page).toHaveURL("/shows");
    expect((await page.request.post("/api/planner/spaces", { data: {} })).ok()).toBe(true);

    // The top bar: at the top of the screen, ‹ Home on the left, the app's name in the middle, Account on the
    // right (with the group's settings before it in Planner's apps), each at least 44px to tap.
    async function expectTopBar(name: string) {
      const bar = (await topBar(page).boundingBox())!;
      expect(bar.y).toBe(0);
      const home = (await topBar(page).getByRole("link").first().boundingBox())!;
      const account = (await topBar(page).getByRole("link", { name: "Account", exact: true }).boundingBox())!;
      const title = (await topBar(page).getByText(name, { exact: true }).boundingBox())!;
      const settings = topBar(page).getByRole("link", { name: "Group settings", exact: true });
      const gear = (await settings.count()) ? (await settings.boundingBox())! : null;
      expect(home.x).toBeLessThan(title.x);
      expect(title.x + title.width).toBeLessThan(account.x);
      if (!gear) expect(Math.abs(title.x + title.width / 2 - 160)).toBeLessThanOrEqual(2);
      else {
        const bell = (await topBar(page)
          .getByRole("link", { name: /^Notifications/ })
          .boundingBox())!;
        expect(bell.x).toBeGreaterThanOrEqual(title.x + title.width);
        expect(Math.abs(gear.x + gear.width - account.x)).toBeLessThanOrEqual(1);
      }
      for (const box of [home, account, ...(gear ? [gear] : [])]) {
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
      }
    }

    // Planner's apps: Planner in the top bar, the group's settings before Account, and its apps along the bottom,
    // each a link to its page.
    for (const app of plannerApps) {
      await page.goto(app.path);
      await expect(viewHeading(page)).toHaveText(app.name);
      await expectTopBar("Planner");
      const bar = (await tabBar(page, "Planner").boundingBox())!;
      expect(Math.abs(bar.y + bar.height - 740)).toBeLessThanOrEqual(1);
      for (const each of plannerApps) {
        const link = tabBar(page, "Planner").getByRole("link", { name: each.name, exact: true });
        await expect(link).toBeInViewport({ ratio: 1 });
        await expect(link.locator("svg")).toHaveCount(1);
        const box = (await link.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      await expectNoHorizontalScroll(page);
    }
    await tabBar(page, "Planner").getByRole("link", { name: "Calendar", exact: true }).click();
    await expect(page).toHaveURL("/calendar");
    await expect(viewHeading(page)).toHaveText("Calendar");

    for (const app of appViews) {
      await page.goto(app.path);
      await expect(viewHeading(page)).toHaveText(app.views[0]);
      await expectTopBar(app.title);
      // The tabs at the bottom of the screen, side by side, each at least 44px to tap, with an icon.
      const bar = (await tabBar(page, app.name).boundingBox())!;
      expect(Math.abs(bar.y + bar.height - 740)).toBeLessThanOrEqual(1);
      for (const view of app.views) {
        await expect(tab(page, app.name, view)).toBeInViewport({ ratio: 1 });
        await expect(tab(page, app.name, view).locator("svg")).toHaveCount(1);
        const box = (await tab(page, app.name, view).boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      // The view's end isn't under them.
      await expect(async () => {
        // Again if what loads meanwhile (posters) makes the page longer.
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const main = (await page.getByRole("main").boundingBox())!;
        expect(main.y + main.height).toBeLessThanOrEqual(bar.y + bar.height + 1);
      }).toPass({ timeout: 10_000 });
      const next = app.views[1] ?? app.views[0];
      await tab(page, app.name, next).click();
      await expect(viewHeading(page)).toHaveText(next);
      await expectNoHorizontalScroll(page);
      // Only the app's own views along the bottom: ‹ Home and Account are at the top.
      await expect(tabBar(page, app.name).getByRole("link")).toHaveCount(0);
      await expect(homeLink(page)).toBeInViewport();
    }
  });

  for (const width of [320, 360])
    test(`at ${width}px, no tab's or status's name is cut off`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await signUp(page, newUser(), "/signup?next=%2Fshows%2Fdiscover");
      /** Those of these with words past their own edges, or ending in "…". */
      const cutOff = (labels: Locator) =>
        labels.evaluateAll((elements) =>
          elements
            .filter((element) => {
              const words = document.createRange();
              words.selectNodeContents(element);
              const [text, box] = [words.getBoundingClientRect(), element.getBoundingClientRect()];
              const clipped = [element, ...element.querySelectorAll("span")].some(
                (each) => getComputedStyle(each).textOverflow === "ellipsis" && each.scrollWidth > each.clientWidth,
              );
              return clipped || text.left < box.left - 0.5 || text.right > box.right + 0.5;
            })
            .map((element) => element.textContent),
        );
      const parts = page.getByRole("navigation", { name: "Trackers" }).getByRole("link");
      await expect(parts).toHaveCount(3);
      expect(await cutOff(parts)).toEqual([]);
      expect(await cutOff(tabBar(page, "Movies & TV Shows").getByRole("button"))).toEqual([]);
      await page
        .getByRole("button", { name: /^Add .* to your library$/ })
        .first()
        .click();
      const statuses = page.getByRole("group", { name: /^Add .* as$/ }).locator("button[aria-pressed]");
      await expect(statuses).toHaveText(["Planned", "Watching", "Completed"]);
      expect(await cutOff(statuses)).toEqual([]);
    });
});

test.describe("panels", () => {
  // A test page (app/test/app-shell) whose views open panels, as the real
  // apps' views will.
  const panel = (page: Page, name: string) => page.getByRole("dialog", { name });

  test("back closes open panels one at a time, and forward reopens them", async ({ page }) => {
    await page.goto("/test/app-shell");
    await expect(viewHeading(page)).toHaveText("One");

    await page.getByRole("button", { name: "Open panel" }).click();
    await panel(page, "First panel").getByRole("button", { name: "Open second panel" }).click();
    await expect(panel(page, "First panel")).toBeVisible();
    await expect(panel(page, "Second panel")).toBeVisible();

    await page.goBack();
    await expect(panel(page, "Second panel")).toBeHidden();
    await expect(panel(page, "First panel")).toBeVisible();
    await page.goBack();
    await expect(panel(page, "First panel")).toBeHidden();
    await expect(viewHeading(page)).toHaveText("One");
    await expect(page).toHaveURL("/test/app-shell");

    await page.goForward();
    await expect(panel(page, "First panel")).toBeVisible();
  });

  test("a panel's close button goes back, once however often it's clicked", async ({ page }) => {
    await page.goto("/test/app-shell");
    await tab(page, "Test", "Two").click();
    await page.getByRole("button", { name: "Open panel" }).click();
    await panel(page, "First panel").getByRole("button", { name: "Open second panel" }).click();

    await panel(page, "Second panel").getByRole("button", { name: "Close" }).dblclick();
    await expect(panel(page, "Second panel")).toBeHidden();
    await expect(panel(page, "First panel")).toBeVisible();
    await panel(page, "First panel").getByRole("button", { name: "Close" }).click();
    await expect(panel(page, "First panel")).toBeHidden();
    await expect(viewHeading(page)).toHaveText("Two");

    // The panels' entries are behind the current one, so back goes to the view before.
    await page.goBack();
    await expect(viewHeading(page)).toHaveText("One");
  });

  test("changing view with a panel open replaces the panel's history entry", async ({ page }) => {
    await page.goto("/test/app-shell");
    await page.getByRole("button", { name: "Open panel" }).click();
    await panel(page, "First panel").getByRole("button", { name: "Go to Three" }).click();
    await expect(viewHeading(page)).toHaveText("Three");
    await expect(panel(page, "First panel")).toBeHidden();

    await page.goBack();
    await expect(viewHeading(page)).toHaveText("One");
    await expect(panel(page, "First panel")).toBeHidden();
  });

  test("history entries keep their view after a router refresh", async ({ page }) => {
    await page.goto("/test/app-shell");
    await tab(page, "Test", "Two").click();
    await expect(viewHeading(page)).toHaveText("Two");
    // Next.js replaces the current entry's history state when it refreshes.
    const refreshed = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname.startsWith("/test/app-shell") && response.request().headers()["rsc"] === "1",
    );
    await page.getByRole("button", { name: "Refresh" }).click();
    await refreshed;
    await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeVisible();
    // And their address, which a reload or a shared link goes by.
    await expect(page).toHaveURL("/test/app-shell/two");

    await page.goBack();
    await expect(viewHeading(page)).toHaveText("One");
    await expect(page).toHaveURL("/test/app-shell");
    await page.goForward();
    await expect(viewHeading(page)).toHaveText("Two");
  });

  test("panels are in the URL: one opens with its link, and closing it stays in the app", async ({ page }) => {
    await page.goto("/test/app-shell/two?p=first");
    await expect(viewHeading(page)).toHaveText("Two");
    await expect(panel(page, "First panel")).toBeVisible();
    // The server drew the panel: a click counts once the app has taken the page over (useAppView marks its entry).
    await expect.poll(() => page.evaluate(() => !!history.state?.appView)).toBe(true);
    await panel(page, "First panel").getByRole("button", { name: "Open second panel" }).click();
    await expect(page).toHaveURL("/test/app-shell/two?p=first&p=second");
    await page.reload();
    await expect(panel(page, "Second panel")).toBeVisible();
    // Opened by the link, not here: closing it doesn't go back out of the app.
    await panel(page, "Second panel").getByRole("button", { name: "Close" }).click();
    await panel(page, "First panel").getByRole("button", { name: "Close" }).click();
    await expect(panel(page, "First panel")).toBeHidden();
    await expect(page).toHaveURL("/test/app-shell/two");
    await expect(viewHeading(page)).toHaveText("Two");
  });
});
