"use client";

import { useMemo } from "react";
import { AppShell } from "@/components/common/AppShell";
import { CompassIcon, LibraryIcon, UserIcon } from "@/components/common/icons";
import { QueryProvider } from "@/components/common/QueryProvider";
import { SectionTabs } from "@/components/common/SectionTabs";
import { FriendProfile } from "@/components/social/FriendProfile";
import { Profile } from "@/components/social/Profile";
import { ProfilePanels } from "@/components/social/ProfilePanels";
import { useFromFriends } from "@/components/social/useFriends";
import { HabitPanels } from "@/components/trackers/HabitPanels";
import type { AppViewState } from "@/lib/app-views";
import type { FromFriends } from "@/lib/social-types";
import type { Theme } from "@/lib/themes";
import { setupBooks, ShelvesProvider } from "./books-data";
import { Discover } from "./Discover";
import { Library } from "./Library";
import { BooksPanels } from "./Panels";

// Trackers' Books (docs/decisions/0025), under its TV Shows | Movies | Books tabs:
// Library (Currently Reading, Want to Read, Finished), Discover and Profile,
// as tabs, as Shows'. The view and its open panels are in the URL:
// /books/discover?p=work:OL893414W.
export function BooksApp({
  user,
  theme,
  initial,
  fromFriends,
  version,
  profileId,
}: {
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  /** What was waiting from friends as the page rendered, counted on Profile's tab. */
  fromFriends?: FromFriends;
  version: string;
  /** A friend's profile (/books/profile/id), in the app's frame. */
  profileId?: string;
}) {
  if (profileId)
    return (
      <FriendProfile
        app="books"
        name="Books"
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
    <QueryProvider app="books" userId={user.id} version={version} setup={setupBooks} theme={theme}>
      <ShelvesProvider>
        <MyBooks user={user} theme={theme} initial={initial} fromFriends={fromFriends} version={version} />
      </ShelvesProvider>
    </QueryProvider>
  );
}

// Books itself, with its data around it.
function MyBooks({
  user,
  theme,
  initial,
  fromFriends,
  version,
}: {
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  fromFriends?: FromFriends;
  version: string;
}) {
  const waiting = useFromFriends(fromFriends);
  const tabs = useMemo(
    () => [
      { id: "library", label: "Library", icon: <LibraryIcon />, view: <Library /> },
      { id: "discover", label: "Discover", icon: <CompassIcon />, view: <Discover /> },
      {
        id: "profile",
        label: "Profile",
        icon: <UserIcon />,
        view: <Profile app="books" own username={user.username} />,
        ...waiting,
      },
    ],
    [user.username, waiting],
  );
  return (
    <AppShell
      name="Books"
      title="Trackers"
      sections={<SectionTabs of="trackers" current="/books" hiddenOn={["profile"]} />}
      basePath="/books"
      initial={initial}
      username={user.username}
      userName={user.name}
      avatarUrl={user.avatarUrl}
      theme={theme}
      tabs={tabs}
    >
      <BooksPanels />
      <HabitPanels />
      <ProfilePanels of={["shows"]} userId={user.id} version={version} theme={theme} />
    </AppShell>
  );
}
