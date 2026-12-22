# Decisions

One short record per decision that shapes the site: what was chosen, why, and what it costs. A new decision gets the next number; one that changes gets a new record that says which it replaces (the old one stays, marked as replaced). The details of how things work are in [README.md](../../README.md) and the Playwright tests; the history in [CHANGELOG.md](../../CHANGELOG.md) and the git log.

| # | Decision | Since |
|---|---|---|
| [0001](0001-better-auth.md) | Accounts on Better Auth, on the site's own tables | v1.2.0 |
| [0002](0002-tanstack-query-offline.md) | TanStack Query for the browser's data, kept for offline use | v1.2.0 |
| [0003](0003-views-in-the-url.md) | The apps' views and panels in the URL | v1.2.0 |
| [0004](0004-expand-and-contract-migrations.md) | Migrations expand, then contract a release later | v1.2.0 |
| [0005](0005-two-themes.md) | Two themes, Light and Dark | v1.2.0 |
| [0006](0006-shared-for-couples.md) | Shared is for couples; one space per user | v1.0.0 |
| [0007](0007-lisbon-time.md) | The calendar in Lisbon time, on the 24-hour clock | v1.0.0 |
| [0008](0008-tabs-at-the-bottom-on-phones.md) | On a phone, the tabs along the bottom | v1.2.0 |
| [0009](0009-undo-instead-of-confirm.md) | Undo instead of "are you sure?" | v1.2.0 |
| [0010](0010-open-sign-up-confirmed-email.md) | Open sign-up, with the email confirmed after | v1.2.0 |
| [0011](0011-no-ratings.md) | No ratings in Shows: TMDB's only | v1.1.0 |
| [0012](0012-calendar-subscription.md) | The whole calendar as a subscription, not a download | v1.2.0 |
| [0013](0013-motion-system.md) | One motion system, with rules | unreleased |
| [0014](0014-home-is-the-apps.md) | Home is the apps; the intro is /about | unreleased |
| [0015](0015-only-main.md) | Only main, no Dependabot: updates by hand | unreleased |
| [0016](0016-the-front-page-is-a-website.md) | The front page is a website; /about joins it | unreleased |
| [0017](0017-recipes.md) | Recipes, the third app: each user's own | unreleased |
| [0018](0018-fitness.md) | Fitness, the fourth app: each user's own | unreleased |
| [0019](0019-books.md) | Books, the fifth app: private shelves and page progress | unreleased |
| [0020](0020-books-looks-like-shows.md) | Books looks like Shows, with Shows' styles | unreleased |
| [0021](0021-offline-durability-and-test-isolation.md) | Durable offline operations and disposable test resources | v2.0.0 |
| [0022](0022-small-deploy-gate.md) | A small deploy gate; the rest of the tests run for what a change touches | unreleased |
| [0023](0023-folders-and-a-group-for-couples.md) | Home is folders (replaced by 0025); For Couples is a group of two | unreleased |
| [0024](0024-a-top-bar-with-home.md) | A top bar with ‹ Home; tabs only for an app's own views | unreleased |
| [0025](0025-three-apps-on-home.md) | Home is three apps: Shared (its page of blocks replaced by 0027), Trackers and Fitness | unreleased |
| [0026](0026-followed-calendars-checked-daily.md) | Imported calendars are followed, checked daily by the app's own server | unreleased |
| [0027](0027-shared-apps-are-tabs.md) | Shared's apps are each other's tabs; one profile for all of Trackers | unreleased |
| [0028](0028-week-view-layers-board-and-quick-add.md) | A week view and calendar layers, a pocket calendar, a task board, and quick add in words | unreleased |
| [0029](0029-shared-is-planner.md) | Shared is called Planner, its addresses too; the gear on the right | unreleased |
