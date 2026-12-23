#!/usr/bin/env bash
# Deploys one image tag (a short commit SHA pushed by CI). In this order:
#   1. pulls the app's image, and refuses a version too old for the database
#   2. pulls nginx's image if docker-compose.prod.yml names another one, tests its
#      config, and dumps the database (infra/backup.sh)
#   3. moves nginx to its new image, if there is one, and reloads its config
#   4. applies pending migrations
#   5. starts the app and waits until it is healthy; if it isn't, starts the
#      previous version again and fails
#   6. pins the tag as IMAGE_TAG in .env, so .env always names a version that worked
# It never recreates or updates Postgres: infra/update-postgres.sh does, by hand.
# Up to 5 the running app is untouched, so a failure there leaves the site as it was.
# Run by .github/workflows/deploy.yml after it copies the stack files here; by hand
# as deploy (e.g. a rollback while GitHub Actions is unavailable):
#   bash /opt/diogomota/infra/deploy.sh 14210eb
# Migrations only go forward: an older tag runs against the current schema, if that
# still has what it reads (oldest_version below).
set -euo pipefail

IMAGE=diogofrmota/diogomota-com
KEEP_OLD_IMAGES=2   # previous app images kept on disk for a quick rollback
APP_TIMEOUT=90      # seconds the app has to become healthy

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"

log() { printf '\n==> %s\n' "$*"; }
die() {
    if [[ ${GITHUB_ACTIONS:-} == true ]]; then printf '\n::error::%s\n' "$*" >&2; else printf '\nERROR: %s\n' "$*" >&2; fi
    exit 1
}
# Goes on, but shows on the run's page when GitHub Actions runs this.
warn() {
    if [[ ${GITHUB_ACTIONS:-} == true ]]; then
        printf '::warning::%s\n' "$*"
    else
        printf 'WARNING: %s\n' "$*"
    fi
}

