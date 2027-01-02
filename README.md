# diogomota.com

A personal site with three small apps: **Planner** (a calendar, tasks and recipes shared with a partner, family or flatmates), **Trackers** (movies, TV shows and books, with friends) and **Fitness** (meals, workouts, runs and the day's habits, private). They work on phones and computers, and without a connection. Next.js and PostgreSQL, on one server with Docker Compose.

- [CHANGELOG.md](CHANGELOG.md): what each version changed
- [docs/decisions/](docs/decisions/README.md): why things are as they are
- [docs/operations.md](docs/operations.md): running the server (backups, restores, rollbacks, secrets, certificates)
- [LICENSE](LICENSE): all rights reserved; the code is public to be read

The code is in `app/`, the database's migrations in `db/migrations/`, the server's scripts in `infra/` and `nginx/`. How a feature works is said in the comments of its files, and by the browser tests in `app/e2e/`.

## Local setup

You need Node.js 24 and Docker Desktop.

1. `cp .env.example .env` and fill it in. Docker Compose reads it.
2. `cp .env app/.env.local`. Next.js and `npm run migrate` read that one.
3. `docker compose up -d` starts Postgres on `localhost:5432`. Wait until `docker compose ps` says it is healthy.
4. `cd app`, `npm ci`, `npm run migrate`.
5. `npm run dev`, then open http://localhost:3000.

`docker compose down -v` deletes the local database, to start again with an empty one.

If pages reload for ever under `npm run dev` after files were deleted, stop it and delete `app/.next`.

## Environment variables

Locally in `.env` and `app/.env.local` ([.env.example](.env.example)); on the server in `/opt/diogomota/.env` ([.env.production.example](.env.production.example)).

| Variable                                            | What it is                                                                                   |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | The database Docker Compose creates                                                          |
| `DATABASE_URL`                                      | How the app reaches it. On the server it is made from the three above: don't set it there    |
| `AUTH_SECRET`                                       | Signs the sessions: `openssl rand -base64 32`                                                |
| `AUTH_URL`                                          | The site's address: `http://localhost:3000`, or `https://diogomota.com`                      |
| `RESEND_API_KEY`, `MAIL_FROM`                       | Sending emails. Without the key, `npm run dev` prints them, with their links, instead        |
| `CONTACT_EMAIL`                                     | Where the form on `/about` sends its messages. Without it there is no form                   |
| `TMDB_READ_TOKEN`                                   | Movies and TV shows, from TMDB (the long v4 token)                                           |
| `FOOTBALL_DATA_API_KEY`                             | Benfica's games in the calendar, from football-data.org                                      |
| `COMPOSE_FILE`, `IMAGE_TAG`                         | Only on the server: the file Compose uses, and the version that runs, which each deploy sets |

The keys for notifications need no variable: the server makes them the first time and keeps them in the database.

## Tests and checks

Run in `app/`. The integration and browser tests need Docker (they make a database of their own and throw it away), and the browser ones need Chromium, once: `npx playwright install chromium`.

| Command                                               | What it does                                                                                                                |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run test:affected`                               | **After a change, run this**: only the checks and tests the change can break, fastest first. `-- --dry-run` only says which |
| `npm run test:unit`                                   | The unit tests (`test/`)                                                                                                    |
| `node scripts/run-e2e.mjs --integration`              | The API and the database (`integration/`); a file's name after it runs that one                                             |
| `npm run test:smoke`                                  | The browser tests a deploy waits for, on a computer's and a phone's screen                                                  |
| `npm run test:e2e`                                    | Every browser test, on `next dev`. Stop your own dev server first                                                           |
| `npm run test:e2e -- tasks.spec.ts --project=desktop` | One file of them                                                                                                            |
| `npm run test:e2e -- --production`                    | On a production build, as in CI: faster for many tests, and the only way to test the service worker                         |
| `npm run format`, `format:check`                      | Prettier: formats the app, or checks it                                                                                     |
| `npm run lint`, `npm run typecheck`                   | ESLint; the types                                                                                                           |
| `npm run check:migrations`                            | The rule under [Migrations](#migrations)                                                                                    |
| `npm run load-times`                                  | Measures how long the apps take to load, as a phone far from the server sees it. About ten minutes                          |
| `npm run screenshots`                                 | Takes the front page's pictures of the apps again                                                                           |

On Windows, run the unit tests from PowerShell: from Git Bash they can fail with "no tests".

## Migrations

A change to the database is a new file, `db/migrations/NNN_name.sql`. Never edit one that has been deployed. Each runs once, in its own transaction.

**Only add.** A deploy migrates while the previous version is still serving, and a rollback runs an older version on the new schema. So a migration never takes away or refuses what the previous version reads or writes: no dropping, renaming or changing the type of a column, no `NOT NULL` without a default, no new `CHECK` or `UNIQUE` on what exists. `npm run check:migrations` (in CI) stops one that does. Two comments let a statement through:

- `-- contract: tasks.assignee_id, unread since v2.0.11`: takes something away that no version from that one on uses. It goes in a later release than the one that stopped using it. The version is required, and from then on `deploy.sh` refuses a rollback to an older one.
- `-- safe: only allows more than before`: right above one statement that only looks breaking, saying why it isn't.

Waiting to be taken away, once the version that stopped using them is live and no older one is needed:

- `shopping_items` and `recipes.is_favourite` (then take "favourites" out of the privacy page)
- `fitness_supplements.dose`
- the triggers `users_sync_space_member` (`039_groups_and_notifications.sql`) and `tasks_completed_at` (`042_task_repeats_done_dates_deleted_lists.sql`), with their functions

## Production

### Deploys

**A push to `main` deploys it**, in under ten minutes ([deploy.yml](.github/workflows/deploy.yml)); there is no other branch. Follow it in GitHub → Actions → Deploy:

1. **Tests** ([ci.yml](.github/workflows/ci.yml)): the checks, the unit and integration tests, and the `@smoke` browser tests.
2. **The image**, at the same time: built, scanned for known vulnerabilities, and started on an empty database to see that it migrates and serves its pages.
3. **Release**, once both pass: the image goes to Docker Hub, and the commit gets its version as a git tag and a GitHub Release.
4. **Deploy** ([infra/deploy.sh](infra/deploy.sh), on the server): checks that the database can run this version, dumps the database, updates nginx, migrates, and starts the app. If it isn't healthy within 90 seconds, the previous version is started again and the run fails. Migrations stay.

Expect a few seconds of errors on the site as the app is replaced. Postgres is never updated by a deploy ([how to](docs/operations.md#update-postgres-nginx-and-node)).

Two more workflows look after it, and GitHub emails when one fails: [the daily check](.github/workflows/daily-check.yml) of the server, and [every browser test](.github/workflows/weekly-tests.yml) on Sundays.

### Versions

Each deploy is one more than the last: `v2.0.29`, then `v2.0.30`. For a new minor or major version, run `npm version 2.1.0 --no-git-tag-version` in `app/` and push that with the change; `package.json` always ends in `.0`. Before pushing, give the changelog's newest section its version ([CHANGELOG.md](CHANGELOG.md) says how).

### Rollback

GitHub → Actions → Deploy → Run workflow, on `main`, with `image_tag` set to the older version's tag (`git rev-parse 'v2.0.28^{commit}' | cut -c1-7`). It holds until the next push. [More, and without GitHub](docs/operations.md#roll-back-to-a-previous-image).
