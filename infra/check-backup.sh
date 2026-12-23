#!/usr/bin/env bash
# Restores the newest dump in backups/ into a Postgres of its own, thrown away
# afterwards, and looks at what came back: a dump that can't be restored is no
# backup. The live database is only asked how many rows it has. Run every week by
# cron as deploy (infra/crontab), and by the first deploy; by hand:
#   bash /opt/diogomota/infra/check-backup.sh
# Passing leaves logs/check-backup.ok, which infra/check.sh looks for every morning.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
passed=logs/check-backup.ok
label=diogomota.check-backup

# The tables that would be missed, each compared with the live one.
TABLES=(users accounts spaces events tasks recipes user_shows books)

die() { printf 'FAILED: %s\n' "$*" >&2; exit 1; }

echo "== $(date -Is) check-backup"
mkdir -p logs
rm -f "$passed"

# shellcheck disable=SC2329 # called by the trap
cleanup() {
    # By label: also what a run that was killed left behind. -v: its data too.
    docker ps -aq --filter "label=$label" | while read -r id; do docker rm -f -v "$id" >/dev/null; done
}
trap cleanup EXIT
cleanup

dump=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name '*_????????-??????.sql.gz' -printf '%T@ %p\n' |
    sort -n | tail -n 1 | cut -d ' ' -f 2-)
[[ -n $dump ]] || die "there is no dump in $BACKUP_DIR"
echo "Restoring $(basename "$dump") ($(du -h "$dump" | cut -f1))"

# The image the live database runs, so nothing is downloaded. No network, and not so
# much memory or processor that the site would notice.
live=$(docker compose ps -q postgres | head -n 1)
[[ -n $live ]] || die "Postgres isn't running"
copy=$(docker run -d --label "$label" --network none --memory 512m --cpus 1 \
    -e POSTGRES_USER=check -e POSTGRES_DB=check -e POSTGRES_HOST_AUTH_METHOD=trust \
    "$(docker inspect -f '{{.Image}}' "$live")")
ready=false
for _ in $(seq 1 60); do
    # Over TCP, as in docker-compose.prod.yml.
    if docker exec "$copy" pg_isready -q -h 127.0.0.1 -U check -d check </dev/null; then ready=true; break; fi
    sleep 1
done
$ready || die "the Postgres to restore into didn't start"

# In one transaction, as infra/restore.sh loads it. Its keys and checks are made
# after the rows, so rows that don't belong together fail here.
gzip -dc "$dump" |
    docker exec -i "$copy" psql -X -q -v ON_ERROR_STOP=1 --single-transaction -U check -d check >/dev/null ||
    die "the dump doesn't load (the error is above)"

# rows <where> <table>: how many, or nothing without such a table.
rows() {
    local sql="SELECT 'SELECT count(*) FROM $2' WHERE to_regclass('public.$2') IS NOT NULL \\gexec"
    if [[ $1 == copy ]]; then
        docker exec -i "$copy" psql -X -q -At -v ON_ERROR_STOP=1 -U check -d check <<<"$sql"
    else
        # shellcheck disable=SC2016 # $POSTGRES_* expand inside the container
        docker compose exec -T postgres sh -c \
            'psql -X -q -At -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<<"$sql"
    fi
}

[[ $(rows copy schema_migrations) -gt 0 ]] || die "the restored database has no migrations"
bad=""
for table in "${TABLES[@]}"; do
    now=$(rows live "$table")
    [[ -n $now ]] || continue   # a table that is no more
    then=$(rows copy "$table")
    echo "  $table: ${then:-no table} restored, $now live"
    # The live one moves on after the dump, so only far too few is wrong. A table a
    # migration made after the dump isn't in it yet, and has few rows itself.
    if (( ${then:-0} * 2 + 10 < now )) || [[ $table == users && $now -gt 0 && ${then:-0} -eq 0 ]]; then
        bad+=" $table"
    fi
done
[[ -z $bad ]] || die "far fewer rows than in the live database:$bad"

touch "$passed"
echo "Passed: the dump restores."
