import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import { OfflineSupport } from "@/components/common/OfflineSupport";
import { NotificationsPage } from "@/components/planner/NotificationsPage";
import { appViewport, plannerBack } from "@/lib/apps";
import { openPlanner } from "@/lib/groups";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "notifications", robots: { index: false } };
export const viewport = appViewport;

// Planner's notifications (docs/decisions/0030), opened from the bell before its
// gear: what the others in the user's groups changed, turning notifications on on
// this device, and what to be told. In the frame of the pages around the apps, as
// the group's settings are.
export default async function PlannerNotificationsPage() {
  const { id } = await requireUser("/planner/notifications");
  // First: with no group yet, it makes one.
  const { group, groups } = await openPlanner(id);
  const user = await findUserById(id);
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
      <NotificationsPage
        userId={user.id}
        groupId={group.id}
        severalGroups={groups.length > 1}
        version={process.env.APP_VERSION ?? "dev"}
      />
    </AppFrame>
  );
}
