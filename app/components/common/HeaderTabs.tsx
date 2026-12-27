"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar } from "./Avatar";
import { ChevronLeftIcon } from "./icons";
import { LinkPending } from "./LinkPending";
import { CountBadge, IconSwap, pulse, scrollToTop, SegmentThumb } from "./motion";
import { InlineSpinner } from "./Spinner";
import { useTabLinks } from "./useTabLinks";

import type { NavTab, TabNavProps } from "./AppShell";
import shell from "./AppShell.module.css";
import ui from "./ui.module.css";

/** Where the top bar's link on the left goes: home, or (on a friend's profile) back. */
export type BackTarget = {
  label: string;
  href: string;
  /** Back in the history when the page was opened from another of the site's, `href` when it was loaded here. */
  history?: boolean;
};

const home: BackTarget = { label: "Home", href: "/" };

/** Whether this page is the one the browser loaded, not one reached from another page of the site. */
function loadedHere() {
  const [entry] = performance.getEntriesByType("navigation");
  return !entry || entry.name === location.href;
}

/** ‹ Home (or ‹ Back), on the left of the top bar. */
function BackLink({ back }: { back: BackTarget }) {
  const router = useRouter();
  return (
    <Link
      href={back.href}
      className={shell.back}
      onClick={(event) => {
        if (!back.history || loadedHere()) return;
        event.preventDefault();
        router.back();
      }}
    >
      <LinkPending icon={<ChevronLeftIcon />} />
      <span className={shell.backLabel}>{back.label}</span>
    </Link>
  );
}

/** What marks the current tab: a phone's thumb behind it, a wide screen's underline. One per tab bar (its layoutId), sliding from tab to tab. */
function Marker({ bar }: { bar: string }) {
  return <SegmentThumb layoutId={`tab:${bar}`} className={shell.marker} />;
}

/** A tab's icon, with what is waiting in it on its corner, and its name, which says that count too. */
function TabFace({ tab, icon }: { tab: NavTab; icon: React.ReactNode }) {
  return (
    <>
      <span aria-hidden="true">
        {icon}
        <CountBadge count={tab.count ?? 0} className={shell.tabCount} />
      </span>
      {tab.label}
      {!!tab.count && (
        <span className={ui.srOnly}>
          {" "}
          ({tab.count} {tab.counts})
        </span>
      )}
    </>
  );
}

/**
 * An app's tabs, each its icon and name: in a pill floating at the bottom of a
 * phone's screen, in the middle of the top bar on a wider one
 * (AppShell.module.css). For an app with views of its own to switch between, or
 * (tabs with an `href`, as Planner's) pages to go to (useTabLinks), the icon of one
 * that takes a moment to load turning into a spinner. Either way the marker slides
 * to the tab pressed at once, and its icon gives a beat.
 */
function TabBar({ label, tabs, current, onSelect }: TabNavProps) {
  const { shown, loading, go } = useTabLinks(
    current,
    tabs.map((tab) => tab.id),
  );
  const beat = (tab: Element) => pulse(tab.querySelector("svg"), 1.15);
  return (
    <nav aria-label={label} className={shell.tabBar}>
      <ul>
        {tabs.map((tab) => (
          <li key={tab.id}>
            {tab.href ? (
              <Link
                href={tab.href}
                // Loaded ahead, whole: the tap then only draws it. What it says of now, the page checks itself.
                prefetch
                aria-current={tab.id === current ? "page" : undefined}
                data-tab={tab.id}
                data-on={tab.id === shown || undefined}
                onClick={(event) => {
                  if (tab.id !== current) return beat(event.currentTarget);
                  // Already there: nothing to load, so back to its top, as a phone's apps do.
                  event.preventDefault();
                  scrollToTop();
                }}
                onNavigate={(event) => go(event, tab.id, tab.href!)}
              >
                <TabFace
                  tab={tab}
                  icon={
                    <IconSwap swapKey={loading === tab.id ? "pending" : "icon"}>
                      {loading === tab.id ? <InlineSpinner /> : tab.icon}
                    </IconSwap>
                  }
                />
                {tab.id === shown && <Marker bar={label} />}
              </Link>
            ) : (
              <button
                type="button"
                aria-current={tab.id === current ? "page" : undefined}
                data-tab={tab.id}
                data-on={tab.id === shown || undefined}
                onClick={(event) => {
                  if (tab.id !== current) beat(event.currentTarget);
                  onSelect(tab.id);
                }}
              >
                <TabFace tab={tab} icon={tab.icon} />
                {tab.id === shown && <Marker bar={label} />}
              </button>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * The top bar of the apps and the pages around them (AppFrame): ‹ Home on the
 * left (‹ Back on a friend's profile), then the app's name in an app; on the
 * right, the user's picture, the way to Account (not on /account itself, nor
 * logged out), with what goes beside it before it (Planner's bell and gear).
 * An app's tabs, when it has more than one, are in it too:
 * on a phone they float at the bottom of the screen, within reach of a
 * thumb; on a wider screen, they are in the middle of the bar.
 */
export function TopBar({
  title,
  back = home,
  beside,
  nav,
  username,
  name,
  avatarUrl,
  onAccount = false,
}: {
  /** The app's name (Planner's: the group shown, for someone in several); none on the pages around the apps, whose heading is just under it. */
  title?: React.ReactNode;
  back?: BackTarget;
  /** On the right, before Account: Planner's notifications and group settings. */
  beside?: React.ReactNode;
  nav?: TabNavProps;
  /** Null when logged out: no Account. */
  username: string | null;
  name?: string | null;
  avatarUrl?: string | null;
  /** On /account: no link to it. */
  onAccount?: boolean;
}) {
  return (
    <header className={shell.topBar}>
      <div className={shell.lead}>
        <BackLink back={back} />
        {title && <span className={shell.title}>{title}</span>}
      </div>
      {nav && nav.tabs.length > 1 && <TabBar {...nav} />}
      <div className={shell.trail}>
        {beside}
        {username && !onAccount && (
          // Named by hidden text, not aria-label: the initials it shows aren't its name.
          <Link href="/account" className={shell.account}>
            <Avatar username={username} name={name} url={avatarUrl} className={shell.navAvatar} />
            <span className={ui.srOnly}>Account</span>
          </Link>
        )}
      </div>
    </header>
  );
}
