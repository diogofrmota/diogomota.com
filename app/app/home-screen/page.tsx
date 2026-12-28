import type { Metadata } from "next";
import { getUser } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import ui from "@/components/common/ui.module.css";
import { HomeScreenGuide } from "@/components/site/HomeScreenGuide";
import { SiteFrame } from "@/components/site/SiteFrame";
import { appViewport } from "@/lib/apps";
import { defaultTheme } from "@/lib/themes";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "add to home screen",
  description: "How to put diogomota.com on your phone's Home Screen, on an iPhone or Android.",
  // The same guide is on the front page, which is the one to find.
  robots: { index: false },
};

export const viewport = appViewport;

// Add to Home Screen on a page of its own, linked from home's footer and
// Account: the guide says to log in first, and the front page, where it also
// is, is only there logged out. In the frames /privacy and /report-bug use.
export default async function HomeScreenPage() {
  const user = await getUser();
  const page = (
    <article className={`${styles.page} ${user ? "" : styles.inSite}`}>
      <h1 className={ui.heading}>Add to Home Screen</h1>
      <p className={ui.muted}>Then it opens from your Home Screen like an app of its own, full screen.</p>
      <HomeScreenGuide heading="h2" />
    </article>
  );
  if (!user)
    return (
      <SiteFrame theme={defaultTheme} user={null}>
        {page}
      </SiteFrame>
    );
  return (
    <AppFrame theme={user.themePreference} username={user.username} name={user.name} avatarUrl={user.avatarUrl}>
      {page}
    </AppFrame>
  );
}
