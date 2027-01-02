import { homeApps, sectionsOf } from "./apps";

// The part of Trackers (TV Shows, Movies or Books) last open on this device,
// kept in a cookie so home's Trackers icon, drawn by the server, opens it.

export const lastTrackerCookie = "trackers-tab";

const trackers = homeApps.find((app) => app.id === "trackers")!;

/** Where the Trackers icon goes: the part last open, or TV Shows. A cookie can hold anything, so only Trackers' own pages count. */
export const lastTracker = (value: string | undefined): string =>
  sectionsOf(trackers).find((section) => section.href === value)?.href ?? trackers.href;

/** The cookie as this part is opened: for a year, and never sent from another site. */
export const lastTrackerCookieFor = (href: string) =>
  `${lastTrackerCookie}=${href}; path=/; max-age=31536000; samesite=lax`;
