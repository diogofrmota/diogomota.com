#!/usr/bin/env bash
# Runs only inside a disposable test container; no real Docker/backup access.
set -euo pipefail
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture/bin" "$fixture/media/avatars" "$fixture/media/recipe-photos"
echo photo > "$fixture/media/avatars/a.webp"
echo photo > "$fixture/media/recipe-photos/a.webp"
export FIXTURE_MEDIA="$fixture/media"
cat > "$fixture/bin/docker" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
case "$*" in
  *printenv*) echo disposable ;;
  # 2, as backup.sh's own "only the media failed": it must not pass for that.
  *pg_dump*) [[ ${BACKUP_MODE} != nodump ]] || exit 2; echo '-- safe synthetic dump' ;;
  *'app true') [[ ${BACKUP_MODE} != down ]] ;;
  *'test -d'*recipe-photos) [[ ${BACKUP_MODE} != nophotos ]] ;;
  *'test -d'*) ;;
  *'tar -czf'*)
    [[ ${BACKUP_MODE} != fail ]] || exit 1
    tar -czf - -C "$FIXTURE_MEDIA" "${@: -1}" ;;
  *) echo "Unexpected Docker call: $*" >&2; exit 1 ;;
esac
STUB
chmod +x "$fixture/bin/docker"
export PATH="$fixture/bin:$PATH"

# is <expected> <what>: compares with the third argument.
is() { [[ $1 == "$3" ]] || { echo "FAIL ($BACKUP_MODE): $2 is $3, expected $1" >&2; exit 1; }; }
count() { find "$BACKUP_DIR" -name "$1" | wc -l; }

for mode in down fail nodump nophotos success; do
    export BACKUP_MODE="$mode" BACKUP_DIR="$fixture/$mode"
    mkdir -p "$BACKUP_DIR"
    for category in disposable avatars recipe-photos; do
        suffix=tar.gz; [[ $category != disposable ]] || suffix=sql.gz
        echo old > "$BACKUP_DIR/${category}_old.$suffix"
        touch -d '30 days ago' "$BACKUP_DIR/${category}_old.$suffix"
    done
    status=0
    bash /repo/infra/backup.sh || status=$?
    # exit status; then old and new files of the dump, the pictures, the photos
    case $mode in
        down | fail) expected="2 01 10 10" ;;
        nodump) expected="1 10 10 10" ;;
        nophotos) expected="0 01 01 10" ;;
        success) expected="0 01 01 01" ;;
    esac
    got=$status
    for category in disposable avatars recipe-photos; do
        got+=" $(count "${category}_old.*")$(count "${category}_2*.gz")"
    done
    is "$expected" "exit status and files" "$got"
    is 0 "partial files" "$(count '*.partial')"
    for archive in "$BACKUP_DIR"/*_2*.tar.gz; do [[ ! -e $archive ]] || tar -tzf "$archive" >/dev/null; done
done
# check-backup.sh: only a dump that loads and has the rows leaves logs/check-backup.ok.
cat > "$fixture/bin/docker" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
case "$*" in
  'ps -aq --filter label=diogomota.check-backup') [[ ! -f $FIXTURE_RUNNING ]] || echo copy ;;
  'rm -f -v copy') rm "$FIXTURE_RUNNING" ;;
  'compose ps -q postgres') echo live ;;
  'inspect -f {{.Image}} live') echo image ;;
  'run -d --label diogomota.check-backup --network none '*' image') touch "$FIXTURE_RUNNING"; echo copy ;;
  *pg_isready*) ;;
  'exec -i copy psql '*--single-transaction*) cat >/dev/null; [[ $BACKUP_MODE != broken ]] ;;
  'exec -i copy psql '*)
    sql=$(cat)
    case "$BACKUP_MODE $sql" in
      *schema_migrations*) echo 40 ;;
      'nousers '*' users'*) echo 0 ;;
      'few '*' tasks'*) echo 30 ;;
      *' books'*) ;;   # not in the dump yet
      *) echo 60 ;;
    esac ;;
  'compose exec -T postgres sh -c '*)
    case "$(cat)" in *' users'*) echo 8 ;; *' books'*) echo 3 ;; *' recipes'*) ;; *) echo 100 ;; esac ;;
  *) echo "Unexpected Docker call: $*" >&2; exit 97 ;;
esac
STUB
cp -R /repo/infra "$fixture/infra"
export FIXTURE_RUNNING="$fixture/running"
for mode in good broken few nousers nodump; do
    export BACKUP_MODE="$mode" BACKUP_DIR="$fixture/check-$mode"
    mkdir -p "$BACKUP_DIR" "$fixture/logs"
    [[ $mode == nodump ]] || echo '-- dump' | gzip > "$BACKUP_DIR/db_20261102-030000.sql.gz"
    touch "$fixture/logs/check-backup.ok" "$FIXTURE_RUNNING"   # the last run's, and one that was killed
    status=0
    bash "$fixture/infra/check-backup.sh" > "$fixture/output" 2>&1 || status=$?
    [[ $mode == good ]] && expected='0 passed' || expected='1 '
    is "$expected" "the test restore" "$status $([[ ! -f $fixture/logs/check-backup.ok ]] || echo passed)"
    is "" "a Postgres left running" "$([[ ! -f $FIXTURE_RUNNING ]] || echo running)"
done

echo 'PASS: the exit status tells a missing dump from missing media; only what was backed up again is pruned.'
