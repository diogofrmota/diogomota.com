#!/usr/bin/env bash
# Dumps the database to backups/<db>_<YYYYMMDD-HHMMSS>.sql.gz and archives the
# files on the app's data volume: the profile pictures to
# backups/avatars_<YYYYMMDD-HHMMSS>.tar.gz and the recipes' photos to
# backups/recipe-photos_<YYYYMMDD-HHMMSS>.tar.gz; then deletes each kind older
# than 14 days. Run every day by cron as deploy (infra/crontab); by hand:
#   bash /opt/diogomota/infra/backup.sh
# COMPOSE_FILE and BACKUP_DIR override the defaults (e.g. to test against the dev stack).
#
# Exit status, for infra/deploy.sh and infra/restore.sh:
#   0  everything there is was backed up
#   1  no database dump was made
#   2  the dump is there, but the pictures or photos couldn't be archived
set -euo pipefail

RETENTION_DAYS=14

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"

echo "== $(date -Is) backup"
umask 077
mkdir -p "$BACKUP_DIR"

# </dev/null: exec forwards stdin, which a caller (infra/restore.sh) may still need.
db=$(docker compose exec -T postgres printenv POSTGRES_DB </dev/null)
stamp=$(date +%Y%m%d-%H%M%S)
file="$BACKUP_DIR/${db}_$stamp.sql.gz"
tmp="$file.partial"
dumped=false
# Until the dump is in place every failure is a 1, whatever the failing command returned.
# shellcheck disable=SC2329 # called by the trap
finish() {
    local status=$?
    rm -f "$tmp" "$BACKUP_DIR"/*_"$stamp".tar.gz.partial
    if ! $dumped && [[ $status -ne 0 ]]; then status=1; fi
    exit "$status"
}
trap finish EXIT

# Plain SQL without owners or grants, so it loads into any database (infra/restore.sh).
# shellcheck disable=SC2016 # $POSTGRES_* expand inside the container
docker compose exec -T postgres sh -c \
    'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges' </dev/null |
    gzip > "$tmp"
gzip -t "$tmp"
mv "$tmp" "$file"
dumped=true
echo "Wrote $file ($(du -h "$file" | cut -f1))"

# Only prune a category after its verified replacement was installed. Always
# exclude that replacement, even if the host clock or file times are unusual.
prune() {
    local pattern=$1 replacement=$2
    find "$BACKUP_DIR" -maxdepth 1 -type f -name "$pattern" ! -name "$(basename "$replacement")" \
        -mtime +"$RETENTION_DAYS" -print -delete | sed 's/^/Deleted /'
}
prune "${db}_*.sql.gz" "$file"

# A folder of the running app's data volume, as backups/<folder>_<stamp>.tar.gz:
# the profile pictures (app/lib/avatars.ts) and the recipes' photos
# (app/lib/recipe-photos.ts). The app makes each folder when it first writes to
# it, so a running app without one has nothing to back up: a note. Without a
# running app they can't be read: a failure (exit 2, above).
archive() {
    local folder=$1 what=$2
    local out="$BACKUP_DIR/${folder}_$stamp.tar.gz"
    if ! docker compose exec -T app true </dev/null 2>/dev/null; then
        echo "DEGRADED: skipped $what: the app isn't running; retained previous archives."
        return 1
    elif docker compose exec -T app test -d "/app/data/$folder" </dev/null 2>/dev/null; then
        if ! docker compose exec -T app tar -czf - -C /app/data "$folder" </dev/null > "$out.partial" ||
           ! tar -tzf "$out.partial" >/dev/null; then
            echo "FAILED $what: retained previous archives."
            return 1
        fi
        mv "$out.partial" "$out" || return 1
        echo "Wrote $out ($(du -h "$out" | cut -f1))"
        prune "${folder}_*.tar.gz" "$out"
    else
        echo "No $what yet: nothing to archive."
    fi
}
degraded=0
archive avatars "profile pictures" || degraded=2
archive recipe-photos "recipes' photos" || degraded=2
exit "$degraded"
