# 0004 — Migrations expand, then contract a release later

**Decided:** v1.2.0, from migration `015`.

**Why:** `deploy.sh` runs a release's migrations while the previous release still serves, and a rollback runs an older image on the current schema. `012` and `014` dropped columns the previous image read, which broke both.

**What it is:** a migration only adds what its release needs. Dropping or renaming a column or table, changing a type or adding NOT NULL waits for a later release, with `-- contract: <what>, unread since vX.Y.Z`. `scripts/check-migrations.mjs` (in CI) refuses one that doesn't.

**Costs:** unused columns stay for a release (`events.notes`, `users.password_hash`, `password_changed_at`, `password_resets` and `user_shows.rating` stayed from v1.2.0 to `030_contract.sql`), and someone has to write the contract migration (README.md, To-do).

**Revised, 2026-12-23:** the version in `-- contract:` is required, and decides which rollbacks are refused ([0032](0032-exact-versions-and-judged-rollbacks.md)). A statement that only looks breaking can say `-- safe: <why>`. What waits to be taken away is in [README.md, Migrations](../../README.md#migrations).
