import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { TasksApp } from "@/components/planner/PlannerApp";
import { appViewport } from "@/lib/apps";
import { tasksViews, viewFromParams } from "@/lib/app-views";
import { tasksDue } from "@/lib/badges";
import { unseenChanges } from "@/lib/notifications";
import { openPlanner } from "@/lib/groups";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "Tasks", robots: { index: false } };
export const viewport = appViewport;

// /tasks (it was Calendar's Tasks tab, /shared/tasks, which redirects here:
// next.config.ts), with the open panels in ?p= (hooks/useAppView.ts): the
// server renders the panels of the URL. ?group= opens that one of the user's groups first (a notification's link).
export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const { p, group: asked } = await searchParams;
  const initial = viewFromParams(tasksViews, undefined, p)!;
  const { id } = await requireUser("/tasks");
  // First: with no group yet, it makes one.
  const { group, groups } = await openPlanner(id, asked);
  const [user, due, unseen] = await Promise.all([findUserById(id), tasksDue(id), unseenChanges(id)]);
  if (!user) notFound();
  return (
    <TasksApp
      user={user}
      initialGroup={group}
      groups={groups}
      initial={initial}
      tasksDue={due}
      unseen={unseen}
      version={process.env.APP_VERSION ?? "dev"}
    />
  );
}
