import type { Viewport } from "next";

// The apps' pages, in display order, home app by home app. Adding one is one
// entry here and its place in a home app (below), plus its logo in
// public/logos, its route under app/, its views in lib/app-views.ts and its
// preview on the front page (components/site/AppPreview.tsx).
export type AppInfo = {
  name: string;
  /** Where the app lives. */
  href: `/${string}`;
  /** One sentence: what it is, under its icon on home (for screen readers) and in its login prompt. */
  description: string;
  /** What it is in a few words, lowercase, for /about's line: "a watchlist with your friends". */
  summary: string;
  /** Square image in public/logos: an app icon with its own colored tile, shown at 56x56. */
  logo: `/logos/${string}`;
};

export const apps: readonly AppInfo[] = [
  {
    name: "Calendar",
    href: "/calendar",
    description: "Shared calendar for couples",
    summary: "a calendar for two",
    logo: "/logos/calendar.svg",
  },
  {
    name: "Tasks",
    href: "/tasks",
    description: "Shared task lists for couples",
    summary: "task lists for two",
    logo: "/logos/tasks.svg",
  },
  {
    name: "Recipes",
    href: "/recipes",
    description: "Save your favourite recipes",
    summary: "a recipe box for two",
    logo: "/logos/recipes.svg",
  },
  {
    name: "Shows",
    href: "/shows",
    description: "Track TV shows and movies with your friends",
    summary: "a watchlist with your friends",
    logo: "/logos/shows.svg",
  },
  {
    name: "Books",
    href: "/books",
    description: "Organize your books and track your reading.",
    summary: "a bookshelf and reading tracker",
    logo: "/logos/books.svg",
  },
  {
    name: "Fitness",
    href: "/fitness",
    description: "Plan workouts and track fitness, hydration, and body weight",
    summary: "a workout and health tracker",
    logo: "/logos/fitness.svg",
  },
];

export type HomeAppId = "planner" | "trackers" | "fitness";

/**
 * An app on home, logged in (docs/decisions/0025), and a group on the front
 * page (AppSections): its icon opens it, at `href`, and its pages are some of
 * the apps above. Planner opens on Calendar, with Tasks and Recipes its other
 * tabs (docs/decisions/0027); Trackers opens on Movies, with TV Shows (both
 * Shows) and Books its other tabs; Fitness is its one app.
 */
export type HomeApp = Pick<AppInfo, "name" | "href" | "description" | "summary" | "logo"> & {
  id: HomeAppId;
  /** Its apps, by href, in their order. */
  apps: readonly AppInfo["href"][];
  /** Only the group's two people see what is in it: a lock on its page. */
  private: boolean;
  /** Its tabs over its views (SectionTabs, their names), when they aren't its apps one to one: Trackers' Movies, TV Shows and Books. */
  sections?: readonly Pick<AppInfo, "name" | "href">[];
};

// Every app is in one home app (test/home-and-ux.test.ts), in the order of apps.
export const homeApps: readonly HomeApp[] = [
  {
    id: "planner",
    name: "Planner",
    href: "/calendar",
    description: "A calendar, task lists and recipes for the two of you",
    summary: "a calendar, task lists and recipes for two",
    logo: "/logos/planner.svg",
    apps: ["/calendar", "/tasks", "/recipes"],
    private: true,
  },
  {
    id: "trackers",
    name: "Trackers",
    href: "/movies",
    description: "Track TV shows, movies and books with your friends",
    summary: "a watchlist and a bookshelf with your friends",
    logo: "/logos/trackers.svg",
    apps: ["/shows", "/books"],
    private: false,
    sections: [
      { name: "Movies", href: "/movies" },
      { name: "TV Shows", href: "/shows" },
      { name: "Books", href: "/books" },
    ],
  },
  {
    id: "fitness",
    name: "Fitness",
    href: "/fitness",
    description: "Plan workouts and track fitness, hydration, and body weight",
    summary: "a workout and health tracker",
    logo: "/logos/fitness.svg",
    apps: ["/fitness"],
    private: false,
  },
];

/**
 * The top bar's link on the left in Planner's settings (/planner/settings): ‹ Planner,
 * back to the app it was opened from (Calendar when the page was loaded there).
 */
export const plannerBack = { label: "Planner", href: "/calendar", history: true } as const;

/** A home app's tabs over its views (SectionTabs), in its order. */
export const sectionsOf = (homeApp: HomeApp): readonly Pick<AppInfo, "name" | "href">[] =>
  homeApp.sections ?? appsOf(homeApp);

/** A home app's apps, in its order. */
export const appsOf = (homeApp: HomeApp): AppInfo[] =>
  homeApp.apps.map((href) => apps.find((app) => app.href === href)!);

/** The home app an app is in. */
export const homeAppOf = (href: AppInfo["href"]): HomeApp => homeApps.find((home) => home.apps.includes(href))!;

/** "Calendar, Tasks, and Recipes". */
export const appNames = new Intl.ListFormat("en", { type: "conjunction" }).format(apps.map((app) => app.name));

/** The id of an app's place on the front page, and of its link there: "shows" (/#shows). */
export const appSlug = (app: Pick<AppInfo, "href">) => app.href.slice(1);

/** The app a path is in (its page, or a page under it), if any: where `next` goes. */
export function appAt(path: string | null | undefined): AppInfo | undefined {
  // Movies is Shows, for movies.
  const at = path?.replace(/^\/movies(?=\/|\?|$)/, "/shows");
  return at ? apps.find((app) => at === app.href || at.startsWith(`${app.href}/`)) : undefined;
}

// Viewport of the app pages: edge to edge on phones with a notch or home
// indicator, so the app shell can keep its bars clear of them itself
// (env(safe-area-inset-*)). The theme color comes from the shell.
export const appViewport: Viewport = { viewportFit: "cover" };
