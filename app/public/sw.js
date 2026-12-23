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
// Logging out deletes the caches (clearOfflineData). v3: For Couples' apps
// moved (/shared to /calendar, /tasks and /couples), so the pages kept at
// their old addresses go with the old cache. v4: the site's new icon, so phones
// that kept the old one (the icons are kept once fetched) fetch it again. v5:
// the same for the apps' logos (Calendar's and Shared's changed after v4, and
// were kept for good then); from v5 they are fetched again behind the cache.
// v6: Shared is called Planner, and /couples is /planner/settings, so the pages
// kept with the old name and address go.

const cacheName = "diogomota-offline-v6";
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
const unavailable = () => new Response(
  '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>View unavailable offline</title><main><h1>This view is not available offline.</h1><p>Reconnect to open it, then it can be kept on this device.</p></main></html>',
  { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "KEEP_PAGE") {
    event.waitUntil(keepShown(event, event.data.path).catch(() => {}));
    return;
  }
  if (event.data?.type !== "CLEAR_ACCOUNT") return;
  generation++;
  event.waitUntil((async () => {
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
    return unavailable();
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
