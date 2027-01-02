import type { Page } from "@playwright/test";
import { apps, appsOf, homeApps } from "../lib/apps";
import { datePlus, localInstants, localParts } from "../lib/calendar";
import { siteDescription, siteLead, siteTagline } from "../lib/site";
import { comeBack, expect, homeLink, linkNames, newUser, signUp, test } from "./fixtures";
import { checkView } from "./checks";
import { exportedData } from "./export";
import { mockBase, otherPerson, userId } from "./shows";

// Home (docs/decisions/0014, 0016, 0023). Logged out, the website's front
// page: its header, what the site is, Sign up, the apps in three groups (an
// app's screenshot opens its login prompt), How it works, Add to Home Screen,
// and its footer. Logged in, with no top bar: who is here (the picture, the
// name, the username and Account settings), then the apps, Planner, Trackers
// and Fitness (docs/decisions/0025), with what is waiting in each.

/** The front page's group of apps with this title: Planner, Trackers, Fitness. */
const appGroup = (page: Page, title: string) =>
  page
    .getByRole("main")
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
/** An app's screenshot on the front page, which opens its login prompt. */
const appIcon = (page: Page, name: string) =>
  page.getByRole("main").getByRole("region", { name: "The apps" }).getByRole("link", { name, exact: true });
const siteNav = (page: Page) => page.getByRole("banner").getByRole("navigation", { name: "Site" });

