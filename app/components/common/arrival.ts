import { motion } from "@/lib/motion";
import { overEverything, reducedMotion } from "./motion";

// What the page being opened comes out of, kept from the tap (on the page left)
// until the page is there: the side of a tab, or an app's icon on home. In memory
// only: a page loaded by the browser, or gone back to, has none.

export type Direction = "forward" | "back";

let turn: Direction | null = null;

/** A tab that is another page was pressed, further on or back in its bar: its page comes in from that side. */
export function turnTo(direction: Direction) {
  turn = direction;
}

/** The side the page now showing comes in from: from the right unless a tab said otherwise. */
export const turnedTo = (): Direction => turn ?? "forward";

/** The page is there: the next one is asked again. */
export function turned() {
  turn = null;
}

/** An app takes this long to load at most, to still be the answer to the tap on its icon. */
const openingFor = 10_000;

let opening: { icon: HTMLElement; box: DOMRect; radius: string; at: number } | null = null;

/** An app's icon was pressed (home's AppGrid): its page opens out of it. */
export function openFrom(icon: HTMLElement | null) {
  if (!icon || reducedMotion()) return;
  opening = {
    icon: icon.cloneNode(true) as HTMLElement,
    box: icon.getBoundingClientRect(),
    radius: getComputedStyle(icon).borderRadius,
    at: performance.now(),
  };
}

/**
 * The app opens out of the icon pressed, as on a phone's home screen: its page
 * (`shell`) is uncovered from the icon's place to the whole screen, and the icon
 * grows with it and fades. A clip and not a transform, so what is fixed in the
 * page (the tab bar) stays where it is.
 */
export function openOut(shell: HTMLElement) {
  const from = opening;
  opening = null;
  if (!from || performance.now() - from.at > openingFor || reducedMotion()) return;
  const { icon, box, radius } = from;
  const { offsetWidth: width, offsetHeight: height } = shell;
  if (!box.width || !width) return;
  // The page is at its top when it opens, so the icon's place on the screen is its place on the page.
  const around = Math.max(0, height - innerHeight);
  const options = { duration: motion.page, easing: motion.easeOut };
  shell.animate(
    [
      {
        clipPath: `inset(${box.top}px ${width - box.right}px ${height - box.bottom}px ${box.left}px round ${box.width * 0.225}px)`,
      },
      { clipPath: `inset(0px 0px ${around}px 0px round 0px)` },
    ],
    { ...options, id: "open" },
  );
  icon.removeAttribute("id");
  icon.setAttribute("aria-hidden", "true");
  icon.style.cssText = `position:fixed;inset:auto;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;margin:0;padding:0;border:0;background:none;overflow:visible;border-radius:${radius};pointer-events:none;`;
  overEverything(icon);
  const grown = icon.animate(
    [
      { transform: "none", opacity: 1 },
      { transform: "scale(1.8)", opacity: 0 },
    ],
    { ...options, duration: motion.move, fill: "forwards" },
  );
  void grown.finished.then(
    () => icon.remove(),
    () => icon.remove(),
  );
}
