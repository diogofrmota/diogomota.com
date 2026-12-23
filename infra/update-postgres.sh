#!/usr/bin/env bash
# Moves Postgres to the image docker-compose.prod.yml names, which a deploy never
# does (it only says that there is another one). The site has errors for the few
# seconds Postgres restarts. Run as deploy, after the deploy that brought the new
# docker-compose.prod.yml:
#   bash /opt/diogomota/infra/update-postgres.sh
# Dumps the database first, and goes back to the image it had if the new one
# doesn't start. Only within a major version: another one can't read the files.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
export POSTGRES_IMAGE=""   # nothing but the file's
exec </dev/null

log() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

wanted=$(docker compose config postgres | sed -n 's/^    image: //p')
container=$(docker compose ps -q postgres | head -n 1)
[[ -n $container ]] || die "Postgres isn't running; start it first: docker compose start postgres"
running=$(docker inspect -f '{{.Config.Image}}' "$container")
if [[ $running == "$wanted" ]]; then
    echo "Postgres already runs $wanted."
    exit 0
fi

log "Pulling $wanted"
docker pull "$wanted" || die "it could not be pulled; nothing changed"
major=$(docker image inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$wanted" | sed -n 's/^PG_MAJOR=//p')
# shellcheck disable=SC2016 # expands inside the container
have=$(docker compose exec -T postgres sh -c 'cat "$PGDATA/PG_VERSION"')
[[ $major == "$have" ]] ||
    die "that is Postgres $major, and the database's files are $have's: a new major needs a dump and restore. Nothing changed"

log "Dumping the database"
status=0
bash infra/backup.sh || status=$?
# 2: only the pictures and photos are missing, which this doesn't touch.
[[ $status == 0 || $status == 2 ]] || die "the database could not be dumped; nothing changed"

log "Moving Postgres from $running"
docker tag "$(docker inspect -f '{{.Image}}' "$container")" postgres:before-update
if ! docker compose up -d --wait --wait-timeout 120 postgres; then
    docker compose logs --tail 20 postgres || true
    log "It didn't start: going back"
    export POSTGRES_IMAGE=postgres:before-update
    docker compose up -d --wait --wait-timeout 120 postgres ||
        die "Postgres doesn't start on its previous image either: the site is down"
    die "the new image didn't start; Postgres is back on the one it had"
fi
docker image rm postgres:before-update >/dev/null 2>&1 || true
docker compose ps postgres
log "Done: Postgres runs $wanted"