test("logged out, home is the website's front page (/apps redirects to it): what the site is, the apps in groups, How it works, Add to Home Screen", async ({
  page,
}) => {
  // /apps is now home: it redirects there for good, with its query.
  const redirect = await page.request.get("/apps?next=%2Fshows", { maxRedirects: 0 });
  expect(redirect.status()).toBe(308);
  expect(redirect.headers().location).toBe("/?next=%2Fshows");
  await page.goto("/apps?account=deleted");
  await expect(page).toHaveURL("/?account=deleted");
  await expect(page.getByRole("status")).toHaveText("Your account and everything it had here were deleted.");

  await page.goto("/");
  await expect(page).toHaveTitle("Diogo Mota: shared planner, trackers and fitness log");
  // Logged out, as the device is set.
  await expect(page.locator("[data-theme]")).toHaveAttribute("data-theme", "automatic");
  const main = page.getByRole("main");
  const hero = main.getByRole("region", { name: siteTagline });
  await expect(hero.getByRole("heading", { level: 1 })).toHaveText(siteTagline);
  await expect(hero).toContainText(siteLead);
  await expect(hero.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
  await expect(hero.getByRole("link", { name: "Log in", exact: true })).toHaveAttribute("href", "/login");
  // Only the buttons: no "Have an account? Log in" under them, and no pictures of the apps.
  await expect(hero.getByText("Have an account?")).toHaveCount(0);
  await expect(main.getByText(/^diogomota\.com\//)).toHaveCount(0);

  // The apps in three groups: each its title, a line, and a screenshot of each of its apps (its name under
  // it, and where its link on the site lands). Planner's across the page, over Trackers' beside Fitness's.
  expect(apps.map((app) => app.name)).toEqual([
    "Calendar",
    "Tasks",
    "Recipes",
    "Movies & TV Shows",
    "Books",
    "Fitness",
  ]);
  const groups = [
    { title: "Planner", id: "planner", apps: ["Calendar", "Tasks", "Recipes"] },
    { title: "Trackers", id: "trackers", apps: ["Movies & TV Shows", "Books"] },
    { title: "Fitness", id: "fitness", apps: ["Fitness"] },
  ];
  await expect(main.getByRole("region", { name: "The apps" }).getByRole("article")).toHaveCount(3);
  const boxes: { x: number; y: number; width: number; height: number }[] = [];
  for (const group of groups) {
    const article = appGroup(page, group.title);
    await expect(article).toHaveAttribute("id", group.id);
    await expect(article.getByRole("link")).toHaveText(group.apps);
    boxes.push((await article.boundingBox())!);
    for (const name of group.apps) {
      const app = apps.find((app) => app.name === name)!;
      const icon = article.getByRole("link", { name, exact: true });
      // Where its link on the site lands; Fitness's is its group's.
      if (app.href.slice(1) !== group.id) await expect(icon.locator("..")).toHaveAttribute("id", app.href.slice(1));
      const screenshot = icon.locator("img");
      await screenshot.scrollIntoViewIfNeeded();
      await expect
        .poll(() => screenshot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth))
        .toBeGreaterThan(300);
      const image = (await screenshot.boundingBox())!;
      expect(image.width).toBeGreaterThan(250);
      const label = (await icon.getByText(name).boundingBox())!;
      expect(label.y).toBeGreaterThanOrEqual(image.y + image.height);
    }
  }
  const [planner, trackers, fitness] = boxes;
  expect(trackers.width).toBeGreaterThan(fitness.width);
  expect(planner.width).toBeGreaterThan(trackers.width);
  await expect(main.getByRole("region", { name: "The apps" }).locator("[class*='checks']")).toHaveCount(0);

  // How it works, in three steps, each its number beside its title.
  const steps = main.getByRole("region", { name: "How it works" });
  await expect(steps.getByRole("listitem")).toHaveCount(3);
  await expect(steps.getByRole("heading", { level: 3 })).toHaveText(["Sign up", "Pick an app", "Share what you want"]);
  await expect(steps).toContainText(
    "Invite your partner, family or flatmates to a group in Planner, or add friends in Trackers to see what they watch and read. Fitness is only yours.",
  );
  const title = steps.getByRole("heading", { level: 3 }).first();
  await expect(title).toHaveCSS("font-size", "24px");
  const number = (await steps.getByRole("listitem").first().getByText("1", { exact: true }).boundingBox())!;
  const words = (await title.boundingBox())!;
  expect(words.x).toBeGreaterThan(number.x + number.width);
  expect(Math.abs(words.y + words.height / 2 - (number.y + number.height / 2))).toBeLessThan(3);

  // No Questions any more: Add to Home Screen, a slide a step.
  await expect(main.getByRole("region", { name: "Questions" })).toHaveCount(0);
  const guide = main.getByRole("region", { name: "Add to Home Screen" });
  const slides = guide.locator("[aria-roledescription='slide']");
  await expect(slides).toHaveCount(6);
  await expect(slides.first()).toHaveAccessibleName("Step 1 of 6");
  await expect(slides.first().getByRole("heading")).toHaveText("Open diogomota.com in Safari");
  const previous = guide.getByRole("button", { name: "Previous step" });
  const next = guide.getByRole("button", { name: "Next step" });
  const dots = guide.locator("[data-current]");
  // The slide showing is the one at the left edge of the steps (the page may scroll to the buttons).
  const track = guide.getByRole("group", { name: "Steps" });
  const showing = (i: number) =>
    expect
      .poll(async () => Math.abs((await slides.nth(i).boundingBox())!.x - (await track.boundingBox())!.x))
      .toBeLessThanOrEqual(1);
  await guide.scrollIntoViewIfNeeded();
  await showing(0);
  await expect(previous).toBeDisabled();
  await expect(dots).toHaveCount(1);
  await next.click();
  await showing(1);
  await expect(slides.nth(0)).not.toBeInViewport();
  await expect(previous).toBeEnabled();
  // The keys, on the steps: End to the last, which has no Next; the arrows one at a time.
  await track.press("End");
  await showing(5);
  await expect(slides.nth(5).getByRole("heading")).toHaveText("Open it from your Home Screen");
  await expect(next).toBeDisabled();
  await track.press("ArrowLeft");
  await showing(4);
  await expect(next).toBeEnabled();
  await previous.click();
  await showing(3);
  // On Android, in Chrome: its own steps, from the first.
  const android = guide.getByRole("button", { name: "Android" });
  await expect(guide.getByRole("button", { name: "iPhone" })).toHaveAttribute("aria-pressed", "true");
  await android.click();
  await expect(android).toHaveAttribute("aria-pressed", "true");
  await expect(slides).toHaveCount(5);
  await expect(slides.first().getByRole("heading")).toHaveText("Open diogomota.com in Chrome");
  await showing(0);

  // And Sign up once more, at the end, with the footer close under it.
  const band = main.getByRole("region", { name: "Ready to try it?" });
  await expect(band.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");

  // The year, Privacy, Report a bug and the build version in the footer, on the page's own gray (not a white band).
  const footer = page.getByRole("contentinfo");
  const bandBox = (await band.boundingBox())!;
  expect((await footer.boundingBox())!.y - (bandBox.y + bandBox.height)).toBeLessThanOrEqual(32);
  await expect(footer).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(footer.getByRole("link")).toHaveText(["Privacy", "Report a bug"]);
  await expect(footer.locator("span")).toHaveCount(2);
  await expect(footer).toContainText(`© ${new Date().getFullYear()} Diogo Mota`);
  await expect(footer.getByText(/^Version (dev|v\d+\.\d+\.\d+)$/)).toBeVisible();

  // The site's description and preview say what it is.
  const meta = (attribute: string, value: string) => page.locator(`head meta[${attribute}="${value}"]`);
  await expect(meta("name", "description")).toHaveAttribute("content", siteDescription);
  await expect(meta("property", "og:url")).toHaveAttribute("content", "https://diogomota.com");
  const image = await page.request.get("/opengraph-image");
  expect(image.ok()).toBe(true);
  expect(image.headers()["content-type"]).toBe("image/png");

  await hero.getByRole("link", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
});

test("the website's header: the mark goes home, Apps opens a menu of them, then About; Log in and Sign up", async ({
  page,
}) => {
  await page.goto("/");
  // The website's header, not the apps' top bar.
  await expect(homeLink(page)).toHaveCount(0);
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "diogomota" })).toHaveAttribute("href", "/");
  await expect(header.getByRole("button", { name: "Menu" })).toBeHidden();
  const nav = siteNav(page);
  const appsButton = nav.getByRole("button", { name: "Apps" });
  await expect(appsButton).toHaveAttribute("aria-expanded", "false");
  expect(await linkNames(nav)).toEqual(["How it works", "About"]);
  await expect(nav.getByRole("link", { name: "How it works" })).toHaveAttribute("href", "/#how-it-works");
  // As everywhere, Log in first and plain, then Sign up, the call to action.
  const login = (await header.getByRole("link", { name: "Log in" }).boundingBox())!;
  const signup = (await header.getByRole("link", { name: "Sign up" }).boundingBox())!;
  expect(Math.abs(login.y + login.height / 2 - (signup.y + signup.height / 2))).toBeLessThan(2);
  expect(signup.x).toBeGreaterThan(login.x + login.width);

  // Apps: each app, its icon, name and what it is, to its section; Escape closes it, back on Apps.
  await appsButton.click();
  await expect(appsButton).toHaveAttribute("aria-expanded", "true");
  for (const app of homeApps) {
    const link = nav.getByRole("link", { name: `${app.name} ${app.description}` });
    await expect(link).toHaveAttribute("href", `/#${app.id}`);
  }
  await page.keyboard.press("Escape");
  await expect(nav.getByRole("link", { name: /^Trackers/ })).toBeHidden();
  await expect(appsButton).toBeFocused();
  // A click outside closes it too; following one goes to its section, and closes it.
  await appsButton.click();
  await page.mouse.click(5, 300);
  await expect(nav.getByRole("link", { name: /^Trackers/ })).toBeHidden();
  await appsButton.click();
  await nav.getByRole("link", { name: /^Trackers/ }).click();
  await expect(page).toHaveURL("/#trackers");
  await expect(nav.getByRole("link", { name: /^Trackers/ })).toBeHidden();
  // Its group, its title clear of the sticky header.
  await expect(appIcon(page, "Movies & TV Shows")).toBeInViewport();
  const groupTitle = (await appGroup(page, "Trackers").getByRole("heading").boundingBox())!;
  expect(groupTitle.y).toBeGreaterThanOrEqual((await page.getByRole("banner").boundingBox())!.height);

  await nav.getByRole("link", { name: "About" }).click();
  await expect(page).toHaveURL("/about");
  await expect(siteNav(page).getByRole("link", { name: "About" })).toHaveAttribute("aria-current", "page");

  // Log in leaves the website for the login page, in the apps' frame, whose ‹ Home comes back.
  await page.getByRole("banner").getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in");
  await homeLink(page).click();
  await expect(page).toHaveURL("/");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test("the header is the mark, Sign up and Menu, which has the site's links and then the apps; the groups one over the other", async ({
    page,
  }) => {
    await page.goto("/");
    const header = page.getByRole("banner");
    await expect(siteNav(page)).toBeHidden();
    await expect(header.getByRole("link", { name: "Log in" })).toBeHidden();
    await expect(header.getByRole("link", { name: "Sign up" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("link", { name: "Log in", exact: true })).toHaveAttribute(
      "href",
      "/login",
    );
    // The groups, one over the other, each with its apps' icons.
    const [planner, trackers, health] = await Promise.all(
      ["Planner", "Trackers", "Fitness"].map(async (title) => (await appGroup(page, title).boundingBox())!),
    );
    expect(trackers.y).toBeGreaterThan(planner.y + planner.height);
    expect(health.y).toBeGreaterThan(trackers.y + trackers.height);
    for (const app of apps) await expect(appIcon(page, app.name)).toBeVisible();

    await header.getByRole("button", { name: "Menu" }).click();
    const menu = header.getByRole("navigation", { name: "Menu" });
    expect(await linkNames(menu)).toEqual([
      "How it works",
      "About",
      "Privacy",
      "Log in",
      ...homeApps.map((app) => `${app.name} ${app.description}`),
    ]);
    // Nothing of it off the screen.
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    await menu.getByRole("link", { name: "Privacy" }).click();
    await expect(page).toHaveURL("/privacy");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy");

    await page.goto("/");
    await expect(page.getByRole("contentinfo").getByRole("link")).toHaveText(["Privacy", "Report a bug"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // The guide's steps swipe sideways, one at a time, within the page.
    const guide = page.getByRole("main").getByRole("region", { name: "Add to Home Screen" });
    const steps = guide.getByRole("group", { name: "Steps" });
    await steps.scrollIntoViewIfNeeded();
    await steps.evaluate((element) => element.scrollTo({ left: element.clientWidth, behavior: "instant" }));
    await expect(guide.locator("[aria-roledescription='slide']").nth(1)).toBeInViewport({ ratio: 0.9 });
    await expect(guide.getByRole("button", { name: "Previous step" })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("main").getByRole("link", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL("/login");
  });
});

test("the login pages have the apps' top bar, with only ‹ Home (to the front page); Log in and Sign up link to each other", async ({
  page,
}) => {
  await page.goto("/login");
  // Logged out: ‹ Home and nothing else, no tabs and no Back to apps.
  expect(await linkNames(page.getByRole("banner"))).toEqual(["Home"]);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Back to apps" })).toHaveCount(0);

  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Sign up" }).click();
  await expect(page).toHaveURL("/signup");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Create your account");
  expect(await linkNames(page.getByRole("banner"))).toEqual(["Home"]);
  await main.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL("/login");
  await homeLink(page).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "diogomota" })).toBeVisible();

  // From an app's login prompt, the title says which app.
  await page.goto("/signup?next=%2Fshows");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign up to use Movies & TV Shows");
  await page.goto("/login?next=%2Fcalendar");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Log in to open Calendar");
});

test("each app's icon on the front page opens its login prompt, which closes with Escape, its close button or the backdrop", async ({
  page,
}) => {
  await page.goto("/");
  for (const app of apps) {
    const open = appIcon(page, app.name);
    await open.click();
    const prompt = page.getByRole("dialog", { name: `Log in to open ${app.name}` });
    await expect(prompt).toBeVisible();
    await expect(page).toHaveURL("/");
    // What the app is for, under the title.
    await expect(prompt.getByRole("paragraph")).toHaveText(app.description);
    const next = new URLSearchParams({ next: app.href });
    await expect(prompt.getByRole("link", { name: "Log in" })).toHaveAttribute("href", `/login?${next}`);
    await expect(prompt.getByRole("link", { name: "Sign Up" })).toHaveAttribute("href", `/signup?${next}`);
    await page.keyboard.press("Escape");
    await expect(prompt).toBeHidden();
    await expect(open).toBeFocused();
  }

  const link = appIcon(page, "Calendar");
  const prompt = page.getByRole("dialog");
  await link.click();
  await prompt.getByRole("button", { name: "Close" }).click();
  await expect(prompt).toBeHidden();
  await link.click();
  await page.mouse.click(5, 5);
  await expect(prompt).toBeHidden();
  await expect(page).toHaveURL("/");

  await link.click();
  await prompt.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL("/login?next=%2Fcalendar");
});

test("logged in, / is who is here and the apps, Planner, Trackers and Fitness, no tab bar, and the email note sends its link from here", async ({
  page,
}) => {
  const user = newUser();
  await signUp(page, user);
  // Signing up with nowhere to go next lands on /.
  await expect(page).toHaveURL("/");
  const main = page.getByRole("main");
  // At the top, in the middle: the picture (the initials, without one), the name, (@username) and Account settings.
  const heading = main.getByRole("heading", { level: 1 });
  await expect(heading).toHaveText(user.name);
  await expect(heading).toHaveCSS("text-align", "center");
  await expect(main.getByText(`(@${user.username})`, { exact: true })).toBeVisible();
  const account = main.getByRole("link", { name: "Account settings", exact: true });
  await expect(account).toHaveAttribute("href", "/account");
  // No header and no tab bar: the profile and the apps are the way to everything.
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);

  // Once they have come in (anything that turns for as long as it waits aside).
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity),
  );
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  const centre = (box: { x: number; width: number }) => box.x + box.width / 2;
  for (const part of [heading, account])
    expect(Math.abs(centre((await part.boundingBox())!) - width / 2)).toBeLessThanOrEqual(2);

  // Under it, the three apps in a row, in the middle: Planner, Trackers and Fitness, each its icon and name,
  // straight into it, with what it is for.
  const links = homeApps.map((app) => main.getByRole("link", { name: app.name, exact: true }));
  const boxes = await Promise.all(links.map(async (link) => (await link.boundingBox())!));
  for (const box of boxes) expect(box.y).toBe(boxes[0].y);
  expect(boxes[0].y).toBeGreaterThan((await account.boundingBox())!.y);
  expect(Math.abs((centre(boxes[0]) + centre(boxes[2])) / 2 - width / 2)).toBeLessThanOrEqual(2);
  // Their names in one line, however long what is under each is.
  const names = await Promise.all(
    links.map(async (link, i) => (await link.getByText(homeApps[i].name, { exact: true }).boundingBox())!.y),
  );
  for (const y of names) expect(y).toBe(names[0]);
  for (const [i, app] of homeApps.entries()) {
    await expect(links[i]).toHaveAttribute("href", app.href);
    await expect(links[i]).toHaveAccessibleDescription(app.description);
    await expect(links[i].locator("img")).toHaveAttribute("src", app.logo);
    // Someone new is told what is in each, under its name.
    await expect(links[i]).toContainText(app.holds);
  }
  // No folders any more, and Books is no app of its own on home: it is Trackers' other tab.
  await expect(main.getByRole("button", { name: /Planner|Trackers|Fitness|For PlannerView|Health/ })).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Books", exact: true })).toHaveCount(0);
  // Old links to a folder go to its app.
  await page.goto("/?p=folder:health");
  await expect(page).toHaveURL("/fitness");
  await page.goto("/");

  // Planner opens on Calendar (docs/decisions/0027), ready to use (0030): its three apps are its tabs, and the group's settings are before Account.
  const [planner] = links;
  await planner.click();
  await expect(page).toHaveURL("/calendar");
  await expect(page.getByRole("banner")).toContainText("Planner");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Calendar");
  const tabs = page.getByRole("navigation", { name: "Planner", exact: true }).getByRole("link");
  await expect(tabs).toHaveText(appsOf(homeApps[0]).map((app) => app.name));
  for (const [i, app] of appsOf(homeApps[0]).entries()) await expect(tabs.nth(i)).toHaveAttribute("href", app.href);
  await page.getByRole("banner").getByRole("link", { name: "Group settings", exact: true }).click();
  await expect(page).toHaveURL("/planner/settings");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Group settings");
  await expect(main).toContainText("Only its members see what’s in it.");
  await expect(
    main.getByRole("region", { name: "Members" }).getByRole("button", { name: "Share invite link" }),
  ).toBeVisible();
  // ‹ Planner goes back to the app the settings were opened from; ‹ Home from there.
  await page.getByRole("banner").getByRole("link", { name: "Planner", exact: true }).click();
  await expect(page).toHaveURL("/calendar");
  await tabs.filter({ hasText: "Tasks" }).click();
  await expect(page).toHaveURL("/tasks");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Tasks");
  await homeLink(page).click();
  await expect(page).toHaveURL("/");

  // Trackers opens on TV Shows, with its TV Shows | Movies | Books tabs over the views, and Trackers in the top bar.
  await links[1].click();
  await expect(page).toHaveURL("/shows");
  await expect(page.getByRole("banner")).toContainText("Trackers");
  const sections = main.getByRole("navigation", { name: "Trackers" });
  // Their names only.
  await expect(sections.getByRole("link")).toHaveText(["TV Shows", "Movies", "Books"]);
  await expect(sections.locator("img, svg")).toHaveCount(0);
  await expect(sections.getByRole("link", { name: "TV Shows" })).toHaveAttribute("aria-current", "page");
  await sections.getByRole("link", { name: "Movies" }).click();
  await expect(page).toHaveURL("/movies");
  await expect(sections.getByRole("link", { name: "Movies" })).toHaveAttribute("aria-current", "page");
  await sections.getByRole("link", { name: "Books" }).click();
  await expect(page).toHaveURL("/books");
  await expect(page.getByRole("banner")).toContainText("Trackers");
  await expect(sections.getByRole("link", { name: "Books" })).toHaveAttribute("aria-current", "page");
  await homeLink(page).click();
  await expect(page).toHaveURL("/");
  // The icon opens the one last open next time: Books.
  await links[1].click();
  await expect(page).toHaveURL("/books");
  await homeLink(page).click();
  await expect(page).toHaveURL("/");

  // Version, Privacy and Report a bug at the bottom of the page, well under the apps.
  const footer = (await main
    .getByText(/^Version (dev|v\d+\.\d+\.\d+) · Privacy · Report a bug · Add to Home Screen$/)
    .boundingBox())!;
  await expect(main.getByRole("link", { name: "Report a bug" })).toHaveAttribute("href", "/report-bug");
  await expect(main.getByRole("link", { name: "Add to Home Screen" })).toHaveAttribute("href", "/home-screen");
  await expect(main.getByRole("link", { name: "About" })).toHaveCount(0);
  const height = await page.evaluate(() => innerHeight);
  // Its links are 44px high to tap, so the line around them is taller than its text.
  expect(footer.y).toBeGreaterThan(height - 120);
  expect(footer.y + footer.height).toBeLessThanOrEqual(height);
  // Nothing waiting yet: no badges.
  await expect(page.getByRole("main").locator("[class*='badge']")).toHaveCount(0);

  // Not confirmed yet: Send it again sends another link here, and says so.
  const note = page.getByRole("main").locator("form").filter({ hasText: "Confirm your email" });
  await expect(note).toContainText(user.email);
  await note.getByRole("button", { name: "Send it again" }).click();
  await expect(note.getByRole("button", { name: "Sent" })).toBeDisabled();
  await expect(note.getByRole("status")).toHaveText(`We sent a new link to ${user.email}.`);
  await expect(page).toHaveURL("/");
  await account.click();
  await expect(page).toHaveURL("/account");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText("Account");
});

test("Planner's apps moved: their old addresses go to the new ones for good, with their open panels", async ({
  page,
}) => {
  // /planner, and /shared (what Planner was called, docs/decisions/0029), open Calendar (docs/decisions/0027),
  // for now: a page of its own could come back.
  for (const from of ["/planner", "/shared"]) {
    const response = await page.request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(307);
    expect(response.headers().location, from).toBe("/calendar");
  }
  for (const [from, to] of [
    ["/shared/tasks", "/tasks"],
    ["/shared/tasks?p=task%3Aabc", "/tasks?p=task%3Aabc"],
    ["/shared/settings", "/planner/settings"],
    ["/shared/anything", "/calendar"],
    ["/couples", "/planner/settings"],
    ["/couples?p=x", "/planner/settings?p=x"],
    // The API, for pages still open from before the rename.
    ["/api/shared/spaces", "/api/planner/spaces"],
    ["/api/shared/events?from=a&to=b", "/api/planner/events?from=a&to=b"],
    ["/benfica/games", "/planner/settings"],
  ]) {
    const response = await page.request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(308);
    expect(response.headers().location, from).toBe(to);
  }
});

test("badges: Tasks' due for you, Shows' friend requests and new recommendations, added up on their apps", async ({
  page,
  browser,
}) => {
  const me = newUser();
  await signUp(page, me);
  await expect(page).toHaveURL("/");
  const meId = await userId(me.username);
  /** An app's icon on home. */
  const icon = (name: string) => page.getByRole("main").getByRole("link", { name: new RegExp(`^${name}\\b`) });

  // Tasks: due today or before, for me or for nobody; not later, not done, not someone else's.
  expect((await page.request.post("/api/planner/spaces", { data: {} })).ok()).toBe(true);
  const list = (await (await page.request.post("/api/planner/tasks/lists", { data: { name: "Home" } })).json()).data;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(new Date());
  const yesterday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(
    new Date(Date.now() - 86_400_000),
  );
  const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Lisbon" }).format(
    new Date(Date.now() + 86_400_000),
  );
  for (const task of [
    { title: "Rent", dueDate: today, assigneeIds: [meId] },
    { title: "Shelf", dueDate: yesterday },
    { title: "Later", dueDate: tomorrow },
    { title: "Done", dueDate: today, isComplete: true },
  ]) {
    const created = await page.request.post(`/api/planner/tasks/lists/${list.id}/tasks`, { data: task });
    expect(created.ok(), task.title).toBe(true);
  }
  await page.reload();
  // On Planner's icon, added up.
  await expect(icon("Planner")).toHaveAccessibleName("Planner, 2 waiting");
  await expect(icon("Planner").getByText("2", { exact: true })).toBeVisible();

  await expect(icon("Trackers")).toHaveAccessibleName("Trackers");

  // Shows: a friend request waiting, then a friend's recommendation, which Discover then shows.
  const friend = await otherPerson(browser);
  expect((await friend.page.request.post("/api/social/friends", { data: { username: me.username } })).ok()).toBe(true);
  await page.reload();
  await expect(icon("Trackers")).toHaveAccessibleName("Trackers, 1 new");

  expect((await page.request.post("/api/social/friends", { data: { username: friend.user.username } })).ok()).toBe(
    true,
  );
  const recommended = await friend.page.request.post("/api/social/recommendations", {
    data: { friendIds: [meId], type: "tv", tmdbId: mockBase + 103 },
  });
  expect(recommended.ok()).toBe(true);
  await page.reload();
  await expect(icon("Trackers")).toHaveAccessibleName("Trackers, 1 new");

  const seen = page.waitForResponse((response) => response.url().endsWith("/api/social/recommendations/seen"));
  await page.goto("/shows/discover");
  await expect(page.getByRole("region", { name: "Recommended by Friends" })).toBeVisible();
  expect((await seen).ok()).toBe(true);
  await page.goto("/");
  await expect(icon("Trackers")).toHaveAccessibleName("Trackers");
  await friend.context.close();
});

