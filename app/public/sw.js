// The service worker of the apps (registered by components/common/OfflineSupport
// in production): Shared (Calendar, Tasks, Recipes), Trackers (Shows, Books) and Fitness open without a connection, with what
// they last showed (their data is kept by components/common/QueryProvider, and
// their changes wait there for the connection; recipes' photos are kept by the
// browser, which may keep them for good: /api/recipes/photos).
//
// - Home and the apps' pages (/, /calendar, /tasks, /couples, /recipes, /movies, /shows, /books, /fitness
//   and their views): from the network, and the copy from the last time they
//   loaded when it can't be reached, so the installed app (which starts on
//   home) opens offline.
// - Next.js's built files (/_next/static, whose names change with their
//   content): from this cache once fetched.
// - The icons and the logos, whose names stay the same when they change: from
//   this cache at once, and fetched again behind it each time, so a new one
//   shows from the next time the page is opened (stale-while-revalidate).
// - Everything else, the APIs too, goes to the network as usual.
// Logging out deletes the cache (clearOfflineData). v3: For Couples' apps
// moved (/shared to /calendar, /tasks and /couples), so the pages kept at
// their old addresses go with the old cache. v4: the site's new icon, so phones
// that kept the old one (the icons are kept once fetched) fetch it again. v5:
// the same for the apps' logos (Calendar's and Shared's changed after v4, and
// were kept for good then); from v5 they are fetched again behind the cache.

const cacheName = "diogomota-offline-v5";
// Only the owner's Books shelves, never another member's profile document.
const appPages = /^\/((calendar|tasks|couples|movies|shows|recipes|fitness)(\/|$)|books(?:\/(?:library|discover|profile))?\/?$|$)/;
const builtFiles = /^\/_next\/static\//;
const images = /^\/(icons|logos)\//;
let generation = 0;
const writes = new Set();
const unavailable = () => new Response(
  '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>View unavailable offline</title><main><h1>This view is not available offline.</h1><p>Reconnect to open it, then it can be kept on this device.</p></main></html>',
  { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
);

self.addEventListener("message", (event) => {
  if (event.data?.type !== "CLEAR_ACCOUNT") return;
  generation++;
  event.waitUntil((async () => {
    await Promise.allSettled([...writes]);
    await Promise.all((await caches.keys()).filter((key) => key.startsWith("diogomota-")).map((key) => caches.delete(key)));
    event.ports[0]?.postMessage({ cleared: true });
  })());
});

function keep(event, key, response, started) {
  const write = (async () => {
    if (started !== generation) return;
    const cache = await caches.open(cacheName);
    if (started === generation) await cache.put(key, response);
  })();
  writes.add(write);
  event.waitUntil(write.finally(() => writes.delete(write)));
}

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("diogomota-") && key !== cacheName).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const started = generation;
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && appPages.test(url.pathname)) {
    // One copy per view, whatever panels its URL had open.
    const key = new Request(url.origin + url.pathname);
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !response.redirected) {
            const copy = response.clone();
            keep(event, key, copy, started);
          }
          return response;
        })
        .catch(async () => started === generation ? (await (await caches.open(cacheName)).match(key)) ?? unavailable() : unavailable()),
    );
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
