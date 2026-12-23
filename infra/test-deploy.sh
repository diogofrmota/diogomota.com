#!/usr/bin/env bash
# deploy.sh's paths, and save-app-log.sh's, against a stub of docker that notes its
# calls. Runs only inside a disposable test container; no real Docker access.
set -euo pipefail
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture/bin"
export CALLS="$fixture/calls" STATE="$fixture/state" FAILS=""
# The migrations the database has.
export APPLIED="001_first.sql 002_contract.sql 003_older.sql"

# What fails is named in FAILS, a space-separated list. An image's id is what its
# file in $STATE holds; a pull of nginx brings "new". ddddddd is an older version
# of the app than the rest.
cat > "$fixture/bin/docker" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
fails() { [[ " $FAILS " == *" $1 "* ]]; }
note() { echo "$*" >> "$CALLS"; }
nginx=${NGINX_IMAGE:-nginx:1}
file() { echo "$STATE/${1//[:\/]/_}"; }
case "$*" in
  'compose pull app') note "pull app $IMAGE_TAG"; ! fails pull-app ;;
  'compose pull nginx') note 'pull nginx'; ! fails pull-nginx || exit 1; echo new > "$(file nginx:1)" ;;
  'compose config '*) printf 'services:\n  %s:\n    image: %s:1\n' "$3" "$3" ;;
  'compose ps -aq '*) fails new-server || echo "$4-container" ;;
  'start postgres-container') note 'start postgres' ;;
  'inspect -f {{.Config.Image}} '*) if fails old-postgres; then echo postgres:0; else echo postgres:1; fi ;;
  'inspect -f {{.State.Health.Status}} '*) if fails postgres; then echo unhealthy; else echo healthy; fi ;;
  'inspect -f {{.Image}} '*) echo old ;;
  'image inspect -f {{range'*)
    case $5 in *:ddddddd) echo APP_VERSION=v1.9.10 ;; *:eeeeeee) echo APP_VERSION=dev ;; *) echo APP_VERSION=v2.0.29 ;; esac ;;
  'image inspect -f {{.Id}} '*) cat "$(file "$5")" ;;
  'image inspect diogofrmota/'*) ! fails no-local-image ;;
  'image inspect nginx:1') [[ -f $(file nginx:1) ]] ;;
  'tag old nginx:before-deploy') echo old > "$(file "$3")" ;;
  'image rm '*) note "rm $3" ;;
  'image ls '*) printf '4\taaaaaaa\n3\tbbbbbbb\n2\tccccccc\n1\tddddddd\n' ;;
  'compose run --rm --no-deps -T nginx '*)
    note "test nginx $(cat "$(file "$nginx")")"
    ! fails config || exit 1
    ! fails nginx-image-config || [[ $(cat "$(file "$nginx")") == old ]] ;;
  'compose up -d --wait --wait-timeout 120 --no-recreate postgres') note 'create postgres' ;;
  'compose up -d --no-deps nginx')
    note "up nginx $(cat "$(file "$nginx")")"
    ! fails nginx-image || [[ $(cat "$(file "$nginx")") == old ]] ;;
  'compose exec -T nginx '*) ;;
  *printenv*) echo db ;;
  *pg_dump*) note dump; ! fails dump || exit 1; echo '-- dump' ;;
  *'psql '*) ! fails psql || exit 1; fails new-server || printf '%s\n' $APPLIED ;;
  *'app true') ! fails app-down ;;
  *'test -d'*) exit 1 ;;
  'compose run --rm --no-deps -T app npm run migrate') note "migrate $IMAGE_TAG"; ! fails migrate ;;
  'compose logs '*) printf '%s hello\n%s Error: x\n    at y\n' 2099-01-01T00:00:00.000000001Z 2099-01-01T00:00:00.000000002Z ;;
  'compose up -d --no-deps --wait --wait-timeout 90 app') note "up app $IMAGE_TAG"; ! fails "$IMAGE_TAG" ;;
  'compose ps '*) ;;
  *) echo "Unexpected Docker call: $*" >&2; exit 97 ;;
