import AxeBuilder from "@axe-core/playwright";
import { test, type Page } from "@playwright/test";
import { themes } from "../lib/themes";
import { expect } from "./fixtures";

// The checks views.spec.ts runs on every view of the site and the apps, at the
// sizes of the project running: the mobile project's 390x844 phone and a 375x812
// one (the layout), or the desktop project's 1280x800 (the layout, then axe).

const phoneSizes = [
  { width: 390, height: 844 },
  { width: 375, height: 812 },
];
const desktopSize = { width: 1280, height: 800 };

/** The home indicator of an iPhone without a home button: what sheets and toasts stay clear of. */
const homeIndicator = 34;

/** Gives the phone a home indicator (CDP emulates the safe area insets, which env() then reads). */
export async function emulateHomeIndicator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", {
    insets: { top: 0, right: 0, bottom: homeIndicator, left: 0 },
  });
}

/**
 * What is wrong with the layout showing now, as sentences. Everywhere: nothing
 * scrolls sideways, the page or an open dialog (but a row of posters, which is
 * meant to). On a phone also: tap targets are
 * at least 44px both ways, text fields have 16px text (smaller makes iOS zoom in
 * on focus), and sheets and toasts keep clear of the home indicator. Runs in
 * the page, so it can't use anything from outside.
 */
