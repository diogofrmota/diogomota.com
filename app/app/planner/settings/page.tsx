import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { AppFrame } from "@/components/common/AppShell";
import { OfflineSupport } from "@/components/common/OfflineSupport";
import { CouplesSettingsPage } from "@/components/shared/CouplesSettings";
import { appViewport, plannerBack } from "@/lib/apps";
import { readSpace } from "@/lib/spaces";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "group settings", robots: { index: false } };
export const viewport = appViewport;

// Planner's settings (docs/decisions/0023, 0027, 0029), opened from the gear
// before Account in Planner's apps: the group's members, inviting your
// partner, the calendar's import and subscription, recent activity and
// leaving. It was at /couples, and Calendar's Settings tab before that
// (/shared/settings): both redirect here (next.config.ts). In the frame of the pages around the apps, as /account is:
// ‹ Planner (back to the app it was opened from) and Account.
// Without a group, creating or joining one.
export default async function PlannerSettingsPage() {
  const { id } = await requireUser("/planner/settings");
  const [user, space] = await Promise.all([findUserById(id), readSpace(id)]);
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
      <CouplesSettingsPage userId={user.id} initialSpace={space} version={process.env.APP_VERSION ?? "dev"} />
    </AppFrame>
  );
}
