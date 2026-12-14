"use client";

import Link from "next/link";
import type { NavTab, TabNavProps } from "@/components/common/AppShell";
import { BookIcon, CalendarIcon, SettingsIcon, TasksIcon } from "@/components/common/icons";
import { LinkPending } from "@/components/common/LinkPending";
import shell from "@/components/common/AppShell.module.css";
import ui from "@/components/common/ui.module.css";

/** Shared's apps, which are each other's tabs (docs/decisions/0027). */
const sharedTabs: readonly NavTab[] = [
  { id: "calendar", label: "Calendar", icon: <CalendarIcon />, href: "/calendar" },
  { id: "tasks", label: "Tasks", icon: <TasksIcon />, href: "/tasks" },
  { id: "recipes", label: "Recipes", icon: <BookIcon />, href: "/recipes" },
];

/**
 * Shared's tab bar, in Calendar, Tasks and Recipes alike (AppShell's
 * `siblings`): along the bottom of a phone, in the top bar on a wider screen,
 * as an app's own views are; `current` is the one open.
 */
export const sharedNav = (current: "calendar" | "tasks" | "recipes"): Omit<TabNavProps, "onSelect"> => ({
  label: "Shared",
  tabs: sharedTabs,
  current,
});

/** The group's settings (/couples), a gear beside ‹ Home in Shared's top bar. */
export function GroupSettingsLink() {
  return (
    <Link href="/couples" className={shell.barIcon}>
      <LinkPending icon={<SettingsIcon />} />
      <span className={ui.srOnly}>Group settings</span>
    </Link>
  );
}
