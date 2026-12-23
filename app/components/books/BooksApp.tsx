"use client";

import { useMemo } from "react";
import { AppShell } from "@/components/common/AppShell";
import { CompassIcon, LibraryIcon, UserIcon } from "@/components/common/icons";
import { QueryProvider } from "@/components/common/QueryProvider";
import { SectionTabs } from "@/components/common/SectionTabs";
import { UndoToast } from "@/components/common/Undo";
import { FriendProfile } from "@/components/social/FriendProfile";
import { Profile } from "@/components/social/Profile";
import { useRequestCount } from "@/components/social/useFriends";
import { useAppView } from "@/hooks/useAppView";
import type { AppViewState } from "@/lib/app-views";
import type { Theme } from "@/lib/themes";
import { BookActions } from "./BookActions";
import { BookDialog } from "./BookDialog";
import { BookForm } from "./BookForm";
import { ShelvesProvider, useShelves } from "./books-data";
import { Discover } from "./Discover";
import { Library } from "./Library";

const catalogIdPattern = /^OL\d+W$/;

// The panels, as Shows': the top one shows. Their ids:
// "book:<id>", "work:OL…W", "actions:<id>" and "new".
function Panels() {
  const { panels, closePanel } = useAppView();
  const { undo } = useShelves();
  const top = panels.at(-1) ?? "";
  // "book:<id>" is the kind "book" and the id; "new" has no id.
  const [kind, id = ""] = top.split(/:(.*)/);
  return (
    <>
      {kind === "book" && <BookDialog key={top} bookId={id} onClose={closePanel} />}
      {kind === "work" && catalogIdPattern.test(id) && <BookDialog key={top} catalogId={id} onClose={closePanel} />}
      {kind === "actions" && <BookActions key={top} id={id} />}
      {kind === "new" && <BookForm key={top} />}
      <UndoToast undo={undo} />
    </>
  );
}

// Trackers' Books (docs/decisions/0025), under its Movies | TV Shows | Books tabs:
// Library (Currently Reading, Want to Read, Finished), Discover and Profile,
// as tabs, as Shows'. The view and its open panels are in the URL:
// /books/discover?p=work:OL893414W.
export function BooksApp({
  user,
  theme,
  initial,
  friendRequests = 0,
  version,
  profileId,
}: {
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  /** The friend requests waiting as the page rendered, counted on Profile's tab. */
  friendRequests?: number;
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
        profileId={profileId}
      />
    );
  return (
    <QueryProvider app="books" userId={user.id} version={version} theme={theme}>
      <ShelvesProvider>
        <MyBooks user={user} theme={theme} initial={initial} friendRequests={friendRequests} />
      </ShelvesProvider>
    </QueryProvider>
  );
}

// Books itself, with its data around it.
function MyBooks({
  user,
  theme,
  initial,
  friendRequests,
}: {
  user: { username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  friendRequests: number;
}) {
  const requests = useRequestCount(friendRequests);
  const tabs = useMemo(
    () => [
      { id: "library", label: "Library", icon: <LibraryIcon />, view: <Library /> },
      { id: "discover", label: "Discover", icon: <CompassIcon />, view: <Discover /> },
      {
        id: "profile",
        label: "Profile",
        icon: <UserIcon />,
        view: <Profile app="books" own username={user.username} />,
        ...requests,
      },
    ],
    [user.username, requests],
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
      <Panels />
    </AppShell>
  );
}
