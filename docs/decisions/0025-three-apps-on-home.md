# 0025 — Home is three apps: Shared, Trackers and Fitness

**Decided:** 2026-11-30, v2.0.16. Replaces the folders of [0023](0023-folders-and-a-group-for-couples.md) (the group of two stays as it was). Shared's page of blocks is replaced by [0027](0027-shared-apps-are-tabs.md): Shared opens on Calendar, its apps each other's tabs.

## What

**Home, logged in** (`app/page.tsx`): under the profile, three app icons in a row, with no folders: **Shared**, **Trackers** and **Fitness**. Each goes straight into its app and counts what is waiting in it (`lib/badges.ts`): Shared its tasks due and lines to buy, Trackers Shows' friend requests and new recommendations, Fitness the supplements left to take today. They are `homeApps` in `lib/apps.ts`, which the front page's groups, the website's Apps menu and /about read too; `apps` are still the pages they are made of (Calendar, Tasks, Recipes, Shows, Books, Fitness).

**Shared** (was the For Couples folder) is a page of its own, `/shared` (`app/shared/page.tsx`): its three apps, **Calendar**, **Tasks** and **Recipes**, as blocks, each its icon, name, what it is and what is waiting in it; over them, the lock (only the two of you) and **Group settings** (`/couples`). Without a group it offers one, as its apps do. Its apps and their settings have **‹ Shared** on the left of their top bar, back to the blocks. `/shared` no longer redirects to `/calendar`; `/shared/tasks`, `/shared/settings` and anything else under `/shared/` still do.

**Trackers** (was the Shows and Books apps in the Trackers folder) opens on Shows, with **Shows** and **Books** as tabs over the views (`components/common/SectionTabs.tsx`); each keeps its own tabs (Library, Discover, Profile), its own address (`/shows`, `/books`) and its own data in the browser. Its top bar says Trackers.

**Fitness** (was the Health folder) is the same app, without the folder around it.

Old links to a folder (`/?p=folder:couples`, `:trackers`, `:health`) go to its app. An invite, once joined, opens `/shared`.

## Why

A folder of one app (Health) was a tap for nothing, and Shows and Books are one idea, keeping track of what you watch and read with your friends, split across two icons. Three apps say what the site is at a glance, and Shared's blocks have room for what each app is, which a folder's small icons didn't.

## What it costs

- Books is a tap further: Trackers opens on Shows.
- Shows and Books are still two pages: switching between them loads the other.
- A browser that followed the old permanent redirect from `/shared` to `/calendar` may have kept it, and goes to Calendar from Shared's icon until its cache is cleared.
- The folders' popups, and the popup that grew out of a tile, are gone.

**Revised, 2026-12-23:** Trackers opens on the part last open on the device, Movies the first time. One search covers movies, TV shows and books, with the other kind's results in a row under the tab's own. Home also has Today ([0014](0014-home-is-the-apps.md)).

**Revised, 2027-01-02:** the tabs are TV Shows, Movies and Books, in that order, and Trackers opens on TV Shows the first time on a device ([0049](0049-fewer-streaks-and-fitness-by-what-is-logged.md)).
