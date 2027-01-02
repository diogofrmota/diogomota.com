import type { NextConfig } from "next";

// A form's server action is found by an id made from its name and this key, which
// Next.js otherwise makes anew in each build: a form open since before a deploy
// then sends an id the new build doesn't know, and fails. Constant, the ids are
// too. It isn't a secret here: what it encrypts is the variables a server action
// written inside a component closes over, and none is (test/server-actions.test.ts).
process.env.NEXT_SERVER_ACTIONS_ENCRYPTION_KEY ??= Buffer.from("diogomota.com server action ids!").toString("base64");

// The e2e tests' production build (scripts/run-e2e.mjs --production).
const e2eBuild = process.env.E2E_PRODUCTION === "1" && !!process.env.E2E_RUN_ID;

// What a page may load (nginx sends the other security headers). Without
// nonces (those would make every page dynamic, and the service worker keeps
// pages for offline), so inline scripts stay allowed: Next.js writes its own.
// What it stops is scripts, styles and requests from anywhere else, which is
// where injected content would send what it read. Images: TMDB's posters, and
// Open Library's covers, which redirect to archive.org and its servers. Only in
// production builds (next dev evaluates code), which the e2e tests run under,
// failing on any violation (e2e/fixtures.ts).
const imageHosts = "https://image.tmdb.org https://covers.openlibrary.org https://archive.org https://*.archive.org";
const policy = (connect: string) =>
  [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${imageHosts}`,
    "font-src 'self'",
    `connect-src ${connect}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
const contentSecurityPolicy = policy("'self'");
// The service worker's policy is the one its script came with, and it fetches
// the posters and covers it keeps (public/sw.js), so it may connect to their
// hosts too. Pages still can't.
const serviceWorkerPolicy = policy(`'self' ${imageHosts}`);

const nextConfig: NextConfig = {
  experimental: {
    proxyClientMaxBodySize: "21mb",
    // Turbopack's default merges every app's CSS into the chunks that hold the
    // shared ui.module.css, so /login, the front page and the 404 loaded the
    // styles of all the apps (~190 KB). The graph splits them by route instead.
    cssChunking: "graph",
  },
  distDir: e2eBuild ? ".next-e2e-production" : ".next",
  // The tests' build skips the typecheck (half its time): `npm run typecheck`
  // runs beside it in CI (ci.yml's check), and the image's build still checks.
  typescript: { ignoreBuildErrors: e2eBuild },
  // Self-contained server in .next/standalone, used by the Docker image.
  output: "standalone",
  headers() {
    if (process.env.NODE_ENV !== "production") return [];
    // The last that matches a path wins (Next.js's headers()): /sw.js's own.
    return [
      { source: "/:path*", headers: [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] },
      { source: "/sw.js", headers: [{ key: "Content-Security-Policy", value: serviceWorkerPolicy }] },
    ];
  },
  // The apps were at /apps until home became them (docs/decisions/0014): old
  // links, bookmarks and emails land on home, with their query (?next=,
  // ?account=deleted) kept.
  // Social's pages moved into Shows' (and Books') Profile tab: a friend's
  // profile to their Shows profile, the rest to your own.
  // Benfica is no longer an app: its games are imported into the calendar from
  // the group's settings, where its old links land.
  // Planner's apps (docs/decisions/0023, 0027, 0029): it was called Shared, at
  // /shared, with the group's settings at /couples and its API at /api/shared,
  // which pages still open from before the rename go on calling (a 308 keeps
  // the method and the body). /planner opens on Calendar, its first tab. Their
  // open panels (?p=) come along with the query.
  redirects() {
    return [
      { source: "/apps", destination: "/", permanent: true },
      { source: "/social/profile/:id", destination: "/shows/profile/:id", permanent: true },
      { source: "/social/:path*", destination: "/shows/profile", permanent: true },
      { source: "/benfica/:path*", destination: "/planner/settings", permanent: true },
      { source: "/couples", destination: "/planner/settings", permanent: true },
      { source: "/planner", destination: "/calendar", permanent: false },
      { source: "/api/shared/:path*", destination: "/api/planner/:path*", permanent: true },
      { source: "/shared/tasks", destination: "/tasks", permanent: true },
      { source: "/shared/settings", destination: "/planner/settings", permanent: true },
      { source: "/fitness/today", destination: "/fitness", permanent: true },
      { source: "/fitness/workouts", destination: "/fitness/workout", permanent: true },
      { source: "/fitness/progress", destination: "/fitness/stats", permanent: true },
      { source: "/shared/:path+", destination: "/calendar", permanent: true },
      { source: "/shared", destination: "/calendar", permanent: false },
    ];
  },
};

export default nextConfig;
