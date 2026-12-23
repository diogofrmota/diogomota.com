#!/usr/bin/env bash
# Starts an app image as production does (docker-compose.prod.yml, with made-up
# secrets) on an empty database that it migrates itself, and asks it for a few
# pages. deploy.yml runs it on the image it built, before that is pushed anywhere;
# by hand, on a machine with Docker:
#   bash infra/test-image.sh <tag of diogofrmota/diogomota-com>
# Its containers, network and volumes are its own, and gone afterwards.
set -euo pipefail

[[ $# -eq 1 ]] || { echo "usage: bash infra/test-image.sh <tag>" >&2; exit 1; }
export IMAGE_TAG=$1
# Never those of another stack on this machine.
unset COMPOSE_FILE COMPOSE_PROJECT_NAME POSTGRES_USER POSTGRES_PASSWORD POSTGRES_DB POSTGRES_IMAGE

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
work=$(mktemp -d)
compose() {
    docker compose -p "diogomota-image-test-$$" --project-directory "$work" -f "$work/docker-compose.prod.yml" "$@"
}
# shellcheck disable=SC2329 # called by the trap
finish() {
    local status=$?
    if [[ $status -ne 0 ]]; then
        echo "FAILED. What the app logged (made-up data only):"
        compose logs --no-color --tail 50 app || true
    fi
    compose down -v --remove-orphans >/dev/null 2>&1 || true
    rm -rf "$work"
    exit "$status"
}
trap finish EXIT

cp "$ROOT/docker-compose.prod.yml" "$work/"
sed -e 's/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=test/' \
    -e 's/^AUTH_SECRET=.*/AUTH_SECRET=only-for-this-test-only-for-this-test/' \
    "$ROOT/.env.production.example" > "$work/.env"

echo "==> Postgres"
compose up -d --wait --wait-timeout 120 postgres
echo "==> Migrations"
compose run --rm --no-deps -T app npm run migrate
echo "==> The app, until its health check passes"
compose up -d --no-deps --wait --wait-timeout 90 app

echo "==> Pages"
compose exec -T app node --input-type=module - <<'JS'
const get = (path) =>
  fetch(`http://127.0.0.1:3000${path}`, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
let failed = false;
const check = (what, ok) => {
  console.log(`${ok ? "ok    " : "FAILED"}  ${what}`);
  failed ||= !ok;
};

const health = await get("/api/health");
check("the health check answers, with the database", health.status === 200 && (await health.json()).status === "ok");

const front = await get("/");
const html = await front.text();
check("the front page", front.status === 200 && html.includes("</html>"));

const login = await get("/login");
check("the login page, with its form", login.status === 200 && /type="password"/.test(await login.text()));

const tasks = await get("/tasks");
check(
  "a page of an app sends a logged-out visitor to log in first",
  tasks.status === 307 && (tasks.headers.get("location") ?? "").includes("next=%2Ftasks"),
);

// The styles and scripts are files of their own in the image (Dockerfile).
const files = [...new Set(html.match(/\/_next\/static\/[^"'\\ ]+\.(?:css|js)/g) ?? [])];
const answers = await Promise.all(files.map(async (file) => (await get(file)).status));
check(`its ${files.length} styles and scripts`, files.length > 0 && answers.every((status) => status === 200));

process.exit(failed ? 1 : 0);
JS
echo "PASS: $IMAGE_TAG starts and answers."
