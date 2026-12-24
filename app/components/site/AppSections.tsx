"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useState } from "react";
import { apps, appSlug, appsOf, homeApps, type AppInfo, type HomeAppId } from "@/lib/apps";
import { authHref } from "@/lib/next-path";
import { LoginPrompt } from "./LoginPrompt";
import books from "./screenshots/books.webp";
import calendar from "./screenshots/calendar.webp";
import fitness from "./screenshots/fitness.webp";
import recipes from "./screenshots/recipes.webp";
import shows from "./screenshots/shows.webp";
import tasks from "./screenshots/tasks.webp";
import styles from "./FrontPage.module.css";

/** The apps themselves, on a phone, with a made-up couple's things in them (npm run screenshots). */
const screenshots: Record<string, StaticImageData> = {
  "/books": books,
  "/calendar": calendar,
  "/fitness": fitness,
  "/recipes": recipes,
  "/shows": shows,
  "/tasks": tasks,
};

/** What each home app is for, in a line (its name and apps: lib/apps.ts). */
const points: Record<HomeAppId, string> = {
  planner: "One calendar, one set of task lists and one recipe box, for you two, the family or the flat.",
  trackers: "What you're watching and reading, where you left off, and what's next.",
  fitness: "Workouts, runs, races and the day's goals, just for you.",
};

// The apps on the front page (home, logged out), in three groups, the apps of
// home: Planner across the page, then Trackers and Fitness side by side (one
// over the other on a phone, where a group's pictures scroll sideways). Each is
// its name, what it's for, and its parts: a screenshot over the part's name.
// An app's screenshot opens its login prompt (its href is the login page, for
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
            <p className={styles.groupText}>{points[group.id]}</p>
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
                    <Image src={screenshots[app.href]} alt="" sizes="(min-width: 48rem) 22rem, 75vw" />
                    <span>{app.name}</span>
                  </Link>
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
