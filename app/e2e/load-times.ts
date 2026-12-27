import net from "node:net";
import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { expect, newUser, signUp, test } from "./fixtures";
import { withDatabase } from "./db";
import { userId } from "./shows";

// How long the apps take to load, as a phone far from the server sees it. Not a
// test: `npm run load-times` prints the numbers, on a production build. The
// server is this computer, so what it lacks is put back: a proxy between the
// browser and the server adds the way there and back (the service worker's
// requests too, which the browser's own throttling leaves out), and the
// browser runs four times slower, about an ordinary phone.
//
// - first: nothing kept on the device yet.
// - again: the app opened again, with what the device keeps.
// - tap: from home or another tab, by its link.
//
// Each until something of the account's own is on screen (`shows`), not only the frame.

const roundTrip = Number(process.env.LOAD_ROUND_TRIP) || 60;
const bytesPerMs = 2500; // 20 Mbit/s.
const runs = Number(process.env.LOAD_RUNS) || 5;
const serverPort = 3110; // playwright.config.ts

test.use({ serviceWorkers: "allow", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

/** Port 3100, with the distance. A new connection costs two round trips more (TCP's and TLS's). */
function distance() {
  let free = 0; // When the line down is next free.
  const server = net.createServer((client: net.Socket) => {
    const upstream = net.connect(serverPort, "127.0.0.1");
    const open = performance.now() + 2 * roundTrip;
    // In order, whatever the timers do: each piece waits for its time, then for the one before it.
    const pass = (from: net.Socket, to: net.Socket, at: (bytes: number) => number) => {
      let last = Promise.resolve();
      const later = (bytes: number, act: () => void) => {
        const wait = new Promise((resolve) => setTimeout(resolve, at(bytes) - performance.now()));
        last = last.then(() => wait).then(act);
      };
      from.on("data", (data) => later(data.length, () => void (to.writable && to.write(data))));
      from.on("close", () => later(0, () => void to.destroySoon()));
      from.on("error", () => {});
    };
    pass(client, upstream, () => Math.max(open, performance.now() + roundTrip / 2));
    pass(upstream, client, (bytes) => {
      free = Math.max(free, performance.now()) + bytes / bytesPerMs;
      return free + roundTrip / 2;
    });
  });
  return new Promise<net.Server>((resolve) => server.listen(3100, () => resolve(server)));
}

/** About a year of an account in use: a group of its own, with its things in every app. */
async function fill(id: string) {
  const exercises = Array.from({ length: 6 }, (_, i) => ({
    id: randomUUID(),
    name: `Exercise ${i}`,
    sets: Array.from({ length: 4 }, () => ({ reps: 10, weightKg: 50, done: true })),
  }));
  await withDatabase(async (db) => {
    const space = (await db.query("SELECT space_id FROM users WHERE id = $1", [id])).rows[0].space_id;
    expect(space).toBeTruthy();
    await db.query("UPDATE users SET health_consent_at = now() WHERE id = $1", [id]);
    await db.query(
      "INSERT INTO events (space_id, title, starts_at, ends_at, is_group) SELECT $1, 'Measured event ' || n, date_trunc('hour', now()) + (n || ' hours')::interval * 20, date_trunc('hour', now()) + (n || ' hours')::interval * 20 + interval '1 hour', true FROM generate_series(-200, 100) n",
      [space],
    );
    const lists = await db.query(
      "INSERT INTO task_lists (space_id, name, position) SELECT $1, 'List ' || n, n FROM generate_series(1, 5) n RETURNING id",
      [space],
    );
    for (const { id: list } of lists.rows)
      await db.query(
        "INSERT INTO tasks (list_id, title, due_date, position, is_complete) SELECT $1, 'Measured task ' || n, CURRENT_DATE + n - 3, n, n > 25 FROM generate_series(1, 40) n",
        [list],
      );
    await db.query(
      "INSERT INTO recipes (user_id, space_id, title, ingredients, steps, notes) SELECT $1, $2, 'Measured recipe ' || n, array_fill(repeat('ingredient ', 3), ARRAY[10]), array_fill(repeat('cooking step ', 8), ARRAY[6]), 'Notes' FROM generate_series(1, 60) n",
      [id, space],
    );
    await db.query(
      "WITH made AS (INSERT INTO shows (tmdb_id, type, title, poster_url, year, overview, runtime, episode_runtime, episodes_per_season, genres, upcoming_episodes) SELECT 7000000 + n, CASE WHEN n % 2 = 0 THEN 'tv' ELSE 'movie' END, 'Measured title ' || n, '/' || n || '.jpg', 2000 + n % 25, repeat('overview ', 30), 100, 45, ARRAY[10, 10, 10], ARRAY['Drama'], '[]' FROM generate_series(1, 120) n RETURNING id, type, tmdb_id) INSERT INTO user_shows (user_id, show_id, status, current_season, current_episode) SELECT $1, id, (ARRAY['watching', 'planned', 'planned', 'planned'])[1 + tmdb_id % 4], CASE WHEN type = 'tv' THEN 1 END, CASE WHEN type = 'tv' THEN 1 END FROM made",
      [id],
    );
    await db.query(
      "INSERT INTO books (user_id, title, author, total_pages, pages_read, shelf) SELECT $1, 'Measured book ' || n, 'Author', 300, CASE WHEN n % 5 = 0 THEN 40 ELSE 0 END, CASE WHEN n % 5 = 0 THEN 'currently-reading' ELSE 'want-to-read' END FROM generate_series(1, 60) n",
      [id],
    );
    await db.query(
      "INSERT INTO fitness_days (user_id, date, steps, water_ml, weight_kg) SELECT $1, CURRENT_DATE - n, 8000, 2000, 70 FROM generate_series(0, 364) n",
      [id],
    );
    await db.query(
      "INSERT INTO fitness_workouts (user_id, date, name, exercises, notes) SELECT $1, CURRENT_DATE - (n * 7 / 3), 'Training', $2, 'Notes' FROM generate_series(0, 155) n",
      [id, JSON.stringify(exercises)],
    );
    await db.query(
      "INSERT INTO fitness_runs (user_id, date, distance_m, duration_s) SELECT $1, CURRENT_DATE - (n * 7 / 2), 5000, 1500 FROM generate_series(0, 103) n",
      [id],
    );
    await db.query("ANALYZE");
  });
}

/** Each page, and an element only the account's own data draws. */
const pages = {
  "/": "//a[starts-with(@aria-label, 'Planner') or .//*[text()='Planner']]",
  "/calendar": "//main//*[contains(text(), 'Measured event')]",
  "/tasks": "//main//*[contains(text(), 'Measured task')]",
  "/recipes": "//main//*[contains(text(), 'Measured recipe')]",
  "/movies": "//main//*[contains(text(), 'Measured title')]",
  "/shows": "//main//*[contains(text(), 'Measured title')]",
  "/books": "//main//*[contains(text(), 'Measured book')]",
  "/fitness": "//main//*[text()='8,000' or @value='8000' or contains(text(), '8,000')]",
} as const;
type Route = keyof typeof pages;

/** In every page: `shownAt(path)`, once its element is there and drawn, from `from` (a load, or the tap). */
async function watch(context: BrowserContext) {
  await context.addInitScript(() => {
    const at = { tap: 0 };
    addEventListener("click", () => (at.tap = performance.now()), { capture: true });
    Object.assign(window, {
      shownAt: (xpath: string, path: string) =>
        new Promise<{ ms: number; tap: number }>((resolve) => {
          const look = () => {
            const found = document.evaluate(xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE);
            const there = Array.from({ length: found.snapshotLength }, (_, i) => found.snapshotItem(i) as HTMLElement);
            if (location.pathname === path && there.some((element) => element.getClientRects().length > 0))
              resolve({ ms: performance.now(), tap: at.tap });
            else requestAnimationFrame(look);
          };
          look();
        }),
    });
  });
}
type Watching = Window & { shownAt: (xpath: string, path: string) => Promise<{ ms: number; tap: number }> };
const shown = (page: Page, route: Route) =>
  page.evaluate(([xpath, path]) => (window as unknown as Watching).shownAt(xpath, path), [
    pages[route],
    route,
  ] as const);

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function slow(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

/** A page loaded: its first byte, first paint, own data, and what came over the network for it. */
async function load(page: Page, route: Route) {
  await page.goto(route, { waitUntil: "commit" });
  const { ms } = await shown(page, route);
  return page.evaluate((ms) => {
    const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    const files = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const kb = (match: RegExp) =>
      files.filter(({ name }) => match.test(name)).reduce((sum, { encodedBodySize }) => sum + encodedBodySize, 0) /
      1024;
    return {
      firstByte: navigation.responseStart,
      firstPaint: performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? NaN,
      data: ms,
      js: kb(/\.js/),
      css: kb(/\.css/),
      requests: files.length,
    };
  }, ms);
}

function print(title: string, rows: Record<string, Record<string, number>[]>) {
  console.log(`\n${title}`);
  const table = Object.entries(rows).map(([name, all]) => [
    name,
    Object.fromEntries(Object.keys(all[0]).map((key) => [key, Math.round(median(all.map((row) => row[key])))])),
  ]);
  console.table(Object.fromEntries(table));
}

test("load times", async ({ page, browser }) => {
  test.setTimeout(20 * 60_000);
  const proxy = await distance();
  try {
    const user = newUser();
    await signUp(page, user, "/signup?next=/calendar");
    await expect(page).toHaveURL("/calendar");
    await fill(await userId(user.username));
    const state = await page.context().storageState({ indexedDB: false });
    const cookies = { cookies: state.cookies, origins: [] };

    // What the server itself takes, without the distance.
    const server: Record<string, Record<string, number>[]> = {};
    const cookie = state.cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
    for (const url of [
      ...Object.keys(pages),
      "/api/planner/events?from=2026-12-01T00:00:00Z&to=2027-01-05T00:00:00Z",
      "/api/planner/tasks",
      "/api/planner/version",
      "/api/recipes",
      "/api/shows/library",
      "/api/books",
      "/api/fitness",
    ])
      for (let i = 0; i < 15; i++) {
        const from = performance.now();
        const response = await fetch(`http://127.0.0.1:${serverPort}${url}`, {
          headers: { cookie, host: "localhost:3100" },
          redirect: "manual",
        });
        const firstByte = performance.now() - from;
        const bytes = (await response.arrayBuffer()).byteLength;
        (server[url.split("?")[0]] ??= []).push({ status: response.status, firstByte, kb: bytes / 1024 });
      }
    print("The server alone (ms, KB before compression)", server);

    const first: Record<string, Record<string, number>[]> = {};
    const again: Record<string, Record<string, number>[]> = {};
    const tap: Record<string, Record<string, number>[]> = {};
    for (let run = 0; run < runs; run++) {
      for (const route of Object.keys(pages) as Route[]) {
        const context = await browser.newContext({ storageState: cookies });
        await watch(context);
        const opened = await context.newPage();
        await slow(opened);
        (first[route] ??= []).push(await load(opened, route));
        await opened.evaluate(() => navigator.serviceWorker.ready.then(() => {}));
        // Its own files, kept by the worker, once there is one; then as it is from then on.
        await opened.waitForTimeout(1500);
        await load(opened, route);
        await opened.waitForTimeout(1500);
        (again[route] ??= []).push(await load(opened, route));
        await context.close();
      }
      const context = await browser.newContext({ storageState: cookies });
      await watch(context);
      const opened = await context.newPage();
      await slow(opened);
      await load(opened, "/");
      // As it is to someone who looks at home for a moment before the first tap.
      await opened.waitForTimeout(3000);
      const go = async (name: string, link: () => Promise<void>, to: Route) => {
        await link();
        const { ms, tap: from } = await shown(opened, to);
        (tap[name] ??= []).push({ data: ms - from });
        await opened.waitForTimeout(1500);
      };
      const tab = (href: string) => () => opened.locator(`nav a[href="${href}"]`).first().click();
      const home = async () => {
        await opened.getByRole("banner").getByRole("link", { name: "Home", exact: true }).click();
        await shown(opened, "/");
        await opened.waitForTimeout(1500);
      };
      const app = (name: string) => () =>
        opened
          .getByRole("main")
          .getByRole("link", { name: new RegExp(`^${name}(,|$)`) })
          .click();
      for (const round of ["first tap", "later tap"]) {
        await go(`home > Planner, ${round}`, app("Planner"), "/calendar");
        await go(`Calendar > Tasks, ${round}`, tab("/tasks"), "/tasks");
        await go(`Tasks > Recipes, ${round}`, tab("/recipes"), "/recipes");
        await go(`Recipes > Calendar, ${round}`, tab("/calendar"), "/calendar");
        await home();
        await go(`home > Fitness, ${round}`, app("Fitness"), "/fitness");
        await home();
        await opened.goto("/movies");
        await shown(opened, "/movies");
        await opened.waitForTimeout(1500);
        await go(`Movies > TV Shows, ${round}`, tab("/shows"), "/shows");
        await go(`TV Shows > Books, ${round}`, tab("/books"), "/books");
        await opened.goto("/");
        await shown(opened, "/");
        await opened.waitForTimeout(1500);
      }
      await context.close();
    }
    const settings = `${roundTrip} ms there and back, 20 Mbit/s, CPU 4x slower, median of ${runs}`;
    print(`Opened for the first time on a device (ms, KB sent; ${settings})`, first);
    print(`Opened again (ms; ${settings})`, again);
    print(`By a tap, until its data shows (ms; ${settings})`, tap);
  } finally {
    proxy.close();
  }
});
