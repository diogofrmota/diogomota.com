"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { CheckIcon } from "@/components/common/icons";
import { apps, appSlug, appsOf, homeApps, type AppInfo, type HomeAppId } from "@/lib/apps";
import { authHref } from "@/lib/next-path";
import { LoginPrompt } from "./LoginPrompt";
import styles from "./FrontPage.module.css";

/** What each home app is for, a line or so each (its name and apps: lib/apps.ts). */
const points: Record<HomeAppId, string[]> = {
  shared: [
    "One calendar and set of task lists for the two of you.",
    "Share your favourite recipes and create a shopping list.",
  ],
  trackers: [
    "Every show, movie and book in one place. Track everything.",
    "See what your friends are watching and reading.",
  ],
  fitness: ["Log your workouts, runs and personal records.", "Track water, steps, weight and supplements each day."],
};

// The apps on the front page (home, logged out), in three groups side by side
// (one over the other on a phone), the apps of home: Shared, Trackers and
// Fitness, each its name, its parts' icons (small, each its name under it)
// and what they do.
// An app's icon opens its login prompt (its href is the login page, for
// new-tab clicks and clicks that land before hydration), and is where its link
// on the site lands (/#shows). `prompted` is the href of an app whose prompt
// is open from the start (`next`, from a protected page).
export function AppSections({ prompted: initiallyPrompted }: { prompted?: string }) {
  const [prompted, setPrompted] = useState<AppInfo | null>(
    () => apps.find((app) => app.href === initiallyPrompted) ?? null,
  );

  return (
    <>
      <div className={styles.groups}>
        {homeApps.map((group) => (
          <article key={group.id} id={group.id} className={styles.group} aria-labelledby={`${group.id}-title`}>
            <h3 id={`${group.id}-title`} className={styles.groupTitle}>
              {group.name}
            </h3>
            <ul className={styles.groupApps}>
              {appsOf(group).map((app) => (
                // The group is where /#fitness lands, for Fitness, whose one part it is.
                <li
                  key={app.href}
                  id={appSlug(app) === group.id ? undefined : appSlug(app)}
                  className={styles.groupApp}
                >
                  <Link
                    href={authHref("/login", app.href)}
                    className={styles.appTile}
                    aria-haspopup="dialog"
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      setPrompted(app);
                    }}
                  >
                    <Image unoptimized src={app.logo} alt="" width={36} height={36} />
                    <span>{app.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <ul className={styles.checks}>
              {points[group.id].map((point) => (
                <li key={point}>
                  <CheckIcon />
                  {point}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <LoginPrompt app={prompted} onClose={() => setPrompted(null)} />
    </>
  );
}
