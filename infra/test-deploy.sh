#!/usr/bin/env bash
# deploy.sh's paths, and save-app-log.sh's, against a stub of docker that notes its
# calls. Runs only inside a disposable test container; no real Docker access.
set -euo pipefail
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
mkdir -p "$fixture/bin"
export CALLS="$fixture/calls" STATE="$fixture/state" FAILS=""

# What fails is named in FAILS, a space-separated list. An image's id is what its
# file in $STATE holds; a pull of nginx or postgres brings "new".
cat > "$fixture/bin/docker" <<'STUB'
#!/usr/bin/env bash
set -euo pipefail
fails() { [[ " $FAILS " == *" $1 "* ]]; }
id() { cat "$STATE/${1//[:\/]/_}"; }
note() { echo "$*" >> "$CALLS"; }
case "$*" in
  'compose pull app') note "pull app $IMAGE_TAG"; ! fails pull-app ;;
  'compose pull '*) note "pull $3"; ! fails pull-base || exit 1; echo new > "$STATE/$3_1" ;;
  'compose config '*) printf 'services:\n  %s:\n    image: %s:1\n' "$3" "$3" ;;
  'compose ps -aq '*) fails new-server || echo "$4-container" ;;
  'inspect -f {{.Image}} '*) echo old ;;
  'image inspect -f'*) id "$5" ;;
  'image inspect diogofrmota/'*) ! fails no-local-image ;;
  'tag old '*) echo old > "$STATE/${3//[:\/]/_}" ;;
  'tag '*) id "$2" > "$STATE/${3//[:\/]/_}" ;;
  'image rm '*) note "rm $3" ;;
  'image ls '*) printf '4\taaaaaaa\n3\tbbbbbbb\n2\tccccccc\n1\tddddddd\n' ;;
  'compose run --rm --no-deps -T nginx '*)
    note "test nginx $(id nginx_1)"
    ! fails config || exit 1
    ! fails nginx-image-config || [[ $(id nginx_1) == old ]] ;;
  'compose up -d --wait --wait-timeout 120 --no-recreate postgres') note 'start postgres' ;;
  'compose up -d --wait --wait-timeout 120 postgres')
    note "up postgres $(id postgres_1)"
    ! fails postgres-image || [[ $(id postgres_1) == old ]] ;;
  'compose up -d --no-deps nginx')
    note "up nginx $(id nginx_1)"
    ! fails nginx-image || [[ $(id nginx_1) == old ]] ;;
  'compose exec -T nginx '*) ;;
  *printenv*) echo db ;;
  *pg_dump*) note dump; ! fails dump || exit 1; echo '-- dump' ;;
  *'app true') ! fails app-down ;;
  *'test -d'*) exit 1 ;;
  'compose run --rm -T app npm run migrate') note "migrate $IMAGE_TAG"; ! fails migrate ;;
  'compose logs '*) printf '%s hello\n%s Error: x\n    at y\n' 2099-01-01T00:00:00.000000001Z 2099-01-01T00:00:00.000000002Z ;;
  'compose up -d --wait --wait-timeout 90 app') note "up app $IMAGE_TAG"; ! fails "$IMAGE_TAG" ;;
  'compose ps '*) ;;
  *) echo "Unexpected Docker call: $*" >&2; exit 97 ;;
esac
STUB
# shellcheck disable=SC2016 # expands in the stub
printf '#!/usr/bin/env bash\necho "crontab $*" >> "$CALLS"\n[[ " $FAILS " != *" crontab "* ]]\n' > "$fixture/bin/crontab"
printf '#!/usr/bin/env bash\n' > "$fixture/bin/sleep"
chmod +x "$fixture/bin/"*
export PATH="$fixture/bin:$PATH"

