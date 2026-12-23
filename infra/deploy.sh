#!/usr/bin/env bash
# Deploys one image tag (a short commit SHA pushed by CI). In this order:
#   1. pulls the app's image, and nginx's and Postgres's if docker-compose.prod.yml
#      names a newer version (or their version was built again)
#   2. tests the nginx config, dumps the database (infra/backup.sh)
#   3. moves Postgres and nginx to their new images, if there are any
#   4. applies pending migrations
#   5. starts the app and waits until it is healthy; if it isn't, starts the
#      previous version again and fails
#   6. pins the tag as IMAGE_TAG in .env, so .env always names a version that worked
# Up to 5 the running app is untouched, so a failure there leaves the site as it was.
# Run by .github/workflows/deploy.yml after it copies the stack files here; by hand
# as deploy (e.g. a rollback while GitHub Actions is unavailable):
#   bash /opt/diogomota/infra/deploy.sh 14210eb
# Migrations only go forward: an older tag runs against the current schema.
set -euo pipefail

IMAGE=diogofrmota/diogomota-com
KEEP_OLD_IMAGES=2   # previous app images kept on disk for a quick rollback
APP_TIMEOUT=90      # seconds the app has to become healthy

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"

log() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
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

# --- nginx's and Postgres's images ---------------------------------------------
# docker-compose.prod.yml names their versions, moved there by hand
# (docs/decisions/0015). While a deploy moves one, the image it ran before keeps a
# second tag, <image>:before-deploy, to go back to.

declare -A image=() before=()

# Notes the image a service runs now (nothing if it has no container).
remember_image() {
    local service=$1 container
    image[$service]=$(docker compose config "$service" | sed -n 's/^    image: //p')
    before[$service]=""
    container=$(docker compose ps -aq "$service" | head -n 1)
    [[ -n $container ]] || return 0
    local id
    id=$(docker inspect -f '{{.Image}}' "$container")
    if docker tag "$id" "${image[$service]%%:*}:before-deploy"; then before[$service]=$id; fi
}

image_changed() {
    [[ -n ${before[$1]} && $(docker image inspect -f '{{.Id}}' "${image[$1]}") != "${before[$1]}" ]]
}

# The compose file's tag means the old image again, so whatever runs next uses it.
previous_image() { docker tag "${image[$1]%%:*}:before-deploy" "${image[$1]}"; }

# Deletes the old image if there is a new one; otherwise only its second tag.
forget_image() {
    if [[ -n ${before[$1]} ]]; then
        docker image rm "${image[$1]%%:*}:before-deploy" >/dev/null 2>&1 || true
    fi
}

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

postgres_up() { docker compose up -d --wait --wait-timeout 120 postgres; }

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

log "Pulling nginx and Postgres"
for service in nginx postgres; do
    remember_image "$service"
    docker compose pull "$service" ||
        warn "$service's image could not be pulled; it stays on the one it has"
done

log "Testing the nginx config"
if ! nginx_test; then
    image_changed nginx || die "nginx refuses the config (above); nothing changed, nginx keeps serving the previous one"
    previous_image nginx
    nginx_test || die "nginx refuses the config (above); nothing changed, nginx keeps serving the previous one"
    warn "the new nginx image refuses the config; nginx stays on the one it has"
fi

# Before Postgres and the schema change. --no-recreate: on the image it runs now;
# this only starts it if it is stopped, or creates it on a new server.
log "Dumping the database"
docker compose up -d --wait --wait-timeout 120 --no-recreate postgres
status=0
bash infra/backup.sh || status=$?
case $status in
    0) ;;
    # The app may be down, and this the deploy that repairs it.
    2) warn "the database is dumped, but not the pictures and photos" ;;
    *) die "the database could not be dumped; nothing changed" ;;
esac

log "Updating Postgres and nginx"
if ! postgres_up; then
    image_changed postgres || die "Postgres isn't healthy; the app was not changed"
    previous_image postgres
    postgres_up || die "Postgres isn't healthy, on its previous image either; the app was not changed"
    warn "the new Postgres image didn't start; Postgres is back on the one it had"
fi
if ! nginx_up; then
    image_changed nginx || die "nginx didn't start or reload; the app was not changed"
    previous_image nginx
    nginx_up || die "nginx didn't start, on its previous image either; the app was not changed"
    warn "the new nginx image didn't start; nginx is back on the one it had"
fi
forget_image postgres
forget_image nginx

log "Installing the crontab"
crontab infra/crontab || warn "infra/crontab was not installed; backups and renewals run as the old one says"

log "Applying pending migrations"
docker compose run --rm -T app npm run migrate

# The app's container is replaced now, and its log goes with it.
save_app_log

app_up() { docker compose up -d --wait --wait-timeout "$APP_TIMEOUT" app; }

log "Starting the app"
if ! app_up; then
    save_app_log   # what the failed version said
    docker compose ps app
    # Not printed: the log of a deploy is public, and an error can quote a request.
    echo "What it logged is at the end of $ROOT/logs/app.log."
    [[ -n $previous ]] || die "$IMAGE:$tag isn't healthy, and there is no previous version to go back to"
    log "$tag isn't healthy: going back to $previous"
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

docker compose ps app nginx postgres
log "Done: $IMAGE:$tag is running"
