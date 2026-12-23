# 0032 — Exact versions, a tried image, and rollbacks the database can run

**Decided:** 2026-12-23. Updates [0004](0004-expand-and-contract-migrations.md), [0015](0015-only-main.md) and [0022](0022-small-deploy-gate.md).

**Why:** an ordinary push could move the live database to another Postgres. The image that went live was never started before. And a rollback to a version older than a contract migration broke the site.

**What it is:**

- Postgres, nginx and Node are pinned to a version and a build, the same in production, on a PC and in the tests. A deploy brings a new nginx and Node; Postgres is moved by hand (`infra/update-postgres.sh`), after a dump.
- The image is started on an empty database and asked for its pages before it is pushed.
- The oldest version a database can run is the newest "unread since vX.Y.Z" among the contract migrations it has applied. `deploy.sh` reads it from there and refuses an older one. There is no list to keep, and it is right after a restore too.
- The `@smoke` tests run on a phone's screen as well. Every browser test, and a test restore of the newest backup, run on Sundays.

**Costs:** nothing says when a new Postgres, nginx or Node is out, so someone has to look every month or two ([operations](../operations.md#update-postgres-nginx-and-node)). A `-- contract:` comment without a version is refused.
