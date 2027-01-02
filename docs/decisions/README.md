# Decisions

One short record per decision that shapes the site: what was chosen, why, and what it costs. A new decision gets the next number; one that changes gets a new record that says which it replaces, or, for a smaller change, a dated note at its end (the old text stays). The details of how things work are in the code's comments and the Playwright tests; the history in [CHANGELOG.md](../../CHANGELOG.md) and the git log.

| #                                                           | Decision                                                                                 | Since      |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------- |
| [0001](0001-better-auth.md)                                 | Accounts on Better Auth, on the site's own tables                                        | v1.2.0     |
| [0002](0002-tanstack-query-offline.md)                      | TanStack Query for the browser's data, kept for offline use                              | v1.2.0     |
| [0003](0003-views-in-the-url.md)                            | The apps' views and panels in the URL                                                    | v1.2.0     |
| [0004](0004-expand-and-contract-migrations.md)              | Migrations expand, then contract a release later                                         | v1.2.0     |
| [0005](0005-two-themes.md)                                  | Two themes, Light and Dark (0035 adds Automatic)                                         | v1.2.0     |
| [0006](0006-shared-for-couples.md)                          | Shared is for couples; one space per user (replaced by 0030)                             | v1.0.0     |
| [0007](0007-lisbon-time.md)                                 | The calendar in Lisbon time, on the 24-hour clock                                        | v1.0.0     |
| [0008](0008-tabs-at-the-bottom-on-phones.md)                | On a phone, the tabs along the bottom                                                    | v1.2.0     |
| [0009](0009-undo-instead-of-confirm.md)                     | Undo instead of "are you sure?"                                                          | v1.2.0     |
| [0010](0010-open-sign-up-confirmed-email.md)                | Open sign-up, with the email confirmed after                                             | v1.2.0     |
| [0011](0011-no-ratings.md)                                  | No ratings in Shows: TMDB's only (replaced by 0036)                                      | v1.1.0     |
| [0012](0012-calendar-subscription.md)                       | The whole calendar as a subscription, not a download                                     | v1.2.0     |
| [0013](0013-motion-system.md)                               | One motion system, with rules                                                            | v1.2.3     |
| [0014](0014-home-is-the-apps.md)                            | Home is the apps; the intro is /about                                                    | v1.2.4     |
| [0015](0015-only-main.md)                                   | Only main, no Dependabot: updates by hand                                                | v1.2.5     |
| [0016](0016-the-front-page-is-a-website.md)                 | The front page is a website; /about joins it                                             | v1.2.7     |
| [0017](0017-recipes.md)                                     | Recipes, the third app: each user's own                                                  | v1.2.8     |
| [0018](0018-fitness.md)                                     | Fitness, the fourth app: each user's own                                                 | v1.2.10    |
| [0019](0019-books.md)                                       | Books, the fifth app: private shelves and page progress                                  | v1.2.11    |
| [0020](0020-books-looks-like-shows.md)                      | Books looks like Shows, with Shows' styles                                               | v1.2.17    |
| [0021](0021-offline-durability-and-test-isolation.md)       | Durable offline operations and disposable test resources                                 | v2.0.0     |
| [0022](0022-small-deploy-gate.md)                           | A small deploy gate; the rest of the tests run for what a change touches                 | v2.0.1     |
| [0023](0023-folders-and-a-group-for-couples.md)             | Home is folders (replaced by 0025); For Couples is a group of two (replaced by 0030)     | v2.0.2     |
| [0024](0024-a-top-bar-with-home.md)                         | A top bar with ‹ Home; tabs only for an app's own views                                  | v2.0.3     |
| [0025](0025-three-apps-on-home.md)                          | Home is three apps: Shared (its page of blocks replaced by 0027), Trackers and Fitness   | v2.0.16    |
| [0026](0026-followed-calendars-checked-daily.md)            | Imported calendars are followed, checked daily by the app's own server                   | v2.0.19    |
| [0027](0027-shared-apps-are-tabs.md)                        | Shared's apps are each other's tabs; one profile for all of Trackers                     | v2.0.20    |
| [0028](0028-week-view-layers-board-and-quick-add.md)        | A week view and calendar layers, a pocket calendar, a task board, and quick add in words | v2.0.22    |
| [0029](0029-shared-is-planner.md)                           | Shared is called Planner, its addresses too; the gear on the right                       | v2.0.25    |
| [0030](0030-groups-and-notifications.md)                    | Groups of up to ten, several each, and notifications                                     | 2026-12-23 |
| [0031](0031-one-way-to-change-data.md)                      | One way to change data, in every app                                                     | 2026-12-23 |
| [0032](0032-exact-versions-and-judged-rollbacks.md)         | Exact versions, a tried image, and rollbacks the database can run                        | 2026-12-23 |
| [0033](0033-names-and-places-are-frozen.md)                 | Names and places stay as they are until 23 June 2027                                     | 2026-12-23 |
| [0034](0034-small-commits.md)                               | Small commits                                                                            | 2026-12-23 |
| [0035](0035-the-theme-follows-the-device.md)                | The theme follows the device                                                             | 2026-12-23 |
| [0036](0036-thumbs-recommendations-and-blocking.md)         | A friend's thumb, private recommendations, and blocking                                  | 2026-12-23 |
| [0037](0037-fitness-goals-races-and-steps.md)               | Fitness is built around goals: races, lifts, the week; steps are back                    | 2026-12-23 |
| [0038](0038-trackers-lead-with-the-next-thing.md)           | Trackers leads with the next thing to do                                                 | 2026-12-24 |
| [0039](0039-fitness-leads-with-the-next-set.md)             | Fitness leads with the next set to do                                                    | 2026-12-24 |
| [0040](0040-planner-leads-with-what-is-next.md)             | Planner leads with what is next                                                          | 2026-12-26 |
| [0041](0041-fitness-has-its-own-look.md)                    | Fitness has a look of its own, after Apple's Fitness                                     | 2026-12-26 |
| [0042](0042-one-floating-tab-bar-and-more-motion.md)        | One floating tab bar in every app, and the motion phone apps have                        | 2026-12-26 |
| [0043](0043-pages-loaded-ahead.md)                          | Pages loaded ahead of the tap, and built files kept by nginx                             | 2026-12-27 |
| [0044](0044-checklists-countdowns-episode-alerts.md)        | Checklists in tasks, countdowns on home, new episode alerts, and shows that have ended   | 2026-12-27 |
| [0045](0045-the-first-minutes.md)                           | The first minutes: no tours, and one screen at most                                      | 2026-12-27 |
| [0046](0046-trackers-are-made-to-be-kept-up.md)             | Trackers is made to be kept up                                                           | 2026-12-27 |
| [0047](0047-fitness-is-kept-up.md)                          | Fitness is made to be kept up                                                            | 2026-12-28 |
| [0048](0048-celebrations-and-planners-day.md)               | Celebrations everywhere, and Planner's day                                               | 2026-12-28 |
| [0049](0049-fewer-streaks-and-fitness-by-what-is-logged.md) | Fewer streaks, and Fitness by what is logged                                             | 2027-01-02 |
| [0050](0050-plain-forms-and-libraries.md)                   | Plain forms, and libraries by the last change                                            | 2027-01-02 |
