# Operations

Runbook for the production stack. How a push to `main` is deployed and gets its version is in [README.md, Production](../README.md#production); this is what to run on the server, and what is set up around it.

Unless a step says otherwise, everything runs on the VPS as `deploy`, in `/opt/diogomota`:

```sh
ssh deploy@SERVER_IP
cd /opt/diogomota
```

`SERVER_IP` stands for the server's address, which isn't written in this public repository: `VPS_HOST` in your local `.env`.

The `.env` there sets `COMPOSE_FILE`, so plain `docker compose ...` uses [docker-compose.prod.yml](../docker-compose.prod.yml). `deploy` has no `sudo`; for root (reboots, apt, fail2ban) log in as `ubuntu` instead. Paths like `backups/`, `logs/` and `.env` below are in `/opt/diogomota` on the VPS, not in the repo.

- [Health and logs](#health-and-logs)
- [Restart](#restart)
- [Roll back to a previous image](#roll-back-to-a-previous-image)
- [Backups](#backups)
- [Restore a backup](#restore-a-backup)
- [Offsite backup (optional)](#offsite-backup-optional)
- [Update Postgres, nginx and Node](#update-postgres-nginx-and-node)
- [Docker's own updates](#dockers-own-updates)
- [Other updates](#other-updates)
- [Rotate secrets](#rotate-secrets)
- [Certificates](#certificates)
- [Email (DMARC)](#email-dmarc)
- [Monthly check](#monthly-check)
- [Remediation rollout and media cleanup](#remediation-rollout-and-media-cleanup)

## Health and logs

From anywhere:

```sh
curl -sS https://diogomota.com/api/health    # {"status":"ok"}; {"status":"error"} (503) means the app is up but can't reach Postgres
curl -sSI https://diogomota.com/ | grep -iE '^(strict-transport|x-content-type|x-frame|referrer-policy|content-security)'
```

The second line shows the security headers from [nginx/nginx.conf](../nginx/nginx.conf); all five should be there. The bottom of the front page shows the live version, e.g. `Version v2.0.29`.

On the VPS:

```sh
docker compose ps                         # every service Up; app and postgres "(healthy)"
docker compose logs --since 1h app        # or nginx, postgres; -f follows, --tail 100 for the last lines
grep IMAGE_TAG .env                       # the deployed image tag (short commit SHA)
tail -n 20 logs/backup.log logs/renew-cert.log
tail -n 12 logs/check-backup.log          # the last weekly test restore
tail -n 50 logs/app.log                   # what the app logged before the last deploy too
bash infra/check.sh                       # all of it at a glance: containers, backups, crontab, certificate, disk
ls -lt backups | head -n 5                # the newest dumps
df -h / && docker system df               # disk
free -h && uptime                         # memory, swap, time since the last reboot
```

Docker keeps up to 3 × 10 MB of logs per container, so older lines are gone, and a deploy replaces the app's container and its log with it. [infra/save-app-log.sh](../infra/save-app-log.sh) adds the app's lines to `logs/app.log` first, and every night: 14 days of them, at most 1 MB. They are errors, which can quote what a request was about (an email address, say), so only `deploy` can read the file, a deploy never prints it (the runs are public), and it keeps nothing longer than the backups do. nginx's access log is in `docker compose logs nginx`.

[The daily check](../.github/workflows/daily-check.yml) runs `infra/check.sh` every morning, and GitHub emails when it fails. Its log says which line `FAILED`. It logs in with [a key of its own](#daily-check-key) that can run that script and nothing else. GitHub turns scheduled workflows off after 60 days without activity in the repository (it emails first): Actions → Daily check → Enable workflow, and the same for Weekly tests. Unattended upgrades may reboot the VPS at 04:30 when an update needs it; the containers come back on their own.

What the symptoms usually mean:

- **502 or 504 from the site**: nginx is up but the app isn't answering. `docker compose ps app` and `docker compose logs --tail 100 app`.
- **app `(unhealthy)`**: its health check calls `/api/health` every 30 s. Usually the database: `docker compose logs --tail 50 postgres`.
- **429**: too many requests. nginx allows an address 20 a minute to the login, sign-up, reset and join forms, and 30 a minute to the calendar subscriptions (`nginx/nginx.conf`); the app has limits of its own for the rest, with how much an account can save in a day (100 MB) among them (`app/lib/rate-limit.ts`).
- **No answer at all, or a certificate error**: nginx is down or the certificate expired; see `docker compose logs nginx` and [Certificates](#certificates).

## Restart

| What                           | Command                                                                           | Effect                                                                |
| ------------------------------ | --------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| The app                        | `docker compose restart app`                                                      | a few seconds of 502s                                                 |
| The app, after editing `.env`  | `docker compose up -d --no-deps app`                                              | recreates it with the new values                                      |
| nginx, after a config change   | `docker compose exec nginx nginx -t && docker compose exec nginx nginx -s reload` | no downtime; a broken config is refused and the old one keeps serving |
| nginx                          | `docker compose restart nginx`                                                    | a second or two without the site                                      |
| Postgres                       | `docker compose restart postgres`                                                 | errors for a few seconds; the app reconnects on its own               |
| Whatever is stopped or changed | `docker compose up -d`                                                            | starts stopped services, recreates changed ones, Postgres too         |
| The VPS                        | `ssh ubuntu@SERVER_IP`, then `sudo reboot`                                        | about a minute; the containers come back on their own                 |

A service stopped with `docker compose stop` stays stopped across reboots (`restart: unless-stopped`); `docker compose up -d` starts it again.

Never run `docker compose down -v`: `-v` deletes the `pgdata` volume, which is the database, and `appdata`, which has the profile pictures and the recipes' photos. `docker compose down` without `-v` keeps the data but takes the site down until `docker compose up -d`.

## Roll back to a previous image

Every deploy's image stays on Docker Hub as `diogofrmota/diogomota-com:<short SHA>` (and `:vX.Y.Z`). [infra/deploy.sh](../infra/deploy.sh) also keeps the two newest previous images on the VPS, so rolling back to one of those doesn't need a download.

A version that isn't healthy within 90 seconds is rolled back by the deploy itself: the previous one is started again, `IMAGE_TAG` in `.env` still names it, the run fails, and what the failed version logged is at the end of `logs/app.log`. The steps here are for a version that starts and is wrong.

1. Find the tag, on your PC in the repo (Git Bash):

   ```sh
   git fetch --tags
   git log --oneline -10                       # the tag is the first 7 characters of the hash
   git rev-parse 'v1.0.0^{commit}' | cut -c1-7 # the tag of a version
   ```

2. Deploy it: GitHub → Actions → Deploy → Run workflow, branch `main`, `image_tag` set to that tag. The run skips the build, deploys the image and goes green once `/api/health` answers 200. Without GitHub, on the VPS: `bash infra/deploy.sh <tag>`.
3. Check: `grep IMAGE_TAG .env` on the VPS shows the tag, and the bottom of the front page the older version.

- Migrations only go forward, so the older image runs against the current schema. That works unless a migration since took away something the older version reads. Such a migration says from which version on that is fine (`-- contract: tasks.assignee_id, unread since v2.0.11`), and `deploy.sh` refuses an older image: "too old for the database: it needs v2.0.11 or newer". Nothing has changed then, so choose a newer version.
- If it really must be an older one, the database has to go back with it, losing everything written since. Restore a dump from before that migration (each deploy makes one just before it migrates) with the app stopped, so the restore doesn't apply the migrations again, then deploy:

  ```sh
  docker compose stop app
  bash infra/restore.sh backups/diogomota_20261102-030000.sql.gz
  bash infra/deploy.sh <tag>
  ```

- The rollback holds until the next push to `main`, or a Run workflow with an empty `image_tag`, which builds and deploys `main` again.
- Only the image goes back: the run uses the compose, nginx and infra files of the current `main`. To undo a bad change to those, revert the commit and push.

## Backups

[infra/backup.sh](../infra/backup.sh) runs from cron ([infra/crontab](../infra/crontab)) at 03:00 server time (UTC) every day. It writes `backups/diogomota_YYYYMMDD-HHMMSS.sql.gz`: plain SQL without owners or grants, gzipped and tested. Beside it, `backups/avatars_YYYYMMDD-HHMMSS.tar.gz` has the profile pictures and `backups/recipe-photos_YYYYMMDD-HHMMSS.tar.gz` the recipes' photos (the `avatars` and `recipe-photos` folders of the app's `appdata` volume, read from the running app). Every deploy makes one too, before it migrates. Each category is pruned independently, only after its verified replacement exists, retaining the replacement even if timestamps are unusual. A folder nobody has put anything in yet is a line in the log, not a failure. When the app is down or an archive fails, the previous archives stay, the log says DEGRADED or FAILED and the exit status is 2; without a database dump it is 1. A deploy and a restore stop at 1 and go on at 2. The [daily check](#health-and-logs) fails at either. The offsite backup copies only the dumps: the pictures and photos can be added again, the accounts, libraries and recipes can't.

Every Sunday at 03:45 [infra/check-backup.sh](../infra/check-backup.sh) proves that the newest dump can be restored: it loads it into a Postgres of its own, without network and thrown away afterwards, and compares the main tables' rows with the live database's. The live one is only asked for its counts. A pass leaves `logs/check-backup.ok`; the daily check fails when that file is missing or more than 8 days old, and `logs/check-backup.log` says why. The first deploy with this script runs it too. By hand, any time: `bash infra/check-backup.sh`.

The dumps are on the VPS's own disk: if the VPS is lost, so are they. Set up the [offsite backup](#offsite-backup-optional), or copy one to your PC now and then.

```sh
bash infra/backup.sh      # a dump now, e.g. before a risky change
ls -lh backups/
```

From your PC (PowerShell or Git Bash), to copy one into the current folder:

```sh
scp deploy@SERVER_IP:/opt/diogomota/backups/diogomota_20261102-030000.sql.gz .
```

Keep downloaded dumps private: they hold every account's email address and password hash.

## Restore a backup

[infra/restore.sh](../infra/restore.sh) replaces the database with a dump. Do a dry run first, every time.

### 1. Pick the dump

`ls -lt backups/` lists them newest first. A restore loses everything written after its dump was taken.

### 2. Dry run

```sh
bash infra/restore.sh --dry-run backups/diogomota_20261102-030000.sql.gz
```

This loads the dump into a scratch database, `diogomota_dryrun`, next to the live one (the site keeps running), prints the rows per table in the dump beside the live database's, and drops the scratch database again. It asks nothing and changes nothing:

```
==> Rows per table: the dump, and diogomota as it is now
  table                      dump       live
  event_assignees               2          2
  events                        2          3
  ...
  users                         2          2

==> Dry run done: the dump loads. diogomota was not touched; diogomota_dryrun is dropped now.
```

`-` means the table doesn't exist on that side. If the dump doesn't load, the error is printed and the script stops; the live database is untouched.

To look at the rows yourself, load the dump into a scratch database by hand and drop it afterwards (`diogomota` is `POSTGRES_USER` in `.env`):

```sh
docker compose exec postgres createdb -U diogomota diogomota_inspect
gzip -dc backups/diogomota_20261102-030000.sql.gz |
    docker compose exec -T postgres psql -X -q -v ON_ERROR_STOP=1 --single-transaction -U diogomota -d diogomota_inspect >/dev/null
docker compose exec postgres psql -U diogomota -d diogomota_inspect    # \dt, SELECT username, created_at FROM users; then \q
docker compose exec postgres dropdb -U diogomota diogomota_inspect
```

### 3. Restore

```sh
bash infra/restore.sh backups/diogomota_20261102-030000.sql.gz
```

Type `diogomota` when it asks. Then it:

1. dumps the current database with `infra/backup.sh`, so the restore can be undone (if that fails it stops; pictures or photos it couldn't archive don't stop it, as a restore leaves them alone);
2. loads the dump into a scratch database, `diogomota_restore`; if that fails it stops, and nothing has changed;
3. stops the app, swaps the scratch database in (both renames in one transaction) and drops the old one;
4. applies pending migrations (the dump may be older than the code) and starts the app.

The site is down (502) from step 3 until the app is healthy again, usually well under a minute. If the database doesn't exist at all (dropped), step 1 is skipped and the dump becomes the database.

### 4. Check

```sh
docker compose ps app                    # (healthy)
curl -sS https://diogomota.com/api/health
```

Then log in and look at whatever you restored for.

**Undo**: the dump from step 1 is now the newest file in `backups/` (`ls -t backups | head -n 1`); restore it the same way.

### Profile pictures

`restore.sh` only restores the database. The pictures are files on the `appdata` volume; to put back an archive `infra/backup.sh` made (the app running):

```sh
docker compose exec -T app tar -xzf - -C /app/data < backups/avatars_20261102-030000.tar.gz
```

That replaces the pictures in the archive and leaves any newer ones. The recipes' photos are put back the same way, from a `recipe-photos_*.tar.gz` (`< backups/recipe-photos_20261102-030000.tar.gz`); a photo whose row is gone from `recipe_photos` isn't shown, and a photo row without its files shows an empty frame until it is removed. A picture whose user has none in the database (`users.avatar_updated_at`) isn't shown; a user whose picture file is missing shows their initial until they set a new one.

### Onto a new VPS

If the VPS is gone, start from a dump on your PC or [offsite](#offsite-backup-optional):

1. A fresh Ubuntu 24.04 VPS, with your SSH key (`~/.ssh/id_ed25519.pub`) in `ubuntu`'s `authorized_keys` as on the first one: [infra/setup-vps.sh](../infra/setup-vps.sh) refuses to run without it, because `deploy` gets those keys. Copy the script there and run `sudo bash setup-vps.sh` as `ubuntu`.
2. DNS at Porkbun: the `A` and `AAAA` records of `@` and `www` to the new addresses.
3. On your PC, in the repo (Git Bash), copy the stack files the way the deploy does, the env template, and the dump:

   ```sh
   tar -czf - docker-compose.prod.yml .env.production.example nginx infra db/migrations | ssh deploy@NEW_IP tar -xzf - -C /opt/diogomota
   scp diogomota_20261102-030000.sql.gz deploy@NEW_IP:/opt/diogomota/backups/
   ssh deploy@NEW_IP 'cat >> ~/.ssh/authorized_keys' < ~/.ssh/diogomota_deploy.pub    # the CI's deploy key
   ```

   And the daily check's key, as in [Daily check key](#daily-check-key), step 2.

4. On the VPS as `deploy`: `docker login -u diogofrmota` with a read-only Docker Hub token (see [Docker Hub tokens](#docker-hub-tokens)).
5. `cp .env.production.example .env && chmod 600 .env`, then fill it in with `nano .env`: a new `POSTGRES_PASSWORD` (`openssl rand -hex 32`), a new `AUTH_SECRET` (`openssl rand -base64 32`; everyone logs in again), and `RESEND_API_KEY` and `TMDB_READ_TOKEN` from your local `.env` or their dashboards.
6. `docker compose up -d --wait postgres`, then `bash infra/restore.sh backups/diogomota_20261102-030000.sql.gz`. The app isn't running yet, so the restore only swaps the databases. With an `avatars_*.tar.gz` or a `recipe-photos_*.tar.gz` too, put them back once the app is running (step 9), as in [Profile pictures](#profile-pictures).
7. `bash infra/issue-cert.sh you@example.com` (once DNS points here), then `crontab infra/crontab` (the deploy in step 9 does it too).
8. GitHub → Settings → Secrets and variables → Actions: set `VPS_HOST` to the new IP and `VPS_KNOWN_HOSTS` to the output of `ssh-keyscan NEW_IP`.
9. GitHub → Actions → Deploy → Run workflow with `image_tag` set to the tag that was live, or empty to build `main`. It applies the migrations the dump lacks and starts the app.

## Offsite backup (optional)

[infra/offsite-backup.sh](../infra/offsite-backup.sh) copies the newest dump to storage of your choice outside the VPS, with [rclone](https://rclone.org/) run from its Docker image (`rclone/rclone:1.75.2`; nothing is installed on the VPS). It then deletes offsite copies older than 90 days (`OFFSITE_RETENTION_DAYS`). If the newest dump is more than 2 days old, it still copies it but deletes nothing and exits with an error, so failing backups never empty the offsite side.

The target is `OFFSITE_DEST`, at the top of the script, and the script refuses to run until it's set. Set it in the repo and commit: every deploy copies `infra/` over the VPS's copy.

### What it costs

Today's dumps are a few KB of gzipped SQL. Even at 10 MB each, 90 copies (90 days, one a day) are 900 MB. List prices as of November 2026:

| Where                                                                                 | Price                                                                                 | For these dumps                                              |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| [Backblaze B2](https://www.backblaze.com/cloud-storage/pricing)                       | $6.95 per TB a month; the first 10 GB are free; downloads free up to 3× what's stored | free                                                         |
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/)                        | 10 GB-month free, then $0.015 per GB-month; no download fees                          | free                                                         |
| [Hetzner Storage Box](https://www.hetzner.com/storage/storage-box/) BX11 (1 TB, SFTP) | €3.81 a month incl. VAT                                                               | €3.81 a month; worth it only if you'd use the space for more |
| Your own PC or NAS, over SFTP                                                         | nothing                                                                               | free, if it's on and reachable at 03:30                      |

Use a provider other than OVH, so one incident can't take the VPS and its backups together.

### Set up (Backblaze B2 as the example)

Other providers differ only in step 1 and the storage type picked in `rclone config`.

1. In Backblaze: create a private bucket (the name is global, e.g. `diogomota-backups-<something>`), then an application key restricted to that bucket, with Read and Write access. Note the keyID and the applicationKey.
2. On the VPS as `deploy`, a shortcut for rclone in Docker (lasts for this session), then rclone's setup:

   ```sh
   mkdir -p ~/.config/rclone     # first, or Docker creates it owned by root
   rclone() { docker run --rm -it --user "$(id -u):$(id -g)" -v ~/.config/rclone:/config/rclone -v /opt/diogomota/backups:/backups rclone/rclone:1.75.2 "$@"; }
   rclone config
   ```

   - `n` (new remote), name `b2`, storage `b2`; `account` is the keyID, `key` the applicationKey, `hard_delete` `true` (so pruned copies are really gone, not hidden); defaults for the rest.
   - `n` again, name `offsite`, storage `crypt`; `remote` is `b2:<bucket>/db`, filename and directory name encryption on (the defaults), and for both the password and the salt (`password2`) choose `g` to generate one.
   - `q` to quit.

   **Save both crypt passwords in your password manager now.** They are what decrypts the copies, and the only other place they exist is `~/.config/rclone/rclone.conf` on the VPS: lose the VPS without them and the offsite copies are unreadable. The dumps hold email addresses and password hashes, which is why they're encrypted before leaving the VPS, private bucket or not.

3. Try it: `OFFSITE_DEST=offsite: bash infra/offsite-backup.sh`, then `rclone lsl offsite:` lists the copy under its real name. In Backblaze's web UI, both the name and the contents are scrambled.
4. In the repo: set `OFFSITE_DEST="${OFFSITE_DEST:-offsite:}"` at the top of `infra/offsite-backup.sh` and uncomment the `offsite-backup.sh` line in `infra/crontab`. Commit and push: the deploy installs the crontab (`crontab -l` on the VPS to check).
5. The next morning: `tail logs/offsite-backup.log`.

Optional hardening: a key that can't delete files (in B2, no `deleteFiles` capability) together with `OFFSITE_RETENTION_DAYS=0` means even someone who takes over the VPS can't delete the offsite copies. A lifecycle rule on the bucket then expires the old ones.

### Get a dump back from offsite

With the `rclone` shortcut from step 2:

```sh
rclone lsl offsite:                                              # the copies, with their dates
rclone copy offsite:diogomota_20261102-030000.sql.gz /backups    # into /opt/diogomota/backups
```

Then [dry run and restore](#restore-a-backup) as usual. On a new VPS, run `rclone config` first: the same `b2` remote, and the `offsite` crypt remote with "type in my own password" and the two passwords you saved.

## Update Postgres, nginx and Node

All three are pinned to an exact version and build (`postgres:16.16@sha256:...`), so nothing changes them but a commit that does. Nothing says when there is a new one either (Dependabot would, with a pull request on a branch of its own, and this repository has only `main`: [decision 0015](decisions/0015-only-main.md)), so look every month or two, and wait a week after a release.

On your PC, the digest of a version:

```sh
docker buildx imagetools inspect postgres:16.16 --format '{{.Manifest.Digest}}'
```

- **Postgres**: in `docker-compose.prod.yml` and `docker-compose.yml`, the same in both. Only 16.x: a new major can't read the database's files, and needs a dump and restore.
- **nginx**: in `docker-compose.prod.yml`.
- **Node**: in `app/Dockerfile`, and `node-version` in `.github/workflows/ci.yml` (three times).

`npm run test:unit` fails if they don't agree. The tests take Postgres's and nginx's from `docker-compose.prod.yml` ([app/scripts/images.mjs](../app/scripts/images.mjs)), so they run on what production will.

Commit and push. The deploy brings the new Node (in the app's image) and nginx, and goes back to the nginx it had if the new one doesn't start. It never touches Postgres: it only warns that `docker-compose.prod.yml` names another one. Move it when you like, on the VPS:

```sh
bash infra/update-postgres.sh
```

That dumps the database, recreates Postgres on the new image (a few seconds of errors on the site) and goes back to the old one if it doesn't become healthy. A plain `docker compose up -d` would move it too, without the dump: use `--no-deps app` or `--no-deps nginx` for the others.

## Docker's own updates

Ubuntu installs its own security updates by itself, but packages from other repositories only when told to, and Docker comes from Docker's. [infra/setup-vps.sh](../infra/setup-vps.sh) sets that up on a new server. On one set up before 2026-12-23, once, as `ubuntu`:

```sh
sudo tee /etc/apt/apt.conf.d/51diogomota-docker >/dev/null <<'EOF'
Unattended-Upgrade::Origins-Pattern {
    "origin=Docker,label=Docker CE,suite=${distro_codename}";
};
EOF
sudo cat /etc/docker/daemon.json     # "No such file or directory" is what to expect
echo '{ "live-restore": true }' | sudo tee /etc/docker/daemon.json
sudo systemctl reload docker
docker info -f '{{.LiveRestoreEnabled}}' 2>/dev/null || sudo docker info -f '{{.LiveRestoreEnabled}}'    # true
sudo unattended-upgrade --dry-run --debug 2>&1 | grep -E 'Allowed origins|docker|containerd'             # origin=Docker is among them
```

If `daemon.json` already exists, add `"live-restore": true` to what it has instead of replacing it.

With `live-restore` the containers keep running while an update restarts Docker, so the site stays up. A new major version of Docker may still restart them; they come back on their own, and the [daily check](#health-and-logs) says so if they don't. To update right away rather than overnight: `sudo unattended-upgrade -v`.

## Other updates

Made by hand on `main`, as any change ([decision 0015](decisions/0015-only-main.md)), a new version only once it is a week old:

- **npm packages**: `npm outdated` in `app/`; `npm audit --omit=dev` shows known vulnerabilities in what the app ships.
- **GitHub Actions**: in `.github/workflows/`, each pinned by its commit SHA with the version beside it, so change both.
- **certbot**: its version in `docker-compose.prod.yml`.

A deploy stops at a critical vulnerability in the image that has a fix.

## Rotate secrets

Rotate a secret when it may have leaked (pasted somewhere, a lost laptop, an account compromised), or whenever you like. Each one is independent of the others.

| Secret                                     | In production                                                                        | Also                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `AUTH_SECRET`                              | VPS `.env`                                                                           | local `.env` and `app/.env.local` have their own dev value |
| `POSTGRES_PASSWORD`                        | VPS `.env`, and the Postgres role                                                    | the local one is a dev value                               |
| `RESEND_API_KEY`                           | VPS `.env`                                                                           | local `.env` and `app/.env.local`, if the key is the same  |
| `TMDB_READ_TOKEN`                          | VPS `.env`                                                                           | local `.env` and `app/.env.local`                          |
| Docker Hub `github-actions` (read & write) | GitHub secret `DOCKERHUB_TOKEN`                                                      | local `.env`, `DOCKERHUB_TOKEN`                            |
| Docker Hub `vps-pull` (read-only)          | `~/.docker/config.json` of `deploy` on the VPS                                       | local `.env`, `DOCKERHUB_PULL_TOKEN`                       |
| Daily check key                            | GitHub secret `VPS_CHECK_SSH_KEY`; its public half in the same file, limited         | `C:\Users\diogo\.ssh\diogomota_check`                      |
| Deploy key                                 | GitHub secret `VPS_SSH_KEY`; its public half in `~/.ssh/authorized_keys` of `deploy` | `C:\Users\diogo\.ssh\diogomota_deploy`                     |

GitHub needs these secrets (Settings → Secrets and variables → Actions): `DOCKERHUB_USERNAME`, `DOCKERHUB_TOKEN`, `VPS_HOST`, `VPS_USER` (`deploy`), `VPS_SSH_KEY`, `VPS_CHECK_SSH_KEY` and `VPS_KNOWN_HOSTS`. It hides their values in its logs, so `***` there can be the server's address or the word `deploy`.

The key pair that signs the notifications isn't in `.env`: the server made it, and it is in the database (`push_keys`) and so in its dumps.

To change a value in the VPS `.env` by hand, use `nano .env`: a pasted value doesn't end up in the shell history. After any change there, `docker compose up -d --no-deps app` recreates (`--no-deps` leaves Postgres alone) the app with the new values. The same goes for `CONTACT_EMAIL`, not a secret but never shown: where `/about`'s Get in touch form sends its messages (empty, `/about` has no form and `/privacy` says to ask Diogo).

### AUTH_SECRET

It signs the session cookies (Better Auth, `app/auth.ts`), so a new one logs everyone out, you included: there is no overlap period. Password reset links aren't affected; their tokens are random and stored (hashed) in the database. The links that confirm an email are signed with it, so the ones not opened yet stop working (Account sends a new one).

```sh
sed -i "s|^AUTH_SECRET=.*|AUTH_SECRET=$(openssl rand -base64 32)|" .env
docker compose up -d --no-deps app
```

Then log in again.

### Database password

Postgres reads `POSTGRES_PASSWORD` only when it creates an empty volume, so the role's password and `.env` are changed together:

```sh
new=$(openssl rand -hex 32)    # hex only: it goes into DATABASE_URL without URL-encoding
docker compose exec -T postgres sh -c 'psql -X -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres' <<SQL
ALTER ROLE CURRENT_USER PASSWORD '$new';
SQL
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$new/" .env
unset new
docker compose up -d
```

`up -d` recreates the app, whose `DATABASE_URL` is built from the password, and Postgres, whose environment changed (the data stays in the volume): a few seconds of errors. Check that `docker compose ps` shows both healthy. If the app logs `password authentication failed`, `.env` and the role disagree; run the block again, which sets both to a new value. Dumps don't contain the role, so a later restore doesn't bring the old password back.

### Resend API key

1. resend.com → API Keys → Create API key, with Sending access to the `diogomota.com` domain.
2. On the VPS: `nano .env`, replace `RESEND_API_KEY`, then `docker compose up -d --no-deps app`.
3. Test: https://diogomota.com/forgot-password with your own email; the email should arrive. If it doesn't, check `docker compose logs --since 10m app`.
4. Delete the old key in Resend. If you use the same key locally, update `.env` and `app/.env.local`.

### TMDB token

Regenerating on TMDB invalidates the old token at once. Have the VPS session open first: until the app has the new token, Discover and search show errors (the library still loads from the cache).

1. themoviedb.org → Settings → API: regenerate, then copy the new API Read Access Token (the long one).
2. On the VPS: `nano .env`, replace `TMDB_READ_TOKEN`, then `docker compose up -d --no-deps app`.
3. Check: this prints 200 for a valid token (401 for a bad one); then open Discover.

   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $(sed -n 's/^TMDB_READ_TOKEN=//p' .env)" https://api.themoviedb.org/3/authentication
   ```

4. Update the local `.env` and `app/.env.local`.

### Docker Hub tokens

Both are at hub.docker.com → Account settings → Personal access tokens. Create the new one, switch over, test, then delete the old one.

`github-actions` (Read & Write), which CI uses to push images:

1. Generate a token with Read & Write access.
2. GitHub → Settings → Secrets and variables → Actions → `DOCKERHUB_TOKEN` → Update, and paste it.
3. Test: push a commit, or Actions → Deploy → Run workflow with an empty `image_tag` (it builds `main` as the next patch version). The image job logs in with the token.
4. Delete the old token, and update `DOCKERHUB_TOKEN` in the local `.env`.

`vps-pull` (Read-only), which the VPS uses to pull the private image:

1. Generate a token with Read-only access.
2. On the VPS as `deploy`: `docker login -u diogofrmota`, and paste the token at the password prompt.
3. Test: `docker compose pull app` downloads the image, or says it's up to date.
4. Delete the old token, and update `DOCKERHUB_PULL_TOKEN` in the local `.env`.

Docker keeps the VPS login unencrypted in `~/.docker/config.json` (readable by `deploy` only), which is why that token is read-only.

### Deploy key

The SSH key GitHub Actions logs in to `deploy@VPS` with. Add the new key, switch GitHub over and test it before removing the old one, so deploys never break. On your PC in Git Bash:

```sh
ssh-keygen -t ed25519 -f ~/.ssh/diogomota_deploy_new -N "" -C "github-actions $(date +%Y-%m)"
ssh deploy@SERVER_IP 'cat >> ~/.ssh/authorized_keys' < ~/.ssh/diogomota_deploy_new.pub
cat ~/.ssh/diogomota_deploy_new    # the private key, BEGIN and END lines included
```

GitHub → Settings → Secrets and variables → Actions → `VPS_SSH_KEY` → Update, and paste the whole private key. Test: Actions → Deploy → Run workflow with `image_tag` set to the live tag (`ssh deploy@SERVER_IP grep IMAGE_TAG /opt/diogomota/.env`), which redeploys the same image over SSH. Once that's green, remove the old key from the VPS and give the new one the old name:

```sh
old=$(cut -d' ' -f2 ~/.ssh/diogomota_deploy.pub) && [ -n "$old" ] &&
    ssh deploy@SERVER_IP "grep -vF '$old' ~/.ssh/authorized_keys > ~/.ssh/authorized_keys.new && mv ~/.ssh/authorized_keys.new ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
ssh deploy@SERVER_IP 'ssh-keygen -lf ~/.ssh/authorized_keys'    # your own key(s) and "github-actions <month>"
mv ~/.ssh/diogomota_deploy_new ~/.ssh/diogomota_deploy && mv ~/.ssh/diogomota_deploy_new.pub ~/.ssh/diogomota_deploy.pub
```

### Daily check key

[The daily check](../.github/workflows/daily-check.yml) logs in as `deploy` too, with a key that the server only lets run `infra/check.sh`: whatever else is asked of it, that script runs, and it can't copy files, forward ports or open a terminal. Until its secret exists the daily check fails, saying so.

1. On your PC in Git Bash, make the key:

   ```sh
   ssh-keygen -t ed25519 -f ~/.ssh/diogomota_check -N "" -C "daily-check $(date +%Y-%m)"
   ```

2. Put its public half on the server, with what it may do in front:

   ```sh
   echo "restrict,command=\"bash /opt/diogomota/infra/check.sh\" $(cat ~/.ssh/diogomota_check.pub)" |
       ssh deploy@SERVER_IP 'cat >> ~/.ssh/authorized_keys'
   ```

3. Try it. This must print the checks, not the server's name:

   ```sh
   ssh -T -i ~/.ssh/diogomota_check -o IdentitiesOnly=yes deploy@SERVER_IP hostname
   ```

4. GitHub → Settings → Secrets and variables → Actions → New repository secret, `VPS_CHECK_SSH_KEY`: the whole of `cat ~/.ssh/diogomota_check`, BEGIN and END lines included.
5. Actions → Daily check → Run workflow: green.

To replace it, do the same with a new key, then delete the old line from `~/.ssh/authorized_keys`.

`VPS_KNOWN_HOSTS` is the server's host key and doesn't change; it only changes on a new VPS.

## Certificates

The Let's Encrypt certificate covers `diogomota.com` and `www.diogomota.com` and lasts 90 days. It lives in `/etc/letsencrypt` on the VPS, readable by root only (the certbot container reads it). [infra/renew-cert.sh](../infra/renew-cert.sh) runs at 03:17 and 15:17; certbot renews once 30 days or fewer are left, and the script then reloads nginx. Let's Encrypt no longer emails expiry reminders, so this log and the [monthly check](#monthly-check) are the warning. With HSTS, browsers won't let anyone click through an expired certificate: the site is simply unreachable until it's renewed.

From anywhere (Git Bash or the VPS), the certificate nginx is serving:

```sh
echo | openssl s_client -connect diogomota.com:443 -servername diogomota.com 2>/dev/null |
    openssl x509 -noout -subject -issuer -dates -ext subjectAltName
```

On the VPS:

```sh
docker compose run --rm certbot certificates       # domains, expiry date, days left
tail -n 20 logs/renew-cert.log                     # "not due for renewal yet" ... "(skipped)" is the normal run
docker compose run --rm certbot renew --dry-run    # a full renewal against Let's Encrypt's staging server; changes nothing
```

To renew by hand, `bash infra/renew-cert.sh` renews only if the certificate is due. To force a renewal:

```sh
docker compose run --rm certbot renew --force-renewal --cert-name diogomota.com
docker compose exec nginx nginx -s reload
```

Let's Encrypt issues at most 5 certificates a week for the same names, so don't loop that.

If renewal fails, the log says why. Renewal answers Let's Encrypt over plain HTTP on port 80, through nginx, so the usual causes are DNS no longer pointing at the VPS, nginx not running, or port 80 blocked. `curl -sI http://diogomota.com/.well-known/acme-challenge/test` should answer 404 from nginx, not time out or redirect. An already-expired certificate can still be renewed the same way. A new server gets its first one from [infra/issue-cert.sh](../infra/issue-cert.sh).

## Email (DMARC)

Emails (password resets, the links that confirm an email) go out through Resend from `no-reply@diogomota.com`, signed with DKIM (`resend._domainkey`). The `_dmarc` TXT record at Porkbun says what receivers should do with mail that claims to be from the domain but fails those checks. It is `v=DMARC1; p=none;` for now: nothing is done with it, so anyone can send mail as `@diogomota.com`.

Once a few weeks of resets and confirmations have landed in inboxes (not spam), tighten it, in Porkbun's DNS for `diogomota.com`:

1. Edit the TXT record `_dmarc` to `v=DMARC1; p=quarantine; adkim=r; aspf=r;` (TTL 600).
2. Check it: `dig +short TXT _dmarc.diogomota.com` (or nslookup) shows the new value.
3. Request a password reset for your own account and check that it lands in the inbox.

A week or two later, `p=reject` is the last step. To get the reports of who sends as the domain, add `rua=mailto:<an address you read>;` to the record.

## Monthly check

The [daily check](#health-and-logs) looks at most of this by itself; see on GitHub → Actions → Daily check that it still runs. Five minutes, once a month:

```sh
ssh deploy@SERVER_IP
cd /opt/diogomota
docker compose ps                                          # all Up, app and postgres healthy
grep -i 'schema' logs/app.log                              # nothing: Better Auth checks the schema when it starts
ls -lt backups | head -n 3                                 # the newest is at most a day old
tail -n 3 logs/backup.log logs/renew-cert.log              # no ERROR (and logs/offsite-backup.log, once set up)
docker compose run --rm certbot certificates | grep -E 'Domains|Expiry'
df -h / && docker system df                                # disk use under about 80%
```

The newest dump is test restored every week ([Backups](#backups)), so what is left to do every few months is copying one to your PC, and looking for [new versions of Postgres, nginx and Node](#update-postgres-nginx-and-node).

What grows on disk: the recipes' photos (a group can keep 1,000, about 400 MB, and each dump's archive has them all again, for 14 days), the app images (the deployed one and two older ones), 14 days of dumps, one a night and one a deploy (and their pictures and photos), container logs (capped at 30 MB each) and the database. `docker image prune` removes dangling images and is always safe. `docker image prune -a` also removes the images kept for a quick rollback, which would then be downloaded again.

## Remediation rollout and media cleanup

Local verification uses disposable resources; a push to `main` starts the normal deployment workflow.

Before a future authorized rollout, take and verify normal database/media backups, apply additive migration `028_media_cleanup_jobs.sql` using the normal migration runner, and deploy the new image. Existing images ignore the new table, so database rollback compatibility is preserved. Do not drop legacy columns or the new outbox during image rollback.

Account deletion now commits logical deletion, space departure/ownership transfer and a durable media cleanup job in one database transaction. File removal happens after commit. Inspect outstanding jobs with a read-only query of `media_cleanup_jobs`. After repairing file permissions or storage availability, retry up to 20 jobs per invocation in the correctly configured app container:

```sh
docker compose exec -T app node scripts/cleanup-media.mjs
```

A job with no `user_id` (migration `029_couples_groups.sql`) is a For Couples group's recipe photos, queued when its last member left: it removes only those photos, never a profile picture. An image from before 029 can't run such a job: it counts an attempt and leaves it for the next release to finish.

Migration `033_recipes_without_owner.sql` queues one such job, if there were any photos: those of the recipes it deletes, which had neither a group nor a user (left by an image from before 029 deleting an account or a group). After the deploy that applies it, the command above clears it. Until then the files only take up space; the next account deletion, or a group deleted with photos, also works through pending jobs.

The command reports the remaining count and exits nonzero while jobs remain. Repeat until zero; missing files are safe to retry. Do not re-create a deleted account to retry cleanup. This command is an operations instruction, not something to run against ordinary/production data during development tests.

Browser rollout requires an additional boundary: close or refresh old-version app tabs before making further offline changes; an already-open old client does not understand the new journal format. Since 2026-11-23 the client no longer imports a pre-v2.0.0 snapshot (`diogomota-cache:<user>`): it leaves it untouched, and **Download pending changes** includes it. Do not clear browser storage, delete those journals, or manually replay recurring completions without reconciling their occurrence. Pending journals are not tied to APP_VERSION; disposable query snapshots are.

Before rolling an image back past this fix, synchronize/export pending changes and preserve a recovery copy. The old image/client cannot read the new journals and may replay the retained legacy snapshot; do not use an old client to resume that snapshot blindly. The database migration is compatible with rollback, but the browser persistence protocol needs this explicit recovery procedure.

nginx now retains method, sanitized route, status, byte counts and timing, omitting queries/referrers and redacting bearer path segments. Request error logs are suppressed because nginx cannot redact their appended raw request. Process/configuration errors remain in the main error log. Diagnose request failures using sanitized access status/timing and application logs; never temporarily enable raw request logging for real token-bearing traffic.