[[ $# -eq 1 && $1 =~ ^[0-9a-f]{7}$ ]] ||
    die "usage: bash infra/deploy.sh <tag>, a 7-character short commit SHA (e.g. 14210eb)"
tag=$1
[[ -f .env ]] || die "$ROOT/.env is missing (template: .env.production.example)"
exec </dev/null   # nothing below reads the terminal, or ssh's input

# The version to go back to. A new server has none ("latest", from the template).
previous=$(sed -n 's/^IMAGE_TAG=//p' .env | tail -n 1 | tr -d '\r')
[[ $previous =~ ^[0-9a-f]{7}$ && $previous != "$tag" ]] || previous=""

# Wins over IMAGE_TAG in .env until the tag is written there below.
export IMAGE_TAG=$tag

# --- Postgres -------------------------------------------------------------------

# Starts Postgres if it is stopped, or creates it on a new server. A container that
# is there is started as it is, never made again: "docker compose up" would move it
# to whatever image and settings docker-compose.prod.yml has now. For the same
# reason everything about the app below says --no-deps.
postgres_ready() {
    local container
    container=$(docker compose ps -aq postgres | head -n 1)
    if [[ -z $container ]]; then
        docker compose up -d --wait --wait-timeout 120 --no-recreate postgres
        return
    fi
    docker start "$container" >/dev/null || return 1
    local wanted running
    wanted=$(docker compose config postgres | sed -n 's/^    image: //p')
    running=$(docker inspect -f '{{.Config.Image}}' "$container")
    [[ $running == "$wanted" ]] ||
        warn "Postgres stays on $running, and docker-compose.prod.yml names $wanted. To move it: bash infra/update-postgres.sh on the server"
    for _ in $(seq 1 60); do
        [[ $(docker inspect -f '{{.State.Health.Status}}' "$container") != healthy ]] || return 0
        sleep 2
    done
    return 1
}

# --- Which versions the database can run ------------------------------------------

# The oldest version that can run on the database as it is now (nothing if any can):
# the newest one named by the migrations it has that took something away, in their
# "-- contract: <what>, unread since vX.Y.Z" (scripts/check-migrations.mjs asks for it).
oldest_version() {
    local applied file
    # shellcheck disable=SC2016 # $POSTGRES_* expand inside the container
    applied=$(docker compose exec -T postgres sh -c \
        'psql -X -q -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT 'SELECT version FROM schema_migrations ORDER BY version'
 WHERE to_regclass('public.schema_migrations') IS NOT NULL \gexec
SQL
    ) || return 1
    while read -r file; do
        [[ -f db/migrations/$file ]] || continue
        grep -qiE '^[[:space:]]*--[[:space:]]*contract:' "db/migrations/$file" || continue
        # The comment as one line, as it may wrap in the middle of the words.
        sed -nE 's/^[[:space:]]*--//p' "db/migrations/$file" | tr -s '[:space:]' ' ' |
            grep -oiE 'unread since v[0-9]+\.[0-9]+\.[0-9]+' | grep -oE 'v[0-9.]+$' || true
    done <<<"$applied" | sort -V | tail -n 1
}

# The version (vX.Y.Z) an image was built as; "dev" or nothing if it doesn't say.
image_version() {
    docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$IMAGE:$1" | sed -n 's/^APP_VERSION=//p'
}

# new_enough <version> <oldest>
new_enough() {
    [[ -z $2 ]] && return 0
    [[ $1 =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ && $(printf '%s\n%s\n' "$1" "$2" | sort -V | head -n 1) == "$2" ]]
}

# --- nginx -------------------------------------------------------------------------
# docker-compose.prod.yml names its image, moved there by hand (docs/operations.md).
# While a deploy moves it, the image it ran before has a second tag,
# nginx:before-deploy, to go back to: NGINX_IMAGE wins over the one in the file.

export NGINX_IMAGE=""
nginx_image=$(docker compose config nginx | sed -n 's/^    image: //p')
nginx_before=""   # the id of the image nginx runs now, if it has a container

remember_nginx() {
    local container id
    container=$(docker compose ps -aq nginx | head -n 1)
    [[ -n $container ]] || return 0
    id=$(docker inspect -f '{{.Image}}' "$container")
    if docker tag "$id" nginx:before-deploy; then nginx_before=$id; fi
}

nginx_changed() {
    [[ -n $nginx_before && -z $NGINX_IMAGE &&
        $(docker image inspect -f '{{.Id}}' "$nginx_image") != "$nginx_before" ]]
}

previous_nginx() { export NGINX_IMAGE=nginx:before-deploy; }

# Tests the config as copied by this deploy, in a container of its own beside the
# running nginx. As nginx/start.sh does: bootstrap.conf until there is a certificate.
nginx_test() {
    # shellcheck disable=SC2016 # expands inside the container
    docker compose run --rm --no-deps -T nginx sh -c '
        conf=nginx.conf
        [ -f /etc/letsencrypt/live/diogomota.com/fullchain.pem ] || conf=bootstrap.conf
        nginx -t -q -c "/etc/nginx/site/$conf"'
}

# (Re)creates nginx if its image or compose config changed, then reloads it for the
# config. A container that has just started needs a moment before it takes a reload.
nginx_up() {
    docker compose up -d --no-deps nginx || return 1
    local try
    for try in 1 2 3 4 5 6 7 8 9 10; do
        if docker compose exec -T nginx nginx -t -q && docker compose exec -T nginx nginx -s reload; then return 0; fi
        echo "nginx isn't ready yet ($try)"
        sleep 1
    done
    return 1
}

save_app_log() {
    bash infra/save-app-log.sh || warn "the app's log was not saved to logs/app.log"
}

# --- Deploy --------------------------------------------------------------------

log "Pulling $IMAGE:$tag"
if ! docker compose pull app; then
    # A rollback to an image kept on disk works without Docker Hub.
    docker image inspect "$IMAGE:$tag" >/dev/null 2>&1 || die "$IMAGE:$tag could not be pulled; nothing changed"
    warn "Docker Hub didn't answer; using the copy of $IMAGE:$tag on this server"
fi

log "Checking that the database can run it"
postgres_ready || die "Postgres isn't healthy; nothing changed"
oldest=$(oldest_version) || die "the database didn't say which migrations it has; nothing changed"
version=$(image_version "$tag")
new_enough "$version" "$oldest" ||
    die "$tag is ${version:-of an unknown version}, too old for the database: it needs $oldest or newer, as a migration since took away what older ones read. Nothing changed. Choose a newer version, or restore a dump from before that migration first (docs/operations.md, Roll back)"
if [[ -n $oldest ]]; then
    echo "$tag is $version; the database needs $oldest or newer"
else
    echo "$tag is ${version:-of an unknown version}; the database can run any"
fi

log "Pulling nginx"
remember_nginx
if ! docker compose pull nginx && ! docker image inspect "$nginx_image" >/dev/null 2>&1; then
    [[ -n $nginx_before ]] || die "nginx's image could not be pulled; nothing changed"
    previous_nginx
    warn "nginx's new image could not be pulled; it stays on the one it has"
fi

log "Testing the nginx config"
if ! nginx_test; then
    nginx_changed || die "nginx refuses the config (above); nothing changed, nginx keeps serving the previous one"
    previous_nginx
    nginx_test || die "nginx refuses the config (above); nothing changed, nginx keeps serving the previous one"
    warn "the new nginx image refuses the config; nginx stays on the one it has"
fi

# Before the schema changes.
log "Dumping the database"
status=0
bash infra/backup.sh || status=$?
case $status in
    0) ;;
    # The app may be down, and this the deploy that repairs it.
    2) warn "the database is dumped, but not the pictures and photos" ;;
    *) die "the database could not be dumped; nothing changed" ;;
