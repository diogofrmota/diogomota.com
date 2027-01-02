// The service worker of the apps (registered by components/common/OfflineSupport
// in production): Planner (Calendar, Tasks, Recipes), Trackers (Shows, Books) and Fitness open without a connection, with what
// they last showed (their data is kept by components/common/QueryProvider, and
// their changes wait there for the connection; recipes' photos are kept by the
// browser, which may keep them for good: /api/recipes/photos).
//
// - Home and the apps' pages (/, /calendar, /tasks, /planner/settings, /recipes, /movies, /shows, /books, /fitness
//   and their views): from the network, and the copy from the last time they
//   loaded when it can't be reached, so the installed app (which starts on
//   home) opens offline. The copy shows too when the network takes longer than
//   patience (a connection that hangs, neither up nor down), and when only the
//   proxy answers (502 to 504: the app is restarting, in a deploy). Tapping a
//   link to an app loads its data rather than its page (Next.js's RSC requests):
//   one that hangs is given up on, so Next.js loads the page itself, from here.
//   Anything the server does answer, a redirect to log in too, is what shows.
//   A view opened that way never loads as a page, so each one shown says so
//   (KEEP_PAGE, OfflineSupport), and its page is fetched behind it, with the
//   built files it asks for, when there is no copy or an old one.
// - Next.js's built files (/_next/static, whose names change with their
//   content): from this cache once fetched.
// - The icons and the logos, whose names stay the same when they change: from
//   this cache at once, and fetched again behind it each time, so a new one
//   shows from the next time the page is opened (stale-while-revalidate).
// - Posters and covers (TMDB's, and Open Library's, which redirect to
//   archive.org and expire within hours there): from a cache of their own once
//   fetched, as an image's address there never shows another image. So the
//   libraries' posters show at once each time, offline too, instead of being
//   fetched again. The latest maxPosters are kept.
// - Everything else, the APIs too, goes to the network as usual.
// It also shows the notifications Planner sends to a device that asked for them
// (lib/push.ts, components/planner/NotificationsPage), and opens what they are about.
//
// Logging out turns those off here and deletes the caches (clearOfflineData). v3: For Couples' apps
// moved (/shared to /calendar, /tasks and /couples), so the pages kept at
// their old addresses go with the old cache. v4: the site's new icon, so phones
// that kept the old one (the icons are kept once fetched) fetch it again. v5:
// the same for the apps' logos (Calendar's and Shared's changed after v4, and
// were kept for good then); from v5 they are fetched again behind the cache.
// v6: Shared is called Planner, and /couples is /planner/settings, so the pages
// kept with the old name and address go. v7: Fitness has Diet, Workout and Stats,
// so the pages kept of its Today, Workouts and Progress go.

