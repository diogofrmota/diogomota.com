"use client";
import { useRouter } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { AppFrame, type AppTab } from "@/components/common/AppShell";
import type { Theme } from "@/lib/themes";
import { AppViewContext, useAppViewHistory, type AppViewState } from "@/hooks/useAppView";
import type { SocialProfile } from "@/lib/social-types";
import { Profile } from "./Profile";
import { ProfilePanels } from "./ProfilePanels";
import { useSocialData, type SocialApp } from "./social-data";
import { useRequestCount } from "./useFriends";

type FriendProfileProps = {
  app: SocialApp;
  /** The app's name, which names its tab bar. */
  name: string;
  /** The name in the top bar, when the app is one part of another (Trackers): `name` without it. */
  title?: string;
  /** The app's tabs, without their views: the first is the app's own path. */
  tabs: Omit<AppTab, "view">[];
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  /** The panels open over it as the page loads (?p=). */
  initial: AppViewState;
  version: string;
  profileId: string;
};

/**
 * A friend's profile (/shows/profile/id, /books/profile/id): the app's frame
 * and tabs around it, each tab a link back into the app. A title or a book opens
 * over it, with its app's data loaded only then (ProfilePanels), and closing it
 * is back here. ‹ Back in the top bar goes back to where it was
 * opened from (the Friends list, a title, the activity), or to your own
 * profile when the page was loaded here (the web app on a phone has no
 * browser Back). Profiles live only in memory, never kept offline.
 */
export function FriendProfile(props: FriendProfileProps) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ProfileFrame {...props} />
    </QueryClientProvider>
  );
}

const bothApps = ["shows", "books"] as const;
const profileViews = ["profile"];

function ProfileFrame({ app, name, title, tabs, user, theme, initial, version, profileId }: FriendProfileProps) {
  const appView = useAppViewHistory(`/${app}/profile/${profileId}`, profileViews, initial);
  // The same answer as Profile shows: for the panel of a book of theirs.
  const { data: profile } = useSocialData<SocialProfile>(`/profiles/${profileId}`);
  const router = useRouter();
  const requests = useRequestCount(0);
  const own = profileId === user.id;
  return (
    <AppFrame
      theme={theme}
      username={user.username}
      name={user.name}
      avatarUrl={user.avatarUrl}
      appName={title}
      back={{ label: "Back", href: `/${app}/profile`, history: true }}
      nav={{
        label: name,
        tabs: tabs.map((tab) => (tab.id === "profile" ? { ...tab, ...requests } : tab)),
        current: own ? "profile" : "",
        onSelect: (id) => router.push(id === tabs[0].id ? `/${app}` : `/${app}/${id}`),
      }}
    >
      <AppViewContext value={appView}>
        <Profile app={app} personId={profileId} own={own} username={user.username} />
        <ProfilePanels
          of={bothApps}
          userId={user.id}
          version={version}
          theme={theme}
          friendBooks={profile?.books.items}
        />
      </AppViewContext>
    </AppFrame>
  );
}
