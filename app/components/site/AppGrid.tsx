"use client";

import Image from "next/image";
import Link, { useLinkStatus } from "next/link";
import { useId } from "react";
import { openFrom } from "@/components/common/arrival";
import { CountBadge } from "@/components/common/motion";
import type { HomeApp } from "@/lib/apps";
import styles from "./AppGrid.module.css";

/** An app on /, logged in: where its icon goes, and what is waiting in it. */
export type GridApp = {
  app: Pick<HomeApp, "name" | "href" | "description" | "logo" | "holds">;
  /** The app's main page. */
  href: string;
  /** How many things are waiting (lib/badges.ts); none shows no badge. */
  badge: number;
  /** What the badge counts, for screen readers: "2 tasks due". */
  badgeLabel: string;
  /** Whether its page can be loaded ahead of the tap: not one that makes something as it opens. */
  ahead?: boolean;
};

// A ring over the icon from the tap until the app has loaded (the apps have no
// loading screen: their theme is only known once the server has rendered them).
function PendingRing() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={`${styles.pending} ${pending ? styles.active : ""}`} />;
}

/**
 * The apps on /, logged in (Planner, Trackers and Fitness): a grid of their
 * icons, like a phone's home screen, each with its name under it and a count
 * of what is waiting in it on its corner. Each goes straight into its app, on
 * its main page. `explain`, for someone new, says what is in each under its name.
 * `className` sizes it for where it is.
 */
export function AppGrid({
  apps,
  explain = false,
  className = "",
}: {
  apps: readonly GridApp[];
  explain?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <ul className={`${styles.grid} ${className}`}>
      {apps.map(({ app, href, badge, badgeLabel, ahead = true }, i) => (
        <li key={app.href} style={{ "--i": i } as React.CSSProperties}>
          <Link
            href={href}
            prefetch={ahead || "auto"}
            className={styles.app}
            // With a badge, the count is read out with the name: "Planner, 2 waiting".
            aria-label={badge > 0 ? `${app.name}, ${badgeLabel}` : undefined}
            aria-describedby={`${id}-${i}`}
            // Its app opens out of the icon pressed.
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              openFrom(event.currentTarget.querySelector("img"));
            }}
          >
            <span className={styles.icon}>
              {/* Eager: it is there as the page comes in, not a moment after. */}
              <Image
                unoptimized
                src={app.logo}
                alt=""
                width={112}
                height={112}
                loading="eager"
                className={styles.logo}
              />
              <CountBadge count={badge} className={styles.badge} />
              <PendingRing />
            </span>
            <span className={styles.name}>{app.name}</span>
            {/* Screen readers have the description. */}
            {explain && (
              <span className={styles.holds} aria-hidden="true">
                {app.holds}
              </span>
            )}
          </Link>
          <span id={`${id}-${i}`} hidden>
            {app.description}
          </span>
        </li>
      ))}
    </ul>
  );
}