esac
STUB
# shellcheck disable=SC2016 # expands in the stub
printf '#!/usr/bin/env bash\necho "crontab $*" >> "$CALLS"\n[[ " $FAILS " != *" crontab "* ]]\n' > "$fixture/bin/crontab"
printf '#!/usr/bin/env bash\n' > "$fixture/bin/sleep"
chmod +x "$fixture/bin/"*
export PATH="$fixture/bin:$PATH"

# run <name> <IMAGE_TAG line of .env> <what fails> <expected status> <expected IMAGE_TAG> <expected calls> [tag]
run() {
    local root="$fixture/root" status=0 calls
    rm -rf "$root" "$STATE" "$CALLS"
    mkdir -p "$root" "$STATE"
    cp -R /repo/infra "$root/infra"
    printf 'OTHER=kept\n%s\n' "$2" > "$root/.env"
    mkdir -p "$root/db/migrations"
    printf -- '-- unread since v9.9.9, says no contract\nSELECT 1;\n' > "$root/db/migrations/001_first.sql"
    # The words may wrap.
    printf -- '-- contract: a.b, unread\n-- since v2.0.11, and c, unread since v1.2.0\n' > "$root/db/migrations/002_contract.sql"
    printf -- '-- contract: d.e, unread since v2.0.9\n' > "$root/db/migrations/003_older.sql"
    printf -- '-- contract: f.g, unread since v2.0.30\n' > "$root/db/migrations/004_not_applied.sql"
    # Its own test is test-backup.sh.
    # shellcheck disable=SC2016 # expands in the stub
    printf '#!/usr/bin/env bash\necho check-backup >> "$CALLS"\n' > "$root/infra/check-backup.sh"
    [[ " $3 " == *' first-check '* ]] || { mkdir "$root/logs"; touch "$root/logs/check-backup.ok"; }
    FAILS=$3 bash "$root/infra/deploy.sh" "${7:-aaaaaaa}" > "$fixture/output" 2>&1 || status=$?
    calls=$(paste -sd ';' "$CALLS")
    if [[ "$status $(sed -n 's/^IMAGE_TAG=//p' "$root/.env")" != "$4 $5" || $calls != "$6" ]] || ! grep -qx OTHER=kept "$root/.env"; then
        printf 'FAIL: %s\n  status %s, %s\n  got      %s\n  expected %s\n' "$1" "$status" "$(grep IMAGE_TAG "$root/.env")" "$calls" "$6" >&2
        cat "$fixture/output" >&2
        exit 1
    fi
    echo "ok: $1"
}
says() { grep -q -- "$1" "$fixture/output" || { echo "FAIL: the output doesn't say: $1" >&2; cat "$fixture/output" >&2; exit 1; }; }

start='pull app aaaaaaa;start postgres;pull nginx'
end='rm nginx:before-deploy;crontab infra/crontab'
base="$start;test nginx new;dump;up nginx new;$end"
cleanup='rm diogofrmota/diogomota-com:ddddddd'

run 'a deploy' IMAGE_TAG=bbbbbbb '' 0 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa;$cleanup"
[[ $(stat -c %a "$fixture/root/logs/app.log") == 600 && $(wc -l < "$fixture/root/logs/app.log") == 2 ]]
says 'the database needs v2.0.11 or newer'
if grep WARNING "$fixture/output"; then echo 'FAIL: a deploy with nothing wrong warns' >&2; exit 1; fi
run 'the first deploy test restores a dump' IMAGE_TAG=bbbbbbb first-check 0 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa;$cleanup;check-backup"
run 'unhealthy: back to the previous version' IMAGE_TAG=bbbbbbb aaaaaaa 1 bbbbbbb "$base;migrate aaaaaaa;up app aaaaaaa;up app bbbbbbb"
says 'bbbbbbb is running again'
run 'unhealthy, and the previous version too' IMAGE_TAG=bbbbbbb 'aaaaaaa bbbbbbb' 1 bbbbbbb "$base;migrate aaaaaaa;up app aaaaaaa;up app bbbbbbb"
says 'the site is down'
run 'unhealthy, no previous version' IMAGE_TAG=latest aaaaaaa 1 latest "$base;migrate aaaaaaa;up app aaaaaaa"
says 'no previous version'
run 'unhealthy, the same tag again' IMAGE_TAG=aaaaaaa aaaaaaa 1 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa"
run 'a new server' OLD=1 'new-server app-down' 0 aaaaaaa "pull app aaaaaaa;create postgres;pull nginx;test nginx new;dump;up nginx new;$end;migrate aaaaaaa;up app aaaaaaa;$cleanup"