function layoutProblems({ phone, bottomInset }: { phone: boolean; bottomInset: number }): string[] {
  const problems: string[] = [];
  const name = (el: Element) => {
    const label = el.getAttribute("aria-label") ?? el.textContent?.trim().replace(/\s+/g, " ").slice(0, 40);
    const className = typeof el.className === "string" && el.className ? `.${el.className.split(" ")[0]}` : "";
    return `<${el.tagName.toLowerCase()}${className}> "${label}"`;
  };
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth)
    problems.push(`the page is ${root.scrollWidth}px wide in a ${root.clientWidth}px window`);
  // Dialogs are modal: what is under the top one can't be used.
  const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  if (dialog) {
    if (dialog.scrollWidth > dialog.clientWidth + 1)
      problems.push(`${name(dialog)} is cut off: ${dialog.scrollWidth}px wide in ${dialog.clientWidth}px`);
    // A popup as tall as its content (Dialog.module.css): Safari on iPhones
    // sizes it from its content's flex basis, so a basis of 0 there draws an
    // empty box. Chromium lays it out right either way, so the basis is checked.
    const content = dialog.firstElementChild;
    const flex = getComputedStyle(dialog).display.includes("flex");
    if (flex && content && getComputedStyle(content).flexBasis !== "auto")
      problems.push(`${name(dialog)}'s content has a flex basis of ${getComputedStyle(content).flexBasis}, not auto`);
    for (const el of dialog.querySelectorAll("*")) {
      // A row of posters (More like this) scrolls sideways on purpose; the panel around it mustn't.
      if (el.hasAttribute("data-scrolls-sideways")) continue;
      if (["auto", "scroll"].includes(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1) {
        problems.push(`${name(el)} scrolls sideways: ${el.scrollWidth}px wide in ${el.clientWidth}px`);
      }
    }
  }
  if (!phone) return problems;

  // Not shown (display: none, a hidden view), or only there for screen readers,
  // or for no one (a spam trap: aria-hidden, out of view, never focused).
  const shown = (el: Element) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && !el.closest("[aria-hidden='true']");
  };
  const scope = dialog ?? document;
  const targets = [
    ...scope.querySelectorAll<HTMLElement>(
      "a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex='-1'])",
    ),
  ].filter((el) => shown(el) && getComputedStyle(el).visibility !== "hidden" && (dialog || !el.closest("dialog")));
  for (const el of targets) {
    // A day of the month (Calendar, data-compact-targets): its number, events and
    // "+1 more" are small, so a day shows two events on a phone; the whole day
    // is also there to tap, and the week and day views show the events full size.
    if (el.closest("[data-compact-targets]")) continue;
    // A link or button within a sentence is as tall as the line (WCAG 2.5.8's inline exception).
    const inSentence = [...el.parentElement!.childNodes].some(
      (node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim(),
    );
    if (el.matches("a, button") && inSentence) continue;
    let box = el.getBoundingClientRect();
    // Checkboxes and radios are tapped through their label.
    const label = el.matches("input[type=checkbox], input[type=radio]") ? el.closest("label") : null;
    if (label) {
      box = label.getBoundingClientRect();
      // One drawn smaller than it is to tap, by a ::before around it (a task's).
      const around = getComputedStyle(label, "::before");
      if (around.content !== "none" && around.position === "absolute")
        box = new DOMRect(box.x, box.y, parseFloat(around.width), parseFloat(around.height));
    }
    // A link stretched over its card by an ::after.
    const after = getComputedStyle(el, "::after");
    if (after.content !== "none" && after.position === "absolute" && el.offsetParent)
      box = el.offsetParent.getBoundingClientRect();
    if (box.width < 43.5 || box.height < 43.5)
      problems.push(`${name(el)} is ${Math.round(box.width)}x${Math.round(box.height)}px, under 44x44`);
  }
  for (const el of scope.querySelectorAll<HTMLElement>(
    "input:not([type=checkbox], [type=radio], [type=hidden]), select, textarea",
  )) {
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 16 && shown(el)) problems.push(`${name(el)} has ${size}px text, under 16px`);
  }

  // The safe area: whatever is fixed to the bottom (a toast)
  // and the last control of a sheet or full-screen panel, scrolled to its end.
  const limit = innerHeight - bottomInset;
  const fixed = [...document.querySelectorAll<HTMLElement>("body *")].filter(
    (el) => getComputedStyle(el).position === "fixed" && shown(el) && !el.closest("dialog"),
  );
  for (const el of fixed) {
    const inside = [...el.querySelectorAll("a[href], button")];
    for (const target of inside.length ? inside : [el]) {
      if (target.getBoundingClientRect().bottom > limit + 0.5)
        problems.push(`${name(target)} is under the home indicator`);
    }
  }
  if (dialog && dialog.getBoundingClientRect().bottom >= innerHeight - 1) {
    for (const el of [dialog, ...dialog.querySelectorAll("*")]) {
      if (["auto", "scroll"].includes(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
    }
    const last = Math.max(...targets.map((el) => el.getBoundingClientRect().bottom));
    if (last > limit + 0.5) problems.push(`the end of ${name(dialog)} is under the home indicator`);
  }
  return problems;
}

/** axe's serious and critical findings, and headings that skip a level, other than in Next.js's dev tools. */
async function seriousAxeViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).exclude("nextjs-portal").analyze();
  return violations
    .filter((v) => v.impact === "serious" || v.impact === "critical" || v.id === "heading-order")
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.map((node) => node.target.join(" ")).join("\n    ")}`);
}

/**
 * Shows an app in a theme without saving it: every color comes from the shell's
 * data-theme. Returns once the colors have arrived: a card or button that fades
 * its color (Fitness's cards, a button's label) is halfway between the two
 * themes for a moment, its text already the new theme's over the old one's
 * background, which axe would count, on a slow machine, as too little contrast.
 */
export async function showTheme(page: Page, theme: string) {
  await page.locator("[data-theme]").evaluate(async (shell, value) => {
    shell.setAttribute("data-theme", value);
    void document.body.offsetHeight; // the new colors' transitions start now
    const fades = document.getAnimations().filter((animation) => animation instanceof CSSTransition);
    await Promise.all(fades.map((fade) => fade.finished.catch(() => {})));
  }, theme);
}

/** "#faf8f5" as getComputedStyle has it: "rgb(250, 248, 245)". */
export function rgb(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Checks what is showing now: its layout at each of the project's sizes, then,
 * on the desktop project only, axe: in every theme (lib/themes.ts) inside the
 * apps, once on the site's pages (they have one look). axe finds the same on a
 * phone, whose colors are the same too, so the phone checks only the layout.
 */
export async function checkView(page: Page, view: string) {
  // A page the browser went on to by itself (after signing up, say) may still be loading its styles.
  await page.waitForLoadState();
  await test.step(`check ${view}`, async () => {
    const phone = !!test.info().project.use.isMobile;
    const sizes = phone ? phoneSizes : [desktopSize];
    for (const size of sizes) {
      await page.setViewportSize(size);
      const problems = await page.evaluate(layoutProblems, { phone, bottomInset: homeIndicator });
      expect(problems, `${view} at ${size.width}x${size.height}`).toEqual([]);
    }
    await page.setViewportSize(sizes[0]);
    if (phone) return;

    const shell = page.locator("[data-theme]");
    if (!(await shell.count())) {
      expect(await seriousAxeViolations(page), view).toEqual([]);
      return;
    }
    const saved = (await shell.getAttribute("data-theme"))!;
    for (const { id } of themes) {
      await showTheme(page, id);
      expect(await seriousAxeViolations(page), `${view}, ${id} theme`).toEqual([]);
    }
    await showTheme(page, saved);
  });
}
