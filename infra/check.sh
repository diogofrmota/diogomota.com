#!/usr/bin/env bash
# Checks that the server is well and its backups are being made: one line per
# check, exit 1 if any failed. Reads only. Run every morning by
# .github/workflows/daily-check.yml, whose failure GitHub emails; by hand:
#   bash /opt/diogomota/infra/check.sh
# The workflow's SSH key can run this and nothing else (docs/operations.md, Daily
# check key), so it must take nothing from whoever runs it: no arguments, no input.
# The workflow's log is public: print no names, addresses or log lines here.
set -uo pipefail

MAX_DUMP_AGE_HOURS=26   # infra/crontab makes one every 24
MAX_RESTORE_TEST_DAYS=8   # infra/crontab makes one every 7
MIN_CERT_DAYS=20        # certbot renews 30 days before the end
MAX_DISK_PERCENT=80

ROOT=${APP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}
cd "$ROOT" || exit 1
export COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"

failed=0
ok() { echo "ok      $*"; }
fail() { echo "FAILED  $*"; failed=1; }

# --- Containers ---
for service in postgres app nginx; do
    id=$(docker compose ps -aq "$service" </dev/null 2>/dev/null | head -n 1)
    state=missing
    if [[ -n $id ]]; then
        state=$(docker inspect -f '{{.State.Status}}{{with .State.Health}} {{.Status}}{{end}}' "$id" 2>/dev/null)
    fi
    case $state in
        "running healthy" | running) ok "$service: $state" ;;
        *) fail "$service: ${state:-unknown}" ;;
    esac
done

# --- Backups ---
newest=$(find backups -maxdepth 1 -type f -name '*_????????-??????.sql.gz' -printf '%T@ %p\n' 2>/dev/null |
    sort -n | tail -n 1 | cut -d ' ' -f 2-)
if [[ -z $newest ]]; then
    fail "backup: there is no database dump"
else
    hours=$(( ($(date +%s) - $(stat -c %Y "$newest")) / 3600 ))
    if (( hours <= MAX_DUMP_AGE_HOURS )); then
        ok "backup: the newest dump is $hours h old"
    else
        fail "backup: the newest dump is $hours h old (logs/backup.log)"
    fi
    # pg_dump's last words, so a dump cut short doesn't pass.
    if gzip -dc "$newest" 2>/dev/null | tail -n 10 | grep 'PostgreSQL database dump complete' >/dev/null; then
        ok "backup: the newest dump is complete"
    else
        fail "backup: the newest dump is damaged or cut short"
    fi
fi
# The last run cron made, from its "== <time> backup" line on.
if [[ -f logs/backup.log ]]; then
    if awk '/^== /{ bad = 0 } /DEGRADED|FAILED|ERROR/{ bad = 1 } END { exit bad }' logs/backup.log; then
        ok "backup: the last nightly run had no problem"
    else
        fail "backup: the last nightly run left something out (logs/backup.log)"
    fi
fi
# infra/check-backup.sh leaves this file when a restored dump was fine, and takes it
# away when it starts, so a run that failed or never ended leaves none.
if [[ ! -f logs/check-backup.ok ]]; then
    fail "backup: the last test restore failed, or there was none (logs/check-backup.log)"
else
    days=$(( ($(date +%s) - $(stat -c %Y logs/check-backup.ok)) / 86400 ))
    if (( days <= MAX_RESTORE_TEST_DAYS )); then
        ok "backup: a dump was test restored $days day(s) ago"
    else
        fail "backup: the last test restore was $days days ago (logs/check-backup.log)"
    fi
fi
if crontab -l 2>/dev/null | cmp -s - infra/crontab; then
    ok "cron: infra/crontab is installed"
else
    fail "cron: the installed crontab isn't infra/crontab"
fi

# --- Certificate, as nginx serves it ---
if openssl s_client -connect 127.0.0.1:443 -servername diogomota.com </dev/null 2>/dev/null |
    openssl x509 -noout -checkend $(( MIN_CERT_DAYS * 86400 )) >/dev/null 2>&1; then
    ok "certificate: more than $MIN_CERT_DAYS days left"
else
    fail "certificate: fewer than $MIN_CERT_DAYS days left, or none served (logs/renew-cert.log)"
fi

# --- Disk ---
used=$(df --output=pcent . | tail -n 1 | tr -dc 0-9)
if (( ${used:-100} < MAX_DISK_PERCENT )); then
    ok "disk: $used% used"
else
    fail "disk: ${used:-?}% used"
fi

exit "$failed"
