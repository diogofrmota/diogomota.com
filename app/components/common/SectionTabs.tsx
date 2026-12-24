"use client";

import Link from "next/link";
import { useContext, useEffect } from "react";
import { AppViewContext } from "@/hooks/useAppView";
import { homeApps, sectionsOf, type HomeAppId } from "@/lib/apps";
import { showsViews } from "@/lib/app-views";
import { lastTrackerCookieFor } from "@/lib/last-tracker";
import { LinkPending } from "./LinkPending";
import { SegmentThumb } from "./motion";
import styles from "./SectionTabs.module.css";

/**
 * The parts of an app on home made of more than one (Trackers: Movies, TV
 * Shows and Books, lib/apps.ts), as tabs over its views (AppShell's `sections`): each
 * its name, a link to its page, the one open on a raised thumb, which slides there from the one
 * left when its page comes at once. Each is
 * its kind of thing in the app's views (Library, Discover), which are the tabs of the
 * tab bar: going to another keeps the view showing. Not over
 * the views in `hiddenOn` (Trackers' Profile, which is all of its parts at once).
 * Trackers' one open is what its icon on home opens next time (lib/last-tracker.ts).
 */
export function SectionTabs({
  of,
  current,
  hiddenOn = [],
}: {
  of: HomeAppId;
  current: `/${string}`;
  /** The views that are the same in every part: no tabs over them. */
  hiddenOn?: readonly string[];
}) {
  const homeApp = homeApps.find((app) => app.id === of)!;
  const view = useContext(AppViewContext)?.view;
  useEffect(() => {
    if (of === "trackers") document.cookie = lastTrackerCookieFor(current);
  }, [of, current]);
  if (view && hiddenOn.includes(view)) return null;
  // A part's first view is at its own path (lib/app-views.ts), and they all have the same ones.
  const hrefOf = (href: `/${string}`) => (view && view !== showsViews[0] ? `${href}/${view}` : href);
  return (
    <nav aria-label={homeApp.name} className={styles.sections}>
      <ul>
        {sectionsOf(homeApp).map((app) => (
          <li key={app.href}>
            <Link
              href={hrefOf(app.href)}
              className={styles.section}
              aria-current={app.href === current ? "page" : undefined}
              // Already there: nothing to load.
              onClick={(event) => app.href === current && event.preventDefault()}
            >
              {app.name}
              <LinkPending />
              {app.href === current && <SegmentThumb layoutId={`section-tabs:${of}`} className={styles.thumb} />}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
