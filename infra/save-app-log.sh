#!/usr/bin/env bash
# Adds what the app has logged since the last run to logs/app.log. A container's
# own log goes with it, and every deploy replaces the app's container, so without
# this an error could only be looked up until the next deploy. Run by
# infra/deploy.sh before it replaces the app, and every night by cron
# (infra/crontab); by hand:
#   bash /opt/diogomota/infra/save-app-log.sh
#
# Only deploy can read it (mode 600): an error can quote what a request was about,
# an email address say. So lines are kept no longer than the backups are, 14 days
# (what /privacy says of those), and the file no larger than MAX_BYTES.
set -euo pipefail

KEEP_DAYS=14
MAX_BYTES=1000000

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
cd "$ROOT"
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
export LC_ALL=C   # timestamps compare and sort byte by byte

umask 077
mkdir -p logs
log=logs/app.log
new=$log.$$
trap 'rm -f "$new"' EXIT
touch "$log"
chmod 600 "$log"

# Every line starts with its time, 2026-12-22T22:53:11.627453974Z: UTC and always
# as long, so they compare as text. Anything else is docker compose's own message.
last=$(tail -n 1 "$log" | cut -d ' ' -f 1)
cutoff=$(date -u -d "$KEEP_DAYS days ago" +%Y-%m-%dT%H:%M:%S)
{
    cat "$log"
    # Without a container yet there is nothing to add.
    { docker compose logs --no-color --no-log-prefix --timestamps app </dev/null 2>&1 || true; } |
        awk -v last="$last" '$1 ~ /^20[0-9][0-9]-.*T.*Z$/ && $1 "" > last ""' | sort -s -k 1,1
} | tail -c "$MAX_BYTES" | awk -v cutoff="$cutoff" '$1 ~ /^20[0-9][0-9]-.*T.*Z$/ && $1 "" >= cutoff ""' > "$new"
mv "$new" "$log"
