import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { CalendarApp } from "@/components/planner/PlannerApp";
import { appViewport } from "@/lib/apps";
import { calendarViews, viewFromParams } from "@/lib/app-views";
import { tasksDue } from "@/lib/badges";
import { unseenChanges } from "@/lib/notifications";
import { bringable, openPlanner } from "@/lib/groups";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "Calendar", robots: { index: false } };
export const viewport = appViewport;

// /calendar (Planner's first tab: /planner redirects here, next.config.ts), with the
// open panels in ?p= (hooks/useAppView.ts): the server renders the panels of
// the URL. It opens ready to use: someone without a group gets one of their own (openPlanner).
// ?group= opens that one of theirs first (a notification's link).
export default async function CalendarPage({ searchParams }: PageProps<"/calendar">) {
  const { p, group: asked } = await searchParams;
  const initial = viewFromParams(calendarViews, undefined, p)!;
  const { id } = await requireUser("/calendar");
  // First: with no group yet, it makes one.
  const { group, groups } = await openPlanner(id, asked);
  const alone = group.members.length === 1;
  const [user, due, unseen, contents] = await Promise.all([
    findUserById(id),
    tasksDue(id),
    unseenChanges(id),
    alone ? bringable(id) : null,
  ]);
  if (!user) notFound();
  return (
    <CalendarApp
      user={user}
      initialGroup={group}
      groups={groups}
      initial={initial}
      tasksDue={due}
      unseen={unseen}
      used={!alone || !!contents}
      version={process.env.APP_VERSION ?? "dev"}
    />
  );
}