const cacheName = "diogomota-offline-v7";
// Only the owner's Books shelves, never another member's profile document.
const appPages = /^\/((calendar|tasks|planner|movies|shows|recipes|fitness)(\/|$)|books(?:\/(?:library|discover|profile))?\/?$|$)/;
const builtFiles = /^\/_next\/static\//;
const images = /^\/(icons|logos)\//;
const postersCacheName = "diogomota-posters-v1";
const posterHosts = new Set(["image.tmdb.org", "covers.openlibrary.org"]);
const maxPosters = 800;
// How long a page may take before its kept copy shows, and, for impatientFor
// after one took longer, the next ones: Next.js gives up on the data, then on the page.
const patience = 4000;
const impatience = 500;
const impatientFor = 30_000;
// A view shown without loading its page has it fetched when the copy is older than this.
const pageKeptFor = 60 * 60_000;
let hungAt = -Infinity;
let generation = 0;
let postersKept = 0;
let trimming = false;
const writes = new Set();
// What shows for a page that was never kept, with no connection: the look of the
// site's other messages (components/site/MessagePage), all in here, as nothing
// else is sure to be kept. Light or dark as the device is set, or the theme the
// account chose, which the kept copy of home says. The colors are those of
// components/common/themes.module.css (test/themes.test.ts compares them).
// Try again is a link to the page itself, so it needs no script.
async function unavailable(path) {
  const home = await keptPage(new Request(self.location.origin + "/"))
    .then((copy) => copy?.text())
    .catch(() => undefined);
  const chosen = /data-theme="(minimal-neutrals|graphite)"/.exec(home ?? "")?.[1];
  const light = "color-scheme:light;--bg:#e6e6e6;--surface:#f4f4f4;--text:#101014;--muted:#4e4e58;--border:#c9cad4;--accent:#30507a";
  const dark = "color-scheme:dark;--bg:#1f2023;--surface:#28292d;--text:#ececee;--muted:#a4a6ad;--border:#3c3d43;--accent:#a9c8ee";
  const colors = chosen
    ? `:root{${chosen === "graphite" ? dark : light}}`
    : `:root{${light}}@media (prefers-color-scheme:dark){:root{${dark}}}`;
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${!chosen || chosen === "minimal-neutrals" ? `<meta name="theme-color"${chosen ? "" : ' media="(prefers-color-scheme:light)"'} content="#e6e6e6">` : ""}
${!chosen || chosen === "graphite" ? `<meta name="theme-color"${chosen ? "" : ' media="(prefers-color-scheme:dark)"'} content="#1f2023">` : ""}
<title>Not available offline · diogo mota</title>
<style>
${colors}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:1rem/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;-webkit-text-size-adjust:100%;text-size-adjust:100%}
main{display:grid;gap:1rem;max-width:28rem;margin:0 auto;padding:max(4rem,env(safe-area-inset-top)) 1.25rem 2rem}
h1{margin:0;font-size:1.75rem;line-height:1.2;letter-spacing:-.025em;text-wrap:balance}
p{margin:0;color:var(--muted)}
nav{display:flex;flex-wrap:wrap;gap:.5rem}
a{display:inline-flex;align-items:center;min-height:2.75rem;padding:.5rem 1rem;border:1px solid var(--border);border-radius:.5rem;background:var(--surface);color:var(--text);font-weight:500;text-decoration:none}
a:last-child{border-color:var(--accent);background:var(--accent);color:var(--bg);font-weight:600}
a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
</style>
</head>
<body>
<main>
<h1>This page isn't available offline</h1>
<p>Connect to the internet and try again. Once it has opened, this device keeps it for when you're offline.</p>
<nav aria-label="What to do next">${path === "/" ? "" : '<a href="/">Home</a>'}<a href="">Try again</a></nav>
</main>
</body>
</html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "KEEP_PAGE") {
    event.waitUntil(keepShown(event, event.data.path).catch(() => {}));
    return;
  }
  if (event.data?.type !== "CLEAR_ACCOUNT") return;
  generation++;
  event.waitUntil((async () => {
    // The next one to log in here isn't told what this one is.
    await self.registration.pushManager
      ?.getSubscription()
      .then((subscription) => subscription?.unsubscribe())
      .catch(() => {});
    await Promise.allSettled([...writes]);
    await Promise.all((await caches.keys()).filter((key) => key.startsWith("diogomota-")).map((key) => caches.delete(key)));
    event.ports[0]?.postMessage({ cleared: true });
  })());
});

function keep(event, key, response, started, name = cacheName) {
  const write = (async () => {
    if (started !== generation) return;
    const cache = await caches.open(name);
    if (started === generation) await cache.put(key, response);
  })();
  writes.add(write);
  event.waitUntil(write.finally(() => writes.delete(write)));
  return write;
}

// The page of a view that is showing but was opened from a link, kept as if it
// had been loaded. Its built files first: those of the page the link was on were
// maybe loaded before this worker was there, and without one the copy is no use.
async function keepShown(event, path) {
  const started = generation;
  const url = new URL(String(path), self.location.origin);
  if (url.origin !== self.location.origin || !appPages.test(url.pathname)) return;
  const key = new Request(url.origin + url.pathname);
  const copy = await keptPage(key);
  if (copy && Date.now() - Date.parse(copy.headers.get("date") ?? "") < pageKeptFor) return;
  const response = await fetch(key, { credentials: "same-origin", headers: { Accept: "text/html" } });
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const files = new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g));
  const cache = await caches.open(cacheName);
  await Promise.all(
    [...files].map(async (file) => {
      if (await cache.match(file)) return;
      const built = await fetch(file);
      if (!built.ok) throw new Error(`${file} answered ${built.status}`);
      await keep(event, file, built, started);
    }),
  );
  await keep(event, key, response, started);
}

// Past maxPosters, the ones kept longest go (a cache lists its entries in the
// order they were put). Checked every 50 posters kept, not on each one.
async function trimPosters() {
  if (trimming) return;
  trimming = true;
  try {
    const cache = await caches.open(postersCacheName);
    const keys = await cache.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - maxPosters)).map((key) => cache.delete(key)));
  } finally {
    trimming = false;
  }
}

async function poster(event, request, started) {
  const cache = await caches.open(postersCacheName);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  // With CORS (both send Access-Control-Allow-Origin: *), the copy kept is the
  // image itself rather than an opaque response, which browsers count as
  // megabytes against the site's storage. If CORS fails, as the page asked.
  let response;
  try {
    response = await fetch(request.url, { mode: "cors", credentials: "omit" });
  } catch {
    return fetch(request);
  }
  if (response.ok && response.type === "cors") {
    const write = keep(event, request.url, response.clone(), started, postersCacheName);
    if (++postersKept % 50 === 0) event.waitUntil(write.then(trimPosters).catch(() => {}));
  }
  return response;
}

