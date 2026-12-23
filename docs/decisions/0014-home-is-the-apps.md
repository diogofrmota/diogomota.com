# 0014 — Home is the apps

**Decided:** v1.2.4, 2026-11-14, from a UX review. Logged out, changed by [0016](0016-the-front-page-is-a-website.md): the front page is a website, and `/about` is in its look.

**Why:** `diogomota.com/` was a personal intro with one button, Check Apps, and everyone who came for the apps had to pass through it: friends opening a link, the installed app (which started on `/apps`), anyone sent to log in. The apps are what the site is for, so they are the front door, and the intro is one page further.

**What it is:**

- `/` is home: logged in, the apps' icons in a grid like a phone's home screen, each with a badge counting what is waiting in it (`lib/badges.ts`: Shared's tasks due today or before, for the user or for nobody; Shows' friend requests and recommendations not yet seen in Discover) and going back to the view last used in it on this device (a `last-view-<app>` cookie, `lib/app-views.ts`). Logged out, the front page: "Small apps for friends", Log in and Sign up, and a card per app with what it does, which opens its login prompt.
- `/apps` redirects to `/` for good (308, in `next.config.ts`), with its query: `?next=` and `?account=deleted` work as before. The web app manifest starts on `/` but keeps `id: "/apps"`, so phones that installed it keep one app.
- The intro is `/about`, unchanged (black, IBM Plex Mono, its own preview image), with See the apps.
- Every page around the apps has the same tab bar as home: Account (or Log in and Sign up) and Home, which is also the last tab of each app (in place of Apps). The top bar and the account menu are gone, and so is Back to apps. The 404 and error pages are in the apps' look; IBM Plex Mono is only on `/about`.
- Recommendations have `seen_at` (`022_recommendation_seen.sql`), set when Discover shows them (`POST /api/shows/recommendations/seen`).

**Costs:** home renders per user (a query for the badges, the cookies for the last views), so it can't be cached for everyone; the service worker keeps the last copy for offline. The last view is per device, not per account. Links to `/apps` cost a redirect. A release before this one, rolled back to, still writes recommendations without `seen_at`, which then count as new until Discover shows them.

**Update, 2026-11-21:** logged in, home is the user's profile (picture, name, "(@username)", Account settings) over the apps in three folders, For Couples, Trackers and Health, each opening in a popup ([0023](0023-folders-and-a-group-for-couples.md)). The Account icon is gone; the badges are on the folders, added up, and on the apps in them.

**Update, 2026-11-22:** Home (later Apps) is no longer a tab: ‹ Home is on the left of a top bar in the apps and the pages around them ([0024](0024-a-top-bar-with-home.md)).

**Revised, 2026-12-23:** home also has Today, under the apps: the events still to come, the tasks due and the next episodes, from all of the user's groups, as the counts on the icons are. Only what is for them, and a few of each.
