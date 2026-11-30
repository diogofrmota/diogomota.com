import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import type { GridApp } from "@/components/site/AppGrid";
import { SharedHome } from "@/components/shared/SharedHome";
import { appViewport, appsOf, homeApps } from "@/lib/apps";
import { homeBadges } from "@/lib/badges";
import { readSpace } from "@/lib/spaces";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "Shared", robots: { index: false } };
export const viewport = appViewport;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// Shared (docs/decisions/0025), opened from its icon on home: its three apps,
// Calendar, Tasks and Recipes, as blocks, each with what is waiting in it, and
// the way to the group's settings (/couples). Without a group, creating or
// joining one.
export default async function SharedPage() {
  const { id } = await requireUser("/shared");
  const [user, space, badges] = await Promise.all([findUserById(id), readSpace(id), homeBadges(id)]);
  if (!user) notFound();
  const counts: Record<string, [number, string]> = {
    "/tasks": [badges.tasks, plural(badges.tasks, "task due", "tasks due")],
    "/recipes": [badges.recipes, `${badges.recipes} to buy`],
  };
  const shared = homeApps.find((app) => app.id === "shared")!;
  const blocks: GridApp[] = appsOf(shared).map((app) => {
    const [badge, badgeLabel] = counts[app.href] ?? [0, ""];
    return { app, href: app.href, badge, badgeLabel };
  });
  return (
    <SharedHome
      user={{ username: user.username, name: user.name, avatarUrl: user.avatarUrl }}
      theme={user.themePreference}
      inGroup={!!space}
      blocks={blocks}
    />
  );
}
