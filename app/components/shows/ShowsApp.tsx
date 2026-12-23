"use client";
import { AppShell } from "@/components/common/AppShell";
import { CompassIcon, LibraryIcon, UserIcon } from "@/components/common/icons";
import { SectionTabs } from "@/components/common/SectionTabs";
import { useAppView } from "@/hooks/useAppView";
import type { AppViewState } from "@/lib/app-views";
import type { Named } from "@/lib/names";
import { parseTitleKey, titleKey, type MediaType } from "@/lib/show-types";
import type { Theme } from "@/lib/themes";
import { FriendProfile } from "@/components/social/FriendProfile";
import { Profile } from "@/components/social/Profile";
import { useRequestCount } from "@/components/social/useFriends";
import { Discover } from "./Discover";
import { QuickActions } from "./QuickActions";
import { showsPath, ShowsTypeContext } from "./shows-data";
import { TitleDialog } from "./TitleDialog";
import { Watchlist } from "./Watchlist";

// The top panel: a title, or its quick actions.
function Panels() {
  const { panels, closePanel } = useAppView();
  const top = panels.at(-1);
  const title = top?.startsWith("title:") ? parseTitleKey(top.slice(6)) : null;
  const actions = top?.startsWith("actions:") ? parseTitleKey(top.slice(8)) : null;
  return (
    <>
      {title && <TitleDialog key={top} title={title} onClose={closePanel} />}
      {actions && <QuickActions key={top} title={actions} />}
    </>
  );
}

// Your profile, whose titles open their panel here, as the rest of Shows does.
function MyProfile({ username }: { username: string }) {
  const { openPanel } = useAppView();
  return <Profile app="shows" own username={username} onOpenTitle={(title) => openPanel(`title:${titleKey(title)}`)} />;
}

// Trackers' Movies and TV Shows (docs/decisions/0025), under its Movies | TV
// Shows | Books tabs: Library (what you're watching, planned and completed),
// Discover and Profile, as tabs, of movies (/movies) or TV shows (/shows). The
// view and its open panels are in the URL: /shows/discover?p=title:tv:1396.
export function ShowsApp({
  type = "tv",
  user,
  theme,
  initial,
  friendRequests = 0,
  profileId,
}: {
  /** Movies (/movies) or TV shows (/shows). */
  type?: MediaType;
  user: Named & { id: string; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  /** The friend requests waiting as the page rendered, counted on Profile's tab. */
  friendRequests?: number;
  /** A friend's profile (/shows/profile/id), in the app's frame. */
  profileId?: string;
}) {
  if (profileId)
    return (
      <FriendProfile
        app="shows"
        name="Movies & TV Shows"
        title="Trackers"
        tabs={[
          { id: "library", label: "Library", icon: <LibraryIcon /> },
          { id: "discover", label: "Discover", icon: <CompassIcon /> },
          { id: "profile", label: "Profile", icon: <UserIcon /> },
        ]}
        user={user}
        theme={theme}
        profileId={profileId}
      />
    );
  return <MyShows type={type} user={user} theme={theme} initial={initial} friendRequests={friendRequests} />;
}

// Shows itself, with its data around it (ShowsData), which a friend's profile doesn't have.
function MyShows({
  type,
  user,
  theme,
  initial,
  friendRequests,
}: {
  type: MediaType;
  user: Named & { avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  friendRequests: number;
}) {
  const requests = useRequestCount(friendRequests);
  const basePath = showsPath(type);
  return (
    <ShowsTypeContext value={type}>
      <AppShell
        name="Movies & TV Shows"
        title="Trackers"
        sections={
          <SectionTabs
            of="trackers"
            current={basePath}
            sameViews={{ parts: ["/movies", "/shows"], first: "library" }}
            hiddenOn={["profile"]}
          />
        }
        basePath={basePath}
        initial={initial}
        username={user.username}
        userName={user.name}
        avatarUrl={user.avatarUrl}
        theme={theme}
        tabs={[
          { id: "library", label: "Library", icon: <LibraryIcon />, view: <Watchlist /> },
          { id: "discover", label: "Discover", icon: <CompassIcon />, view: <Discover /> },
          {
            id: "profile",
            label: "Profile",
            icon: <UserIcon />,
            view: <MyProfile username={user.username} />,
            ...requests,
          },
        ]}
      >
        <Panels />
      </AppShell>
    </ShowsTypeContext>
  );
}
