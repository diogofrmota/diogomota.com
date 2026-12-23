import type { Metadata } from "next";

export const siteUrl = new URL("https://diogomota.com");
export const siteName = "diogo mota";
/** The front page's title, in a tab and in search results: who, and what is here. */
export const siteTitle = "Diogo Mota: shared planner, trackers and fitness log";
/** What the site is, in a line: the front page's headline. */
export const siteTagline = "A planner to share, trackers and a fitness log";
/** The front page's introduction, under the headline. */
export const siteLead =
  "Share a calendar, tasks and recipes with your partner, family or flatmates. Keep track of the movies, TV shows and books you love. Log your workouts, just for you.";
/** What the site is, and whose (home, the web app manifest, and every page without its own description). */
export const siteDescription =
  "Share a calendar, tasks and recipes with the people you live with, track movies, TV shows and books, and log your workouts. By Diogo Mota, DevOps engineer in Lisbon.";
/** Who runs it: /about. */
export const aboutTitle = "Diogo Mota, DevOps engineer in Lisbon";
export const aboutDescription =
  "Diogo Mota is a DevOps engineer based in Lisbon, Portugal. About him, the small apps he builds and runs on diogomota.com, and how to get in touch.";

/**
 * Where /about's Get in touch form and /report-bug send their messages:
 * CONTACT_EMAIL, set where it runs (.env.production.example). Never shown on a
 * page. Unset, /about has no form, /report-bug says it can't take reports, and
 * Privacy says to ask Diogo.
 */
export const contactEmail = (): string | null => process.env.CONTACT_EMAIL?.trim() || null;

/** The longest message Get in touch or Report a bug sends. */
export const CONTACT_MESSAGE_MAX = 5000;

// Open Graph fields shared by every page. Next.js merges metadata shallowly, so a
// page that sets its own openGraph has to spread these back in.
export const baseOpenGraph = {
  siteName,
  type: "website",
  locale: "en_US",
} satisfies Metadata["openGraph"];
