import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import { OfflineSupport } from "@/components/common/OfflineSupport";
import { GroupSettingsPage, type OpenPart } from "@/components/planner/GroupSettings";
import { appViewport, plannerBack } from "@/lib/apps";
import { bringable, openPlanner } from "@/lib/groups";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "group settings", robots: { index: false } };
export const viewport = appViewport;

/** What a link can open the page with (?open=); anything else opens nothing. */
const parts: readonly OpenPart[] = ["calendars", "phone", "new-group", "join"];

// Planner's settings (docs/decisions/0023, 0027, 0029), opened from the gear
// before Account in Planner's apps: the group's name, its members, inviting more,
// the calendars it follows, the calendar's subscription, the user's other groups,
// recent activity and leaving. It was at /couples, and Calendar's Settings tab before that
// (/shared/settings): both redirect here (next.config.ts). In the frame of the pages around the apps, as /account is:
// ‹ Planner (back to the app it was opened from) and Account.
export default async function PlannerSettingsPage({ searchParams }: PageProps<"/planner/settings">) {
  const { id } = await requireUser("/planner/settings");
  // First: with no group yet, it makes one.
  const { group: asked, open } = await searchParams;
  const { group, groups } = await openPlanner(id, asked);
  const [user, bring] = await Promise.all([findUserById(id), bringable(id)]);
  if (!user) notFound();
  return (
    <AppFrame
      theme={user.themePreference}
      username={user.username}
      name={user.name}
      avatarUrl={user.avatarUrl}
      back={plannerBack}
    >
      <OfflineSupport />
      <GroupSettingsPage
        userId={user.id}
        initialGroup={group}
        groups={groups}
        bring={bring}
        open={parts.find((part) => part === open)}
        version={process.env.APP_VERSION ?? "dev"}
      />
    </AppFrame>
  );
}