// Whether to stop waiting for `network`: it can't be reached, only the proxy
// answers, or it has taken too long. False once the server has answered.
function unreachable(network) {
  const waited = performance.now() - hungAt < impatientFor ? impatience : patience;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      hungAt = performance.now();
      resolve(true);
    }, waited);
    const settle = (value) => {
      clearTimeout(timer);
      if (!value) hungAt = -Infinity;
      resolve(value);
    };
    network.then(
      (response) => settle([502, 503, 504].includes(response.status)),
      () => settle(true),
    );
  });
}

const keptPage = async (key) => (await caches.open(cacheName)).match(key);

// A page of the apps: the network's, else its kept copy. Without one there is
// nothing better than waiting. The copy is dropped if the account was cleared
// meanwhile (generation), and an answer that comes after the copy is showing
// isn't kept: the files it asks for were never fetched.
async function page(event, request, key, started) {
  const network = fetch(request);
  network.catch(() => {});
  const copy = await keptPage(key).catch(() => undefined);
  if (copy && (await unreachable(network)) && started === generation) return copy;
  let response;
  try {
    response = await network;
  } catch {
    return unavailable(new URL(key.url).pathname);
  }
  if (response.ok && !response.redirected) keep(event, key, response.clone(), started);
  return response;
}

// An app's data for a link to it, given up on when it hangs and the page is
// kept: Next.js then loads the page (as it does offline), which shows the copy.
async function pageData(request, key) {
  const network = fetch(request);
  network.catch(() => {});
  if ((await keptPage(key).catch(() => undefined)) && (await unreachable(network))) return Response.error();
  return network;
}

// A link's data, not fetched ahead (a prefetch), nor the page's own again (a
// refresh: giving up on that would load the page again under what is open in it).
function isLinkData(request, url) {
  const { headers } = request;
  if (headers.get("rsc") !== "1" || headers.has("next-router-prefetch") || headers.has("next-router-segment-prefetch"))
    return false;
  return !request.referrer || new URL(request.referrer).pathname !== url.pathname;
}

// A notification from Planner ({title, body, url, tag}: lib/notification-types.ts).
self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data?.json() ?? {};
  } catch {
    // Not one of the site's: browsers want every one shown, so a plain one is.
  }
  event.waitUntil((async () => {
    await self.registration.showNotification(message.title ?? "Planner", {
      body: message.body ?? "Something changed.",
      tag: message.tag,
      icon: "/icons/icon-192.png",
      data: { url: message.url ?? "/planner/notifications" },
    });
    // The number on the site's icon, where there can be one (components/common/app-badge.ts). Only
    // once it is shown: a browser without icons to put one on can end the worker for asking.
    if (message.badge) await self.navigator.setAppBadge?.(message.badge).catch(() => {});
  })());
});

// A tap opens what it is about, on this site only: in a window of its own, so nothing being typed in another is lost.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(String(event.notification.data?.url ?? "/"), self.location.origin);
  event.waitUntil(self.clients.openWindow(url.origin === self.location.origin ? url.href : "/"));
});

// The browser gave the device another address: the server is told, or the notifications would stop.
self.addEventListener("pushsubscriptionchange", (event) => {
  const key = event.oldSubscription?.options.applicationServerKey;
  if (!event.newSubscription && !key) return;
  event.waitUntil(
    (async () => {
      const subscription =
        event.newSubscription ??
        (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      await fetch("/api/planner/notifications/devices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription),
      });
    })(),
  );
});

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("diogomota-") && key !== cacheName && key !== postersCacheName)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const started = generation;
  if (posterHosts.has(url.hostname) && request.destination === "image") {
    event.respondWith(poster(event, request, started));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && appPages.test(url.pathname)) {
    // One copy per view, whatever panels its URL had open.
    const key = new Request(url.origin + url.pathname);
    event.respondWith(page(event, request, key, started));
    return;
  }

  if (appPages.test(url.pathname) && isLinkData(request, url)) {
    event.respondWith(pageData(request, new Request(url.origin + url.pathname)));
    return;
  }

  if (builtFiles.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              keep(event, request, copy, started);
            }
            return response;
          }),
      ),
    );
    return;
  }

  if (images.test(url.pathname)) {
    // Fetched again every time (the browser's own cache asks the server
    // whether it changed), the kept copy answering at once when there is one.
    const fresh = fetch(request, { cache: "no-cache" }).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        keep(event, request, copy, started);
      }
      return response;
    });
    event.waitUntil(fresh.catch(() => {}));
    event.respondWith(caches.match(request).then((cached) => cached ?? fresh));
  }
});
