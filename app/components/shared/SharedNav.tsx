"use client";

import Link from "next/link";
import type { NavTab, TabNavProps } from "@/components/common/AppShell";
import { BookIcon, CalendarIcon, SettingsIcon, TasksIcon } from "@/components/common/icons";
import { LinkPending } from "@/components/common/LinkPending";
import shell from "@/components/common/AppShell.module.css";
import ui from "@/components/common/ui.module.css";

/** Planner's apps, which are each other's tabs (docs/decisions/0027). */
const sharedTabs: readonly NavTab[] = [
  { id: "calendar", label: "Calendar", icon: <CalendarIcon />, href: "/calendar" },
  { id: "tasks", label: "Tasks", icon: <TasksIcon />, href: "/tasks" },
  { id: "recipes", label: "Recipes", icon: <BookIcon />, href: "/recipes" },
];

/**
 * Planner's tab bar, in Calendar, Tasks and Recipes alike (AppShell's
 * `siblings`): along the bottom of a phone, in the top bar on a wider screen,
 * as an app's own views are; `current` is the one open. Tasks counts the ones
 * due (`tasksDue`), as home's icon does.
 */
export const sharedNav = (current: "calendar" | "tasks" | "recipes", tasksDue = 0): Omit<TabNavProps, "onSelect"> => ({
  label: "Planner",
  tabs: sharedTabs.map((tab) => (tab.id === "tasks" && tasksDue ? { ...tab, count: tasksDue, counts: "due" } : tab)),
  current,
});

/** The group's settings (/planner/settings), a gear on the right of Planner's top bar, before Account. */
export function GroupSettingsLink() {
  return (
    <Link href="/planner/settings" className={shell.barIcon}>
      <LinkPending icon={<SettingsIcon />} />
      <span className={ui.srOnly}>Group settings</span>
    </Link>
  );
}