# run <name> <IMAGE_TAG line of .env> <what fails> <expected status> <expected IMAGE_TAG> <expected calls>
run() {
    local root="$fixture/root" status=0 calls
    rm -rf "$root" "$STATE" "$CALLS"
    mkdir -p "$root" "$STATE"
    cp -R /repo/infra "$root/infra"
    printf 'OTHER=kept\n%s\n' "$2" > "$root/.env"
    echo old > "$STATE/nginx_1"; echo old > "$STATE/postgres_1"
    FAILS=$3 bash "$root/infra/deploy.sh" aaaaaaa > "$fixture/output" 2>&1 || status=$?
    calls=$(paste -sd ';' "$CALLS")
    if [[ "$status $(sed -n 's/^IMAGE_TAG=//p' "$root/.env")" != "$4 $5" || $calls != "$6" ]] || ! grep -qx OTHER=kept "$root/.env"; then
        printf 'FAIL: %s\n  status %s, %s\n  got      %s\n  expected %s\n' "$1" "$status" "$(grep IMAGE_TAG "$root/.env")" "$calls" "$6" >&2
        cat "$fixture/output" >&2
        exit 1
    fi
    echo "ok: $1"
}
says() { grep -q -- "$1" "$fixture/output" || { echo "FAIL: the output doesn't say: $1" >&2; cat "$fixture/output" >&2; exit 1; }; }

pulls='pull app aaaaaaa;pull nginx;pull postgres'
same='pull app aaaaaaa;pull nginx;pull postgres;test nginx old;start postgres;dump;up postgres old;up nginx old;rm postgres:before-deploy;rm nginx:before-deploy;crontab infra/crontab'
base="$pulls;test nginx new;start postgres;dump;up postgres new;up nginx new;rm postgres:before-deploy;rm nginx:before-deploy;crontab infra/crontab"
cleanup='rm diogofrmota/diogomota-com:ddddddd'

run 'a deploy' IMAGE_TAG=bbbbbbb '' 0 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa;$cleanup"
[[ $(stat -c %a "$fixture/root/logs/app.log") == 600 && $(wc -l < "$fixture/root/logs/app.log") == 2 ]]
run 'unhealthy: back to the previous version' IMAGE_TAG=bbbbbbb aaaaaaa 1 bbbbbbb "$base;migrate aaaaaaa;up app aaaaaaa;up app bbbbbbb"
says 'bbbbbbb is running again'
run 'unhealthy, and the previous version too' IMAGE_TAG=bbbbbbb 'aaaaaaa bbbbbbb' 1 bbbbbbb "$base;migrate aaaaaaa;up app aaaaaaa;up app bbbbbbb"
says 'the site is down'
run 'unhealthy, no previous version' IMAGE_TAG=latest aaaaaaa 1 latest "$base;migrate aaaaaaa;up app aaaaaaa"
says 'no previous version'
run 'unhealthy, the same tag again' IMAGE_TAG=aaaaaaa aaaaaaa 1 aaaaaaa "$base;migrate aaaaaaa;up app aaaaaaa"
run 'a new server' OLD=1 'new-server app-down' 0 aaaaaaa "$pulls;test nginx new;start postgres;dump;up postgres new;up nginx new;crontab infra/crontab;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'the app image cannot be pulled' IMAGE_TAG=bbbbbbb 'pull-app no-local-image' 1 bbbbbbb 'pull app aaaaaaa'
run 'a rollback without Docker Hub' IMAGE_TAG=bbbbbbb 'pull-app pull-base' 0 aaaaaaa "$same;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'nginx and Postgres cannot be pulled' IMAGE_TAG=bbbbbbb pull-base 0 aaaaaaa "$same;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'a broken nginx config' IMAGE_TAG=bbbbbbb config 1 bbbbbbb "$pulls;test nginx new;test nginx old"
run 'the new nginx refuses the config' IMAGE_TAG=bbbbbbb nginx-image-config 0 aaaaaaa "$pulls;test nginx new;test nginx old;start postgres;dump;up postgres new;up nginx old;rm postgres:before-deploy;rm nginx:before-deploy;crontab infra/crontab;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'the new images do not start' IMAGE_TAG=bbbbbbb 'postgres-image nginx-image' 0 aaaaaaa "$pulls;test nginx new;start postgres;dump;up postgres new;up postgres old;up nginx new;up nginx old;rm postgres:before-deploy;rm nginx:before-deploy;crontab infra/crontab;migrate aaaaaaa;up app aaaaaaa;$cleanup"
run 'no dump, no deploy' IMAGE_TAG=bbbbbbb dump 1 bbbbbbb "$pulls;test nginx new;start postgres;dump"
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