# Postgres: never made again, and which versions it can run.
run 'another Postgres image is only mentioned' IMAGE_TAG=bbbbbbb old-postgres 0 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa;$cleanup"
says 'Postgres stays on postgres:0'
run 'Postgres is not healthy' IMAGE_TAG=bbbbbbb postgres 1 bbbbbbb 'pull app aaaaaaa;start postgres'
run 'a rollback to a version too old for the database' IMAGE_TAG=bbbbbbb '' 1 bbbbbbb 'pull app ddddddd;start postgres' ddddddd
says 'ddddddd is v1.9.10, too old for the database: it needs v2.0.11 or newer'
run 'a rollback to an image without a version' IMAGE_TAG=bbbbbbb '' 1 bbbbbbb 'pull app eeeeeee;start postgres' eeeeeee
run 'the migrations cannot be read' IMAGE_TAG=bbbbbbb psql 1 bbbbbbb 'pull app aaaaaaa;start postgres'
APPLIED='001_first.sql' run 'the same rollback after an older dump was restored' IMAGE_TAG=bbbbbbb '' 0 ddddddd "${base/aaaaaaa/ddddddd};migrate ddddddd;up app ddddddd;rm diogofrmota/diogomota-com:ccccccc" ddddddd

run 'the app image cannot be pulled' IMAGE_TAG=bbbbbbb 'pull-app no-local-image' 1 bbbbbbb 'pull app aaaaaaa'
stays="$start;test nginx old;dump;up nginx old;crontab infra/crontab;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'a rollback without Docker Hub' IMAGE_TAG=bbbbbbb 'pull-app pull-nginx' 0 aaaaaaa "$stays"
run 'nginx cannot be pulled' IMAGE_TAG=bbbbbbb pull-nginx 0 aaaaaaa "$stays"
run 'a broken nginx config' IMAGE_TAG=bbbbbbb config 1 bbbbbbb "$start;test nginx new;test nginx old"
run 'the new nginx refuses the config' IMAGE_TAG=bbbbbbb nginx-image-config 0 aaaaaaa "$start;test nginx new;test nginx old;dump;up nginx old;crontab infra/crontab;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'the new nginx does not start' IMAGE_TAG=bbbbbbb nginx-image 0 aaaaaaa "$start;test nginx new;dump;up nginx new;up nginx old;crontab infra/crontab;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'no dump, no deploy' IMAGE_TAG=bbbbbbb dump 1 bbbbbbb "$start;test nginx new;dump"
run 'the app was down' IMAGE_TAG=bbbbbbb app-down 0 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'the crontab is refused' IMAGE_TAG=bbbbbbb crontab 0 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa;$cleanup"
says 'crontab was not installed'
run 'a migration fails: the running app stays' IMAGE_TAG=bbbbbbb migrate 1 bbbbbbb "$base;migrate aaaaaaa"

# The app's log: nothing twice, nothing older than 14 days, no more than its cap.
cd "$fixture/root"
mkdir -p logs
{ echo '2020-01-01T00:00:00.000000000Z old'; echo "$(date -u +%Y-%m-%dT%H:%M:%S).000000000Z recent"; } > logs/app.log
chmod 644 logs/app.log
bash infra/save-app-log.sh; bash infra/save-app-log.sh
[[ $(cut -d ' ' -f 2 logs/app.log | paste -sd ' ') == 'recent hello Error:' && $(stat -c %a logs/app.log) == 600 ]] ||
    { echo 'FAIL: save-app-log.sh' >&2; cat logs/app.log >&2; exit 1; }
sed -i 's/^MAX_BYTES=.*/MAX_BYTES=100/' infra/save-app-log.sh
bash infra/save-app-log.sh
[[ $(wc -l < logs/app.log) == 2 ]] || { echo 'FAIL: the cap' >&2; cat logs/app.log >&2; exit 1; }
echo 'ok: the saved log'
echo 'PASS: a deploy that fails leaves or brings back a version that works.'
