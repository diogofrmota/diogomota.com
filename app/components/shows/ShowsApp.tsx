"use client";
import { AppShell } from "@/components/common/AppShell";
import { CompassIcon, LibraryIcon, UserIcon } from "@/components/common/icons";
import { SectionTabs } from "@/components/common/SectionTabs";
import type { AppViewState } from "@/lib/app-views";
import type { Named } from "@/lib/names";
import type { MediaType } from "@/lib/show-types";
import type { FromFriends } from "@/lib/social-types";
import type { Theme } from "@/lib/themes";
import { FriendProfile } from "@/components/social/FriendProfile";
import { Profile } from "@/components/social/Profile";
import { ProfilePanels } from "@/components/social/ProfilePanels";
import { useFromFriends } from "@/components/social/useFriends";
import { HabitPanels } from "@/components/trackers/HabitPanels";
import { Discover } from "./Discover";
import { ShowsPanels } from "./Panels";
import { showsPath, ShowsTypeContext } from "./shows-data";
import { Watchlist } from "./Watchlist";

// Trackers' Movies and TV Shows (docs/decisions/0025), under its Movies | TV
// Shows | Books tabs: Library (what you're watching, planned and completed),
// Discover and Profile, as tabs, of movies (/movies) or TV shows (/shows). The
// view and its open panels are in the URL: /shows/discover?p=title:tv:1396.
export function ShowsApp({
  type = "tv",
  user,
  theme,
  initial,
  fromFriends,
  version,
  profileId,
}: {
  /** Movies (/movies) or TV shows (/shows). */
  type?: MediaType;
  user: Named & { id: string; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  /** What was waiting from friends as the page rendered, counted on Profile's tab. */
  fromFriends?: FromFriends;
  version: string;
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
        initial={initial}
        version={version}
        profileId={profileId}
      />
    );
  return (
    <MyShows type={type} user={user} theme={theme} initial={initial} fromFriends={fromFriends} version={version} />
  );
}

// Shows itself, with its data around it (ShowsData), which a friend's profile doesn't have.
function MyShows({
  type,
  user,
  theme,
  initial,
  fromFriends,
  version,
}: {
  type: MediaType;
  user: Named & { id: string; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  fromFriends?: FromFriends;
  version: string;
}) {
  const waiting = useFromFriends(fromFriends);
  const basePath = showsPath(type);
  return (
    <ShowsTypeContext value={type}>
      <AppShell
        name="Movies & TV Shows"
        title="Trackers"
        sections={<SectionTabs of="trackers" current={basePath} hiddenOn={["profile"]} />}
        basePath={basePath}
        initial={initial}
        username={user.username}
        userName={user.name}
        avatarUrl={user.avatarUrl}
        theme={theme}
        tabs={[
          { id: "library", label: "Library", icon: <LibraryIcon />, view: <Watchlist userId={user.id} /> },
          { id: "discover", label: "Discover", icon: <CompassIcon />, view: <Discover /> },
          {
            id: "profile",
            label: "Profile",
            icon: <UserIcon />,
            view: <Profile app="shows" own username={user.username} />,
            ...waiting,
          },
        ]}
      >
        <ShowsPanels />
        <HabitPanels />
        <ProfilePanels of={["books"]} userId={user.id} version={version} theme={theme} />
      </AppShell>
    </ShowsTypeContext>
  );
}
