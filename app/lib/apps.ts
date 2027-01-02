import type { Viewport } from "next";

// The apps' pages, in display order, home app by home app. Adding one is one
// entry here and its place in a home app (below), plus its logo in
// public/logos, its route under app/, its views in lib/app-views.ts and its
// preview in the login prompt (components/site/AppPreview.tsx) and its
// screenshot on the front page (components/site/screenshots).
export type AppInfo = {
  name: string;
  /** Where the app lives. */
  href: `/${string}`;
  /** One sentence: what it is, under its icon on home (for screen readers) and in its login prompt. */
  description: string;
  /** What it is in a few words, lowercase, for /about's line: "a shared calendar". */
  summary: string;
  /** Square image in public/logos: an app icon with its own colored tile, shown at 56x56. */
  logo: `/logos/${string}`;
};

export const apps: readonly AppInfo[] = [
  {
    name: "Calendar",
    href: "/calendar",
    description: "A calendar to share",
    summary: "a shared calendar",
    logo: "/logos/calendar.svg",
  },
  {
    name: "Tasks",
    href: "/tasks",
    description: "Task lists to share",
    summary: "shared task lists",
    logo: "/logos/tasks.svg",
  },
  {
    name: "Recipes",
    href: "/recipes",
    description: "Save your favourite recipes",
    summary: "a shared recipe box",
    logo: "/logos/recipes.svg",
  },
  {
    name: "Movies & TV Shows",
    href: "/shows",
    description: "Keep track of what you watch, plan to watch and have seen",
    summary: "a watchlist",
    logo: "/logos/shows.svg",
  },
  {
    name: "Books",
    href: "/books",
    description: "Organize your books and track your reading",
    summary: "a bookshelf and reading tracker",
    logo: "/logos/books.svg",
  },
  {
    name: "Fitness",
    href: "/fitness",
    description: "Log meals, workouts and runs, and keep up with your daily goals",
    summary: "a workout and health tracker",
    logo: "/logos/fitness.svg",
  },
];

export type HomeAppId = "planner" | "trackers" | "fitness";

/**
 * An app on home, logged in (docs/decisions/0025), and a group on the front
 * page (AppSections): its icon opens it, at `href`, and its pages are some of
 * the apps above. Planner opens on Calendar, with Tasks and Recipes its other
 * tabs (docs/decisions/0027); Trackers opens on TV Shows, with Movies (both
 * Shows) and Books its other tabs; Fitness is its one app.
 */
export type HomeApp = Pick<AppInfo, "name" | "href" | "description" | "summary" | "logo"> & {
  id: HomeAppId;
  /** What is in it, in a few words: under its icon on home until there is something in one (AppGrid). */
  holds: string;
  /** Its apps, by href, in their order. */
  apps: readonly AppInfo["href"][];
  /** Only the group's people see what is in it: a lock on its page. */
  private: boolean;
  /** Its tabs over its views (SectionTabs, their names), when they aren't its apps one to one: Trackers' TV Shows, Movies and Books. */
  sections?: readonly Pick<AppInfo, "name" | "href">[];
};

// Every app is in one home app (test/home-and-ux.test.ts), in the order of apps.
export const homeApps: readonly HomeApp[] = [
  {
    id: "planner",
    name: "Planner",
    href: "/calendar",
    description: "A calendar, task lists and recipes to share",
    summary: "a calendar, task lists and recipes to share",
    logo: "/logos/planner.svg",
    holds: "Calendar, tasks, recipes",
    apps: ["/calendar", "/tasks", "/recipes"],
    private: true,
  },
  {
    id: "trackers",
    name: "Trackers",
    href: "/shows",
    description: "Keep track of movies, TV shows and books",
    summary: "a watchlist and a bookshelf",
    logo: "/logos/trackers.svg",
    holds: "TV shows, movies, books",
    apps: ["/shows", "/books"],
    private: false,
    sections: [
      { name: "TV Shows", href: "/shows" },
      { name: "Movies", href: "/movies" },
      { name: "Books", href: "/books" },
    ],
  },
  {
    id: "fitness",
    name: "Fitness",
    href: "/fitness",
    description: "Log meals, workouts and runs, and keep up with your daily goals",
    summary: "a workout and health tracker",
    logo: "/logos/fitness.svg",
    holds: "Meals, workouts, runs",
    apps: ["/fitness"],
    private: false,
  },
];

/**
 * The top bar's link on the left in Planner's settings and notifications (/planner/settings): ‹ Planner,
 * back to the app it was opened from (Calendar when the page was loaded there).
 */
export const plannerBack = { label: "Planner", href: "/calendar", history: true } as const;

/** A home app's tabs over its views (SectionTabs), in its order. */
export const sectionsOf = (homeApp: HomeApp): readonly Pick<AppInfo, "name" | "href">[] =>
  homeApp.sections ?? appsOf(homeApp);

/** A home app's apps, in its order. */
export const appsOf = (homeApp: HomeApp): AppInfo[] =>
  homeApp.apps.map((href) => apps.find((app) => app.href === href)!);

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
