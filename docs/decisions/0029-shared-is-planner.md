# 0029 — Shared is called Planner, its addresses too; the gear on the right

**Decided:** 2026-12-22, v2.0.25. Renames the app of [0025](0025-three-apps-on-home.md) and [0027](0027-shared-apps-are-tabs.md), which stays as it was otherwise, with its logo.

## What

**The name.** Home, the front page, the top bar, the tabs' landmark, the welcome, the settings' ‹ Planner, Account, Privacy and invites say Planner.

**The addresses.** Every address with one of the app's old names has the new one, and the old one redirects (`next.config.ts`):

| Was                            | Is                   |                                    |
| ------------------------------ | -------------------- | ---------------------------------- |
| `/shared`                      | `/planner`           | each opens `/calendar` (307)       |
| `/couples`, `/shared/settings` | `/planner/settings`  | 308                                |
| `/api/shared/*`                | `/api/planner/*`     | 308: keeps the method and the body |
| `/#shared`                     | `/#planner`          |                                    |
| `/logos/shared.svg`            | `/logos/planner.svg` |                                    |

`/calendar`, `/tasks` and `/recipes` stay: they are named after the tabs, whose names didn't change, as Trackers' `/movies`, `/shows` and `/books` are. So do `/join/<code>` and the calendar subscriptions.

**The gear** (the group's settings) is on the right of the top bar, just before the user's picture, on a phone and on a computer. ‹ Home is alone on the left.

## What keeps the old name

- **What browsers keep**: the offline data (QueryProvider app `shared`, its query and mutation keys) and the views picked last (`shared-calendar-view`, `shared-tasks-list`...). Renamed, a change waiting offline would never be sent.
- **The code**: `components/shared`, and names such as `sharedNav` and `CouplesApp`.
- "Shared calendar" and "Shared task lists", where they say what a calendar or a list is rather than name the app, such as a subscription's name in a phone's calendar.

## What it costs

- The service worker's cache is `diogomota-offline-v6`, so pages with the old name aren't shown offline: each page is kept for offline again from its next visit.
- A page open from before the deploy calls `/api/shared`, one redirect more per request, until it is loaded again.

**Revised, 2026-12-23:** the code says planner and group too (`components/planner`, `lib/groups.ts`). What browsers keep, the database and the API's addresses still say shared and space.