test("home left open counts again when it is come back to, but not at once", async ({ page }) => {
  await page.clock.install();
  await signUp(page, newUser());
  await expect(page).toHaveURL("/");
  const planner = page.getByRole("main").getByRole("link", { name: /^Planner\b/ });
  await expect(planner).toHaveAccessibleName("Planner");
  expect((await page.request.post("/api/planner/spaces", { data: {} })).ok()).toBe(true);
  const list = (await (await page.request.post("/api/planner/tasks/lists", { data: { name: "Home" } })).json()).data;
  const task = { title: "Rent", dueDate: "2026-01-01" };
  expect((await page.request.post(`/api/planner/tasks/lists/${list.id}/tasks`, { data: task })).ok()).toBe(true);

  // Home's own loads: it also loads its apps' pages ahead (docs/decisions/0043).
  const loads: string[] = [];
  page.on("request", (request) => {
    const headers = request.headers();
    const { pathname } = new URL(request.url());
    if (pathname === "/" && headers.rsc && !headers["next-router-prefetch"] && !headers["next-router-segment-prefetch"])
      loads.push(pathname);
  });
  await comeBack(page);
  expect(loads).toEqual([]);
  await page.clock.fastForward(31_000);
  await comeBack(page);
  await expect(planner).toHaveAccessibleName("Planner, 1 waiting");
  expect(loads).toEqual(["/"]);
});

