"use client";

import Image from "next/image";
import Link from "next/link";
import { useContext } from "react";
import { AppViewContext } from "@/hooks/useAppView";
import { homeApps, sectionsOf, type HomeAppId } from "@/lib/apps";
import { LinkPending } from "./LinkPending";
import styles from "./SectionTabs.module.css";

/**
 * The parts of an app on home made of more than one (Trackers: Movies, TV
 * Shows and Books, lib/apps.ts), as tabs over its views (AppShell's `sections`): each
 * its small icon and name, a link to its page, the one open marked. Each part
 * has its own tabs (Library, Discover, Profile) under the top bar. Parts with
 * the same views (`sameViews`: Movies and TV Shows) open on the view showing.
 */
export function SectionTabs({
  of,
  current,
  sameViews,
}: {
  of: HomeAppId;
  current: `/${string}`;
  /** The parts with the same views as this one, and the first of those views (their own path). */
  sameViews?: { parts: readonly `/${string}`[]; first: string };
}) {
  const homeApp = homeApps.find((app) => app.id === of)!;
  const view = useContext(AppViewContext)?.view;
  const hrefOf = (href: `/${string}`) =>
    sameViews?.parts.includes(href) && view && view !== sameViews.first ? `${href}/${view}` : href;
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
              <LinkPending
                icon={<Image unoptimized src={app.logo} alt="" width={22} height={22} className={styles.logo} />}
              />
              {app.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
