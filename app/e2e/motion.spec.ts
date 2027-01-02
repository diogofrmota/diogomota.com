import type { Locator, Page } from "@playwright/test";
import { expect, newUser, signUp, test } from "./fixtures";

// The motion system (lib/motion.ts, components/common/motion.tsx, Dialog.tsx),
// with motion on: every other spec runs with reduced motion (playwright.config.ts),
// so nothing is caught half way. What is checked here is what can be measured
// without racing the clock: where a popup grows from, that its exit is played
// by a copy that then goes, that
// a segmented control's thumb is one object that moves (and stretches), that
// the tab bar's marker does the same in every app, that an app opens out of its
// icon, and that reduced motion turns all of it off.

async function groupCalendar(page: Page) {
  await signUp(page, newUser(), "/signup?next=/calendar");
  await expect(page.getByRole("region", { name: "month calendar" })).toBeVisible();
}

/** Starts recording the leaving copies (Dialog.tsx, leavingCopy) put on the page from now on. */
async function watchLeavingCopies(page: Page) {
  await page.evaluate(() => {
    const seen: { added: number; removed: number } = { added: 0, removed: 0 };
    Object.assign(window, { leavingCopies: seen });
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes)
          if (node instanceof HTMLElement && node.matches("[popover][inert][aria-hidden]")) seen.added++;
        for (const node of record.removedNodes)
          if (node instanceof HTMLElement && node.matches("[popover][inert][aria-hidden]")) seen.removed++;
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
}
const leavingCopies = (page: Page) =>
  page.evaluate(() => (window as unknown as { leavingCopies: { added: number; removed: number } }).leavingCopies);

/**
 * Every animation played from script from now on, by its id, on whatever page is
 * showing. With `slideMs`, a shared element's slide takes that long, so that what
 * comes during it always does, however slow or fast the machine.
 */
async function recordAnimations(page: Page, slideMs?: number) {
  await page.addInitScript((slideMs) => {
    const played: { id: string; tab: string | null }[] = [];
    Object.assign(window, { played });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const id = typeof options === "object" ? (options.id ?? "") : "";
      played.push({ id, tab: this.closest("[data-tab]")?.getAttribute("data-tab") ?? null });
      if (slideMs && id === "layout") options = { ...(options as KeyframeAnimationOptions), duration: slideMs };
      return animate.call(this, keyframes, options);
    };
  }, slideMs);
}
type Played = { id: string; tab: string | null };
const played = (page: Page) => page.evaluate(() => (window as unknown as { played: Played[] }).played);

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a popup grows from 0.95 out of what opened it, and leaves back into it as a copy that then goes", async ({
    page,
  }) => {
    await groupCalendar(page);
    // Not quick add's own Add event, once that is open.
    const add = page.getByRole("button", { name: "Add event", exact: true }).and(page.locator("[aria-keyshortcuts]"));
    const widthBefore = await page.evaluate(() => document.documentElement.clientWidth);
    await add.click();
    const dialog = page.getByRole("dialog", { name: "New event" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS("animation-name", /popup-in/);
    // Its origin is the middle of the button that opened it (measured once it has grown in).
    const origin = await dialog.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
      const [x, y] = getComputedStyle(element).transformOrigin.split(" ").map(parseFloat);
      const box = element.getBoundingClientRect();
      return { x: box.left + x, y: box.top + y };
    });
    const button = (await add.boundingBox())!;
    expect(Math.abs(origin.x - (button.x + button.width / 2))).toBeLessThan(2);
    expect(Math.abs(origin.y - (button.y + button.height / 2))).toBeLessThan(2);
    // The page behind keeps its width while it can't scroll (no layout shift).
    expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(widthBefore);

    await watchLeavingCopies(page);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    // A copy played the exit, hidden from screen readers and taking no taps, then went.
    await expect.poll(() => leavingCopies(page)).toEqual({ added: 1, removed: 1 });
    await expect(add).toBeFocused();
  });

  test("a segmented control's thumb is one object that slides (and stretches) to the option chosen", async ({
    page,
  }) => {
    await groupCalendar(page);
    const group = page.getByRole("group", { name: "Calendar view" });
    const thumb = group.locator("[aria-hidden=true]:not(:has(*))").filter({ hasNotText: /./ });
    await expect(group.getByRole("button", { name: "Month", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(thumb).toHaveCount(1);
    // Off until the calendar has loaded: a click before that does nothing.
    await expect(group.getByRole("button", { name: "Agenda", exact: true })).toBeEnabled();
    // Pressed and checked in one go, in the page, so the move is seen while it runs.
    const move = await group.evaluate(async (element) => {
      // The last: Agenda, past Week.
      element.querySelector<HTMLButtonElement>("button[aria-pressed=false]:last-child")!.click();
      await new Promise(requestAnimationFrame);
      const thumbs = element.querySelectorAll("button > span[aria-hidden=true]:empty");
      const animation = [...thumbs].flatMap((span) => span.getAnimations()).find((a) => a.id === "layout");
      const keyframes = (animation?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
      // Half way, it is in its track.
      if (animation) animation.currentTime = 130;
      const [track, at] = [element.getBoundingClientRect(), thumbs[0].getBoundingClientRect()];
      return {
        inTrack: at.left >= track.left - 8 && at.right <= track.right + 8 && at.top >= track.top - 1,
        thumbs: thumbs.length,
        inside: thumbs[0]?.parentElement?.textContent,
        moving: !!animation,
        // Three poses: where it was, stretched at the middle, where it is.
        stretched: keyframes.length === 3 && keyframes[1].offset === 0.5,
      };
    });
    expect(move).toEqual({
      inTrack: true,
      thumbs: 1,
      inside: expect.stringContaining("Agenda"),
      moving: true,
      stretched: true,
    });
    await expect(group.getByRole("button", { name: "Agenda", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test("every app's tabs are in the same floating pill, whose thumb slides to the tab pressed", async ({ page }) => {
      // Long enough that a tab's page is there before the thumb is.
      await recordAnimations(page, 10_000);
      await signUp(page, newUser(), "/signup?next=/fitness");
      await expect(page).toHaveURL("/fitness");
      const pills: unknown[] = [];
      for (const [path, name, next] of [
        ["/fitness", "Fitness", "workout"],
        ["/shows", "Movies & TV Shows", "discover"],
        ["/books", "Books", "discover"],
        ["/calendar", "Planner", "tasks"],
        ["/recipes", "Planner", "calendar"],
      ]) {
        await page.goto(path);
        const bar = page.getByRole("navigation", { name, exact: true });
        await expect(bar.locator("[data-on]")).toHaveCount(1);
        const pill = bar.getByRole("list");
        const { x, y, width, height } = (await pill.boundingBox())!;
        pills.push([x, y, width, height, await pill.evaluate((list) => getComputedStyle(list).borderRadius)]);
        await bar.locator(`[data-tab="${next}"]`).click();
        // The view sliding in doesn't widen the page, which would move the pill.
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
        // Where the tab is a page, the thumb doesn't wait for it: aria-current does.
        await expect.poll(() => played(page)).toContainEqual({ id: "layout", tab: next });
        await expect(bar.locator("[data-on]")).toHaveAttribute("data-tab", next);
        await expect(bar.locator("[data-on]")).toHaveAttribute("aria-current", "page");
        // Once: on the page that came, it goes on with the same slide.
        expect((await played(page)).filter(({ id }) => id === "layout")).toHaveLength(1);
        const sliding = await bar
          .locator("[data-on]")
          .evaluate((tab) => tab.getAnimations({ subtree: true }).filter(({ id }) => id === "layout").length);
        expect(sliding).toBe(1);
      }
      expect(new Set(pills.map((pill) => JSON.stringify(pill))).size).toBe(1);
    });

    test("a tab that is a page is marked from the tap, while its page is still loading", async ({ page }) => {
      let load = () => {};
      const held = new Promise<void>((resolve) => (load = resolve));
      await page.route(/\/recipes\b.*_rsc=/, async (route) => {
        await held;
        await route.continue();
      });
      await signUp(page, newUser(), "/signup?next=/calendar");
      const bar = page.getByRole("navigation", { name: "Planner", exact: true });
      await expect(bar.locator("[data-on]")).toHaveAttribute("data-tab", "calendar");
      // The page takes taps: before that, a link is only a link.
      const views = page.getByRole("group", { name: "Calendar view" });
      await expect(views.getByRole("button", { name: "Agenda", exact: true })).toBeEnabled();
      await bar.getByRole("link", { name: "Recipes", exact: true }).click();
      await expect(bar.locator("[data-on]")).toHaveAttribute("data-tab", "recipes");
      await expect(bar.locator("[aria-current]")).toHaveAttribute("data-tab", "calendar");
      await expect(page).toHaveURL("/calendar");
      load();
      await expect(page).toHaveURL("/recipes");
      await expect(bar.locator("[aria-current]")).toHaveAttribute("data-tab", "recipes");
    });

    test("an app opens out of its icon on home, and nothing of that is left after", async ({ page }) => {
      await recordAnimations(page);
      await signUp(page, newUser(), "/signup");
      await expect(page.getByRole("link", { name: "Account settings", exact: true })).toBeVisible();
      // The page takes taps: before that, a link is only a link.
      await page.waitForLoadState("networkidle");
      await page.getByRole("link", { name: /^Fitness/ }).click();
      await expect(page).toHaveURL("/fitness");
      await expect.poll(() => played(page)).toContainEqual({ id: "open", tab: null });
      await expect(page.locator("body > img")).toHaveCount(0);
    });
  });
});

test.describe("the calendar, with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("another month slides over the one before; another view leaves nothing of the one before it", async ({
    page,
  }) => {
    await groupCalendar(page);
    const view = (name: string) =>
      page.getByRole("group", { name: "Calendar view" }).getByRole("button", { name, exact: true });
    /** The most copies of a period on its way out that were painted with the new one, from a press on. */
    const leaving = (button: Locator) =>
      button.evaluate(async (element: HTMLElement) => {
        element.click();
        let most = 0;
        for (const until = performance.now() + 500; performance.now() < until;) {
          await new Promise(requestAnimationFrame);
          most = Math.max(most, document.querySelectorAll("[data-slide][data-leaving]").length);
        }
        return most;
      });
    expect(await leaving(page.getByRole("button", { name: "Next month", exact: true }))).toBe(1);
    for (const name of ["Agenda", "Week", "Month", "Agenda"]) {
      expect(await leaving(view(name)), name).toBe(0);
      await expect(view(name)).toHaveAttribute("aria-pressed", "true");
    }
    // Nor when the view is changed half way through a slide.
    await page.getByRole("button", { name: "Next month", exact: true }).click();
    expect(await leaving(view("Month"))).toBe(0);
  });
});

test("with reduced motion, nothing moves: no copy plays a popup's exit, and a thumb jumps", async ({ page }) => {
  await groupCalendar(page);
  await watchLeavingCopies(page);
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New event" });
  await expect(dialog).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await leavingCopies(page)).toEqual({ added: 0, removed: 0 });

  const group = page.getByRole("group", { name: "Calendar view" });
  await expect(group.getByRole("button", { name: "Agenda", exact: true })).toBeEnabled();
  const moving = await group.evaluate(async (element) => {
    element.querySelector<HTMLButtonElement>("button[aria-pressed=false]")!.click();
    await new Promise(requestAnimationFrame);
    return [...element.querySelectorAll("span")].some((span) => span.getAnimations().some((a) => a.id === "layout"));
  });
  expect(moving).toBe(false);
  await expect(group.getByRole("button", { name: "Month", exact: true })).toHaveAttribute("aria-pressed", "false");
});
