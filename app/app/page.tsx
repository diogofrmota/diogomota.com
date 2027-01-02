import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import { OfflineSupport } from "@/components/common/OfflineSupport";
import { AppGrid, type GridApp } from "@/components/site/AppGrid";
import { Countdowns } from "@/components/site/Countdowns";
import { FreshCounts } from "@/components/site/FreshCounts";
import { FrontPage } from "@/components/site/FrontPage";
import { HomeToday } from "@/components/site/HomeToday";
import { ProfileHeader } from "@/components/site/ProfileHeader";
import { SiteFrame } from "@/components/site/SiteFrame";
import { VerifyNote } from "@/components/site/VerifyNote";
import { WaitingElsewhere } from "@/components/site/WaitingElsewhere";
import { appViewport, homeApps, type HomeAppId } from "@/lib/apps";
import { homeBadges } from "@/lib/badges";
import { readHomeToday } from "@/lib/home-today";
import { lastTracker, lastTrackerCookie } from "@/lib/last-tracker";
import { safeNextPath } from "@/lib/next-path";
import { baseOpenGraph, siteDescription as description, siteTitle } from "@/lib/site";
import { defaultTheme } from "@/lib/themes";
import { findUserById } from "@/lib/users";
import styles from "./page.module.css";

export const metadata: Metadata = {
  description,
  alternates: { canonical: "/" },
  openGraph: { ...baseOpenGraph, title: siteTitle, description, url: "/" },
};

export const viewport = appViewport;

/** Home's folders, before they were apps (docs/decisions/0025), and the app each is now. */
const folderApps: Record<string, string> = { couples: "/calendar", health: "/fitness" };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// / (docs/decisions/0014, 0016, 0025). Logged out, the website's front page
// (FrontPage, in SiteFrame): what the site is, Sign up, the apps in three
// groups, How it works and Add to Home Screen; `next` is set when the user was sent here from a
// protected page (proxy.ts): Log in and Sign up return there, and for an app
// its prompt opens. Logged in, in the user's theme, without a top bar: who is
// here at the top (ProfileHeader: the picture, the name, the username and
// Account settings), then the apps, Planner, Trackers and Fitness (AppGrid,
// docs/decisions/0025), each with what is waiting in it (lib/badges.ts), and under them the days until the events
// they pinned (Countdowns) and what today has for them (HomeToday). The build's version,
// Privacy, Report a bug and Add to Home Screen are at the bottom of the page, however little is above them.
export default async function Home({ searchParams }: PageProps<"/">) {
  const session = await getSession();
  const user = session ? await findUserById(session.user.id) : null;
  const query = await searchParams;

  if (!user) {
    const next = safeNextPath(query.next);
    return (
      <SiteFrame theme={defaultTheme} user={null} next={next} current="home">
        <FrontPage next={next} deleted={query.account === "deleted"} />
      </SiteFrame>
    );
  }

  // Old links to a folder of home (?p=folder:couples): its app now.
  const folder = [query.p ?? []].flat().find((panel) => panel.startsWith("folder:"));
  // Trackers opens on the part last open on this device: TV Shows, Movies or Books.
  const trackersHref = lastTracker((await cookies()).get(lastTrackerCookie)?.value);
  if (folder) redirect(folder === "folder:trackers" ? trackersHref : (folderApps[folder.slice(7)] ?? "/"));

  // The image's Docker Hub version tag (Dockerfile, deploy.yml); unset outside the image.
  const version = process.env.APP_VERSION ?? "dev";
  const [badges, today] = await Promise.all([homeBadges(user.id), readHomeToday(user.id)]);
  // Nothing in Today is someone new: the icons say what is in each app.
  const isNew = !!today && !today.events && !today.tasks && !today.shows && !today.fitness;
  const planner = badges.tasks + badges.changes;
  const trackers = badges.shows + badges.social;
  const counts: Record<HomeAppId, [number, string]> = {
    planner: [planner, `${planner} waiting`],
    trackers: [trackers, `${trackers} new`],
    fitness: [badges.fitness, plural(badges.fitness, "supplement to take", "supplements to take")],
  };
  const gridApps: GridApp[] = homeApps.map((app) => {
    const [badge, badgeLabel] = counts[app.id];
    const href = app.id === "trackers" ? trackersHref : app.href;
    // Opening Planner without a group makes one (openPlanner): not for only looking at home.
    return { app, href, badge, badgeLabel, ahead: app.id !== "planner" || badges.hasGroup };
  });

  return (
    <AppFrame theme={user.themePreference} username={user.username} name={user.name} avatarUrl={user.avatarUrl} bare>
      <OfflineSupport />
      <FreshCounts />
      <WaitingElsewhere userId={user.id} />
      <div className={styles.view}>
        {!user.emailVerified && <VerifyNote email={user.email} />}
        <div className={styles.launcher}>
          <ProfileHeader username={user.username} name={user.name} avatarUrl={user.avatarUrl} />
          <AppGrid apps={gridApps} explain={isNew} />
          {today && <Countdowns countdowns={today.countdowns} />}
          {today && <HomeToday today={today} />}
        </div>
        {/* Which build is live (for whoever deploys it, so out of the way), how the data is kept, and where to say what's broken. */}
        <footer className={styles.footer}>
          Version {version} · <Link href="/privacy">Privacy</Link> · <Link href="/report-bug">Report a bug</Link>
          {/* Not in the app it makes. */}
          <span className={styles.browserOnly}>
            {" "}
            · <Link href="/home-screen">Add to Home Screen</Link>
          </span>
        </footer>
      </div>
    </AppFrame>
  );
}