esac

log "Updating nginx"
if ! nginx_up; then
    nginx_changed || die "nginx didn't start or reload; the app was not changed"
    previous_nginx
    nginx_up || die "nginx didn't start, on its previous image either; the app was not changed"
    warn "the new nginx image didn't start; nginx is back on the one it had"
fi
# Kept while nginx runs from it.
[[ -n $NGINX_IMAGE ]] || docker image rm nginx:before-deploy >/dev/null 2>&1 || true

log "Installing the crontab"
crontab infra/crontab || warn "infra/crontab was not installed; backups and renewals run as the old one says"

log "Applying pending migrations"
docker compose run --rm --no-deps -T app npm run migrate

# The app's container is replaced now, and its log goes with it.
save_app_log

app_up() { docker compose up -d --no-deps --wait --wait-timeout "$APP_TIMEOUT" app; }

log "Starting the app"
if ! app_up; then
    save_app_log   # what the failed version said
    docker compose ps app
    # Not printed: the log of a deploy is public, and an error can quote a request.
    echo "What it logged is at the end of $ROOT/logs/app.log."
    [[ -n $previous ]] || die "$IMAGE:$tag isn't healthy, and there is no previous version to go back to"
    log "$tag isn't healthy: going back to $previous"
    new_enough "$(image_version "$previous")" "$(oldest_version)" ||
        warn "$previous is older than the database can run since this deploy's migrations; parts of it may fail"
    export IMAGE_TAG=$previous
    app_up || die "$IMAGE:$tag isn't healthy, and neither is $previous: the site is down"
    die "$IMAGE:$tag isn't healthy; $previous is running again (its schema changes stay)"
fi

# From here on, every `docker compose` in this directory (by hand, infra/restore.sh)
# runs this tag, so a rollback sticks.
log "Pinning IMAGE_TAG=$tag in .env"
if grep -q '^IMAGE_TAG=' .env; then
    sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$tag/" .env
else
    printf '\nIMAGE_TAG=%s\n' "$tag" >> .env
fi

# Every tag stays on Docker Hub; on disk, keep the running one and the newest few.
log "Removing old app images"
docker image ls "$IMAGE" --format '{{.CreatedAt}}\t{{.Tag}}' | sort -r | cut -f2 |
    awk -v tag="$tag" -v keep="$KEEP_OLD_IMAGES" '$0 != tag && $0 != "<none>" && ++n > keep' |
    while read -r old; do
        # Fails (and is skipped) for an image a container still uses.
        if docker image rm "$IMAGE:$old" >/dev/null; then
            echo "Removed $IMAGE:$old"
        fi
    done

# The first time: from then on cron does it every week, and infra/check.sh asks for it.
if [[ ! -f logs/check-backup.ok ]]; then
    log "Test restoring the newest dump"
    bash infra/check-backup.sh >> logs/check-backup.log 2>&1 ||
        warn "the newest dump didn't pass its test restore (logs/check-backup.log on the server)"
fi

docker compose ps app nginx postgres
log "Done: $IMAGE:$tag is running"