test("home has today: what is on, what is due and the next episode, each a link to it", async ({ page }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  const today = page.getByRole("main").getByRole("region", { name: "Today", exact: true });
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  // Nothing used yet: only the apps.
  await expect(today).toHaveCount(0);

  expect((await page.request.post("/api/planner/spaces", { data: {} })).ok()).toBe(true);
  const day = localParts(new Date()).date;
  const [startsAt, endsAt] = [day, datePlus(day, 1)].map((date) => localInstants(date, "00:00")[0]);
  const event = await page.request.post("/api/planner/events", {
    data: { title: "Day trip", startsAt, endsAt, allDay: true, isGroup: true, assigneeIds: [] },
  });
  expect(event.status()).toBe(201);
  const library = await page.request.post("/api/shows/library", {
    data: { type: "tv", tmdbId: mockBase + 101, status: "watching" },
  });
  expect(library.ok()).toBe(true);
  await page.reload();
  // Tasks isn't used: no part for it. Nor with nothing due yet.
  const parts = today.getByRole("heading", { level: 3 });
  await expect(parts).toHaveText(["Events", "Watch next"]);
  await expect(today.getByRole("region", { name: "Watch next" }).getByRole("link")).toContainText("Harbor Lights");
  const list = (await (await page.request.post("/api/planner/tasks/lists", { data: { name: "Home" } })).json()).data;
  const addTask = async (title: string, dueDate: string) => {
    const added = await page.request.post(`/api/planner/tasks/lists/${list.id}/tasks`, { data: { title, dueDate } });
    expect(added.ok(), title).toBe(true);
    await page.reload();
  };
  await addTask("Later", datePlus(day, 1));
  await expect(parts).toHaveText(["Events", "Watch next"]);
  await checkView(page, "home, with today");
  await addTask("Rent", day);
  await expect(parts).toHaveText(["Events", "Tasks due", "Watch next"]);
  await expect(today.getByRole("region", { name: "Tasks due" }).getByRole("link")).toHaveText(["RentDue today · Home"]);
  await today.getByRole("link", { name: /Day trip/ }).click();
  await expect(page).toHaveURL(/\/calendar\?p=event/);
  await expect(page.getByRole("dialog")).toContainText("Day trip");
});

