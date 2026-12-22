"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { AppFrame } from "@/components/common/AppShell";
import { OfflineSupport } from "@/components/common/OfflineSupport";
import type { Theme } from "@/lib/themes";
import { CouplesWelcome } from "./CouplesWelcome";

/**
 * An app of Planner with its own data (Recipes), before there is a group:
 * creating or joining one, in Planner's frame (Planner in the top bar) with no
 * tabs yet, as Calendar and Tasks show it. Once in one, the page is loaded again, with
 * the app (its server render reads the group).
 */
export function GroupWelcomePage({
  username,
  avatarUrl,
  theme,
}: {
  username: string;
  avatarUrl: string | null;
  theme: Theme;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <>
      <OfflineSupport />
      <AppFrame theme={theme} username={username} avatarUrl={avatarUrl} inApp appName="Planner">
        <CouplesWelcome onJoined={() => startTransition(() => router.refresh())} busy={pending} />
      </AppFrame>
    </>
  );
}
