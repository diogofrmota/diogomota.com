"use client";

import { Activity, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppViewContext, useAppViewHistory, type AppViewState } from "@/hooks/useAppView";
import type { Look, Theme } from "@/lib/themes";
import { openOut, turned, turnedTo, type Direction } from "./arrival";
import { TopBar, type BackTarget } from "./HeaderTabs";
import { scrollToTop } from "./motion";
import { InFrame, OfflineNotice } from "./OfflineNotice";
import { OfflineSupport } from "./OfflineSupport";
import { WaitingChanges } from "./WaitingChanges";
import { ThemeColor } from "./ThemeColor";
import styles from "./AppShell.module.css";
import themeStyles from "./themes.module.css";

export type AppTab = {
  /** Unique within the app; the path of its view (/shows/discover) and saved in history entries (useAppView). */
  id: string;
  label: string;
  /** With its label in the tab bar: over it on a phone, beside it on a wider screen (an app with one view has no tabs). */
  icon: React.ReactNode;
  view: React.ReactNode;
  /** What is waiting in it, on its icon, and what that is, read out: 2 "due". */
  count?: number;
  counts?: string;
};

/**
 * A tab of the tab bar: one of the app's views, or (with `href`) another page,
 * as Planner's Calendar, Tasks and Recipes are each other's tabs.
 */
export type NavTab = Pick<AppTab, "id" | "label" | "icon" | "count" | "counts"> & {
  /** The page it opens: a link, rather than a view of this page. */
  href?: string;
};

/** What the tab bar needs to show the tabs and switch between them. */
export type TabNavProps = {
  /** Names the navigation landmark: the app's name. */
  label: string;
  tabs: readonly NavTab[];
  current: string;
  onSelect: (id: string) => void;
};

const mainId = "main";

/**
 * The first Tab of a page: past the top bar, to what the page is for. Shown only
 * with the focus. It moves the focus itself: following the # would be another entry
 * in the history the views keep (hooks/useAppView.ts).
 */
function SkipLink() {
  return (
    <a
      href={`#${mainId}`}
      className={styles.skip}
      onClick={(event) => {
        event.preventDefault();
        document.getElementById(mainId)?.focus();
      }}
    >
      Skip to content
    </a>
  );
}

/**
 * The frame of the apps and every page around them (/ logged in, /account, the
 * login pages, /privacy, an invite, the group's settings, the 404), in the
 * user's theme, with a top bar (HeaderTabs' TopBar): ‹ Home on the left (to /:
 * logged in, the profile and the apps; logged out, the front page), the
 * app's name in an app, and the user's picture on the right, the way to
 * Account (Planner's bell and gear before it). An app with views of its own
 * has its tabs in it too: in a pill floating at the bottom of a phone's screen, within reach of a thumb, and
 * in the middle of the bar on a wider one. In an app (its tabs, or its one view, as Calendar's)
 * the page has the whole width; without (/account and the rest) it is a
 * centered column. `bare` leaves the bar
 * out: on / logged in, whose profile and apps are the way to everything,
 * and on the error page, which can't tell who is logged in.
 */
export function AppFrame({
  theme,
  look,
  username,
  name,
  avatarUrl,
  current,
  inApp = false,
  appName,
  bare = false,
  back,
  beside,
  nav,
  children,
  overlay,
}: {
  theme: Theme;
  /** An app's own colors on the theme (themes.module.css). */
  look?: Look;
  /** Null when logged out: no Account in the top bar. */
  username: string | null;
  /** The user's name, for the initials in Account's picture without one. */
  name?: string | null;
  /** The user's profile picture, Account's in the top bar (lib/users.ts). */
  avatarUrl?: string | null;
  /** On /account, which the top bar doesn't link to. */
  current?: "account";
  /** An app's page: its name in the top bar, and its tabs (nav). */
  inApp?: boolean;
  /** The app, named in the top bar: its tabs' name (nav's label) without it. */
  appName?: React.ReactNode;
  bare?: boolean;
  /** Where the top bar's link on the left goes: ‹ Home without it. */
  back?: BackTarget;
  /** On the right of the top bar, before Account: Planner's notifications and group settings. */
  beside?: React.ReactNode;
  nav?: TabNavProps;
  /** The page, in <main>. */
  children: React.ReactNode;
  /** Over the page, such as the app's dialogs. */
  overlay?: React.ReactNode;
}) {
  const app = inApp || !!nav;
  const tabs = !bare && !!nav && nav.tabs.length > 1;
  // Opened from its icon on home, an app opens out of it (arrival.ts).
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (app) openOut(shell.current!);
  }, [app]);
  return (
    <div
      ref={shell}
      className={`${themeStyles.theme} ${styles.shell} ${nav ? "" : styles.withoutNav} ${bare ? "" : styles.withTopBar} ${tabs ? styles.withTabs : ""}`}
      data-theme={theme}
      data-look={look}
    >
      <ThemeColor theme={theme} look={look} />
      {!bare && <SkipLink />}
      {/* Before the page: sticky at the top, its tabs (if any) fixed to the bottom on a phone. */}
      {bare ? null : (
        <TopBar
          title={app ? (appName ?? nav?.label) : undefined}
          back={back}
          beside={beside}
          nav={nav}
          username={username}
          name={name}
          avatarUrl={avatarUrl}
          onAccount={current === "account"}
        />
      )}
      <main
        id={mainId}
        tabIndex={-1}
        className={`${styles.main} ${nav?.current === "calendar" ? styles.calendarMain : ""}`}
      >
        <OfflineNotice />
        <WaitingChanges />
        <InFrame value>{children}</InFrame>
      </main>
      {overlay}
    </div>
  );
}

