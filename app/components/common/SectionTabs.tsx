"use client";

import Image from "next/image";
import Link from "next/link";
import { appsOf, homeApps, type AppInfo, type HomeAppId } from "@/lib/apps";
import { LinkPending } from "./LinkPending";
import styles from "./SectionTabs.module.css";

/**
 * The parts of an app on home made of more than one (Trackers: Shows and
 * Books, lib/apps.ts), as tabs over its views (AppShell's `sections`): each
 * its small icon and name, a link to its page, the one open marked. Each part
 * has its own tabs (Library, Discover, Profile) under the top bar.
 */
export function SectionTabs({ of, current }: { of: HomeAppId; current: AppInfo["href"] }) {
  const homeApp = homeApps.find((app) => app.id === of)!;
  return (
    <nav aria-label={homeApp.name} className={styles.sections}>
      <ul>
        {appsOf(homeApp).map((app) => (
          <li key={app.href}>
            <Link
              href={app.href}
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