test("home says the days in a row in Fitness, and of today only that it counts, once it does", async ({ page }) => {
  await signUp(page, newUser());
  await expect(page).toHaveURL("/");
  const day = localParts(new Date()).date;
  const row = page.getByRole("main").getByRole("region", { name: "Fitness", exact: true }).getByRole("link");
  const run = async (date: string) => {
    const added = await page.request.post("/api/fitness/runs", { data: { date, distanceM: 5000, durationS: 1500 } });
    expect(added.status(), await added.text()).toBe(201);
    await page.reload();
  };
  await run(datePlus(day, -1));
  await expect(row).toHaveText(["1-day streak"]);
  await run(day);
  await expect(row).toHaveText(["2-day streakToday counts."]);
});

test("an event pinned from its page counts down on home, under the apps, until it is unpinned", async ({ page }) => {
  await signUp(page, newUser(), "/signup?next=/calendar");
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  const day = localParts(new Date()).date;
  const at = (days: number) => localInstants(datePlus(day, days), "00:00")[0];
  const added = async (data: object) => {
    const response = await page.request.post("/api/planner/events", {
      data: { allDay: true, isGroup: true, assigneeIds: [], ...data },
    });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json()).data as { id: string };
  };
  const trip = await added({ title: "Trip to Madeira", startsAt: at(12), endsAt: at(19) });
  const weekly = { every: 1, unit: "week", weekdays: [], monthDay: null, until: null };
  // Tomorrow, and every week.
  const market = await added({ title: "Market", startsAt: at(1), endsAt: at(2), repeat: weekly });

  await page.goto("/");
  const main = page.getByRole("main");
  const countdowns = main.getByRole("region", { name: "Countdowns" });
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(countdowns).toHaveCount(0);

  for (const { id } of [trip, market]) {
    await page.goto(`/calendar?${new URLSearchParams({ p: `event:${id}` })}`);
    const pinned = page.waitForResponse((r) => r.url().endsWith("/pin") && r.request().method() === "PUT" && r.ok());
    await page.getByRole("dialog").getByRole("button", { name: "Pin to home" }).click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Unpin from home" })).toBeVisible();
    await pinned;
  }
  await expect(page.getByRole("dialog")).toContainText("Tomorrow");
  await page.goto("/");
  await expect(countdowns.getByRole("link")).toHaveText([/^TomorrowMarket/, /^In 12 daysTrip to Madeira/]);
  // Under the apps, over Today.
  const top = async (of: import("@playwright/test").Locator) => (await of.boundingBox())!.y;
  expect(await top(countdowns)).toBeGreaterThan(await top(main.getByRole("link", { name: /^Fitness/ })));
  expect(await top(countdowns)).toBeLessThan(await top(main.getByRole("region", { name: "Today", exact: true })));
  await checkView(page, "home, with countdowns");
  const { events } = (await exportedData(page.request)).planner.groups[0];
  expect(events.filter((event: { pinnedToHome: boolean }) => event.pinnedToHome)).toHaveLength(2);

  await countdowns.getByRole("link", { name: /Trip to Madeira/ }).click();
  await expect(page).toHaveURL(/\/calendar\?p=event/);
  await expect(page.getByRole("dialog")).toContainText("In 12 days");
  const unpinned = page.waitForResponse((r) => r.url().endsWith("/pin") && r.request().method() === "DELETE" && r.ok());
  await page.getByRole("dialog").getByRole("button", { name: "Unpin from home" }).click();
  await unpinned;
  await page.goto("/");
  await expect(countdowns.getByRole("link")).toHaveText([/^TomorrowMarket/]);
});