// An app in the frame: the current view, and its tabs when it has more than
// one, under a top bar with ‹ Home (the way to the other apps) and Account.
// The view and the open panels are in the URL (useAppView), so Back, reload
// and links work.
//
// Views that are switched away from stay mounted but hidden (<Activity>), so
// they keep their state; their effects stop until they are shown again. The
// view shown slides in from the side of its tab (AppShell.module.css: a hidden
// view's animation starts again when it is shown): from the right for a tab
// further right, from the left for one further left. The switch itself is
// immediate, so nothing waits on the animation. A tab that is another page
// (`siblings`, `sections`) brings its page in from its side too (arrival.ts).
export function AppShell({
  name,
  basePath,
  initial,
  tabs,
  username,
  userName,
  avatarUrl,
  theme,
  look,
  title,
  back,
  beside,
  siblings,
  sections,
  hideNavigation = false,
  children,
}: {
  name: string;
  /** The app's path: /shows. Its views are under it: /shows/discover. */
  basePath: string;
  /** The view and panels of the URL the page was loaded on (the server reads them). */
  initial: AppViewState;
  /** The first tab is the default view. */
  tabs: readonly AppTab[];
  username: string;
  /** The user's name (`name` is the app's), for the initials in Account's picture without one. */
  userName: string | null;
  /** The user's profile picture, Account's in the top bar. */
  avatarUrl?: string | null;
  /** The user's saved theme, rendered by the server. It is changed in /account. */
  theme: Theme;
  /** The app's own colors on the theme (Fitness). */
  look?: Look;
  /** The app's name in the top bar, when its tabs are one part of it (Trackers' Shows): `name` without it. */
  title?: React.ReactNode;
  /** Where the top bar's link on the left goes: ‹ Home without it. */
  back?: BackTarget;
  /** On the right of the top bar, before Account: Planner's notifications and group settings. */
  beside?: React.ReactNode;
  /**
   * The tab bar, when its tabs are pages rather than this app's views (Planner:
   * Calendar, Tasks and Recipes, each its one view), this one's current.
   */
  siblings?: Omit<TabNavProps, "onSelect">;
  /** The app's parts, over its views (Trackers' Shows and Books: SectionTabs). */
  sections?: React.ReactNode;
  hideNavigation?: boolean;
  /** Shown over every view, such as the app's dialogs; can use useAppView(). */
  children?: React.ReactNode;
}) {
  const ids = useMemo(() => tabs.map((tab) => tab.id), [tabs]);
  const history = useAppViewHistory(basePath, ids, initial);
  const { view, setView: showView } = history;
  // Which side the next view comes in from: every switch of view, from the
  // tabs or from inside a view (a link to Discover), says.
  const [direction, setDirection] = useState<Direction>(turnedTo);
  useEffect(turned, []);
  const setView = useCallback(
    (next: string) => {
      if (next !== view) setDirection(ids.indexOf(next) > ids.indexOf(view) ? "forward" : "back");
      showView(next);
    },
    [ids, view, showView],
  );
  const appView = useMemo(() => ({ ...history, setView }), [history, setView]);

  function selectTab(id: string) {
    // The tab that is open: back to its top, as a phone's apps do.
    if (id === view) return scrollToTop();
    window.scrollTo(0, 0);
    setView(id);
  }

  const nav = siblings
    ? { ...siblings, onSelect: () => {} }
    : { label: name, tabs, current: view, onSelect: selectTab };
  return (
    <AppViewContext value={appView}>
      <OfflineSupport />
      <AppFrame
        theme={theme}
        look={look}
        username={username}
        name={userName}
        avatarUrl={avatarUrl}
        inApp
        appName={title ?? name}
        back={back}
        beside={beside}
        nav={hideNavigation ? undefined : nav}
        overlay={children}
      >
        {sections}
        <div className={styles.views} data-direction={direction}>
          {tabs.map((tab) => (
            <Activity key={tab.id} mode={tab.id === view ? "visible" : "hidden"}>
              {tab.view}
            </Activity>
          ))}
        </div>
      </AppFrame>
    </AppViewContext>
  );
}
