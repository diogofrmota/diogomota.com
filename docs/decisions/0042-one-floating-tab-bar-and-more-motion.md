# 0042 — One floating tab bar in every app, and the motion phone apps have

**Decided:** 2026-12-26. Updates [0008](0008-tabs-at-the-bottom-on-phones.md) (the tabs at the bottom of a phone), [0013](0013-motion-system.md) (motion) and [0041](0041-fitness-has-its-own-look.md) (the pill was only Fitness's).

**Why:** Fitness had a floating pill and Trackers and Planner a flat bar, so going from one app to another looked like going to another site. A segmented control's thumb slid to the option pressed, but the tab bar on a phone only changed color. The user asked for one bar, for that animation on every bar, and for the others phone apps use, on the website too.

**What it is:**

- **The pill is every app's** (`AppShell.module.css`, `.tabBar`), in the app's own colors. On a wide screen the tabs are still in the top bar.
- **One marker slides from tab to tab** (`HeaderTabs.tsx`, `Marker`, a `SegmentThumb`): a thumb behind the tab on a phone, the underline on a wide screen. The icon pressed gives a small beat.
- **A tab that is a page answers the tap at once** (`useTabLinks.ts`: Planner's tabs, Trackers' Movies, TV Shows and Books). The thumb moves on the tap; the page follows, from the tab's side (`arrival.ts`). A spinner takes the icon's place only after 250 ms. `aria-current` stays with the page that is open; `data-on` is the tab that looks it.

What phone apps do, and what the site does about it:

| In phone apps                                                                                                                                                  | Here                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| The selection slides between tabs                                                                                                                              | New on the phone's tab bar and the website's iPhone / Android; it was on the segmented controls |
| An app opens out of its icon                                                                                                                                   | New: on home, by a clip, so what is fixed in the page stays in its place (`openOut`)            |
| Pages come in from the side they are on                                                                                                                        | New between pages; it was so between an app's own views                                         |
| A number rolls when it changes, a badge pops                                                                                                                   | New: `RollingNumber` (Fitness's goals), `CountBadge` (the tabs, the bell, home)                 |
| A line under the top bar once the page scrolls                                                                                                                 | New, tied to the scroll, on the apps' bar and the website's header                              |
| Content rises into place as it is scrolled to                                                                                                                  | New, on the website only: in an app it would be in the way                                      |
| The first lines come in one after another                                                                                                                      | New on the front page and `/about`; the apps' lists had it                                      |
| Chips fade from one to the other                                                                                                                               | New: they scroll and are far apart, so nothing slides                                           |
| Popups grow from what opened them; shapes while loading; swipes that follow the finger; ticks that draw; rings that fill; things added that fly to their place | Already there ([0013](0013-motion-system.md))                                                   |

**Left out:** parallax and bounces on everyday parts (tiring, and they say nothing); a tab bar that shrinks as you scroll (its names are what tell the tabs apart); pull to refresh (the apps keep themselves up to date).

**Rules kept:** the numbers are the tokens' (one more: `--duration-page`, 360 ms, for a whole page), and everything stops with reduced motion.

**Costs:** the bottom 72 px of a phone's screen in every app, 12 more than the flat bar. What is tied to the scroll needs a browser with scroll-driven animations (Chrome 115, Safari 26, Firefox 159); in others the line is always there and the website's parts are simply in place. A tab that is a page shows as open for the moment before it is; if it doesn't open, the thumb goes back.
