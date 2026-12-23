# 0027 — Shared's apps are each other's tabs; one profile for all of Trackers

**Decided:** 2026-12-14, v2.0.20. Replaces Shared's page of blocks in [0025](0025-three-apps-on-home.md) (home's three apps stay as they were). Shared is called Planner since [0029](0029-shared-is-planner.md), which also moves its gear to the right of the top bar and its settings to `/planner/settings`.

## What

**Shared opens on Calendar.** Home's Shared icon goes to `/calendar`. Calendar, Tasks and Recipes, each still its own page with its own address and data, are Shared's tabs (`components/shared/SharedNav.tsx`, AppShell's `siblings`): along the bottom of a phone, in the middle of the top bar on a wider screen, as Fitness' Today, Workouts and Progress are, each a link to its page. The top bar says **Shared**, with **‹ Home** on the left and the group's settings beside it, a gear (`/couples`). The settings have **‹ Shared**, back to the app they were opened from (Calendar when the page was loaded there), and the lock note that was on Shared's page ("Private group, data stored is encrypted."). Before there is a group, each app offers one, with no tabs or gear yet.

`/shared`, the blocks page, redirects to `/calendar` (307: a page of its own could come back); an invite, once joined, opens `/calendar`.

**Trackers' Profile is all of Trackers.** The same profile in Movies, TV Shows and Books (`/movies/profile`, `/shows/profile`, `/books/profile`), and on a friend's (`/shows/profile/:id`, `/books/profile/:id`): six numbers, then rows of covers that scroll sideways, by where the person is with them rather than by type: Watching & reading, Favourites, Up next, Finished (and on a friend's, You both want to watch first). Trackers' Movies | TV Shows | Books tabs, names only now, aren't over it.

## Why

Shared's page was a tap between home and every one of its apps, and once in one, going to another meant going back to it: the apps are used together, so switching between them should be one tap, where an app's tabs are. The settings are needed rarely, so a gear in the bar is enough.

A profile split by type showed half of a person in each tab, and grids of every poster on every shelf made a long wall of covers. One row per shelf keeps it a screen or two, whatever the library's size.

## What it costs

- Calendar, Tasks and Recipes are still three pages: a tab loads the other page (no slide between them, unlike an app's own views), and Recipes keeps its own data apart from Calendar's and Tasks'.
- What was waiting in each app (`2 tasks due`) is only on home's Shared icon now, added up.
- On a 320px phone, ‹ Home and the gear only just fit beside Shared's name.
- The profile no longer has a Show all grid: a long row is scrolled sideways.

**Update, 2026-12-22:** what is waiting isn't only on home's icon any more. A count that opened Calendar and wasn't said anywhere in Planner sent people through their lists to find it. The Tasks tab has it too, and each list's chip how many of its own are due (`dueTasks`, `lib/task-types.ts`, the rule home's SQL has). Calendar loads the tasks for it, one more request. Recipes, whose data is apart, shows the number its page was rendered with, so a task ticked off a moment before may still be counted there until the next page.

**Revised, 2026-12-23:** the settings of the group are joined by a bell ([0030](0030-groups-and-notifications.md)), `SharedNav` is `PlannerNav`, and what the tabs at the bottom mean is settled in [0033](0033-names-and-places-are-frozen.md).
