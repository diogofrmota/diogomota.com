import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import { OfflineSupport } from "@/components/common/OfflineSupport";
import { AppGrid, type GridApp } from "@/components/site/AppGrid";
import { FreshCounts } from "@/components/site/FreshCounts";
import { FrontPage } from "@/components/site/FrontPage";
import { ProfileHeader } from "@/components/site/ProfileHeader";
import { SiteFrame } from "@/components/site/SiteFrame";
import { VerifyNote } from "@/components/site/VerifyNote";
import { appViewport, homeApps, type HomeAppId } from "@/lib/apps";
import { homeBadges } from "@/lib/badges";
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
const folderApps: Record<string, string> = { couples: "/calendar", trackers: "/movies", health: "/fitness" };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// / (docs/decisions/0014, 0016, 0025). Logged out, the website's front page
// (FrontPage, in SiteFrame): what the site is, Sign up, the apps in three
// groups, How it works and Add to Home Screen; `next` is set when the user was sent here from a
// protected page (proxy.ts): Log in and Sign up return there, and for an app
// its prompt opens. Logged in, in the user's theme, without a top bar: who is
// here at the top (ProfileHeader: the picture, the name, the username and
// Account settings), then the apps, Planner, Trackers and Fitness (AppGrid,
// docs/decisions/0025), each with what is waiting in it (lib/badges.ts). The build's version,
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
  if (folder) redirect(folderApps[folder.slice(7)] ?? "/");

  // The image's Docker Hub version tag (Dockerfile, deploy.yml); unset outside the image.
  const version = process.env.APP_VERSION ?? "dev";
  const badges = await homeBadges(user.id);
  const planner = badges.tasks;
  const trackers = badges.shows + badges.social;
  const counts: Record<HomeAppId, [number, string]> = {
    planner: [planner, `${planner} waiting`],
    trackers: [trackers, `${trackers} new`],
    fitness: [badges.fitness, plural(badges.fitness, "supplement to take", "supplements to take")],
  };
  const gridApps: GridApp[] = homeApps.map((app) => {
    const [badge, badgeLabel] = counts[app.id];
    return { app, href: app.href, badge, badgeLabel };
  });

  return (
    <AppFrame theme={user.themePreference} username={user.username} name={user.name} avatarUrl={user.avatarUrl} bare>
      <OfflineSupport />
      <FreshCounts />
      <div className={styles.view}>
        {!user.emailVerified && <VerifyNote email={user.email} />}
        <div className={styles.launcher}>
          <ProfileHeader username={user.username} name={user.name} avatarUrl={user.avatarUrl} />
          <AppGrid apps={gridApps} />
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
