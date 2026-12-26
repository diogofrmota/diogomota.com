"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { NavTab, TabNavProps } from "@/components/common/AppShell";
import { BellIcon, BookIcon, CalendarIcon, ChevronDownIcon, SettingsIcon, TasksIcon } from "@/components/common/icons";
import { LinkPending } from "@/components/common/LinkPending";
import shell from "@/components/common/AppShell.module.css";
import ui from "@/components/common/ui.module.css";
import { loadPlanner } from "@/lib/planner-pages";
import { groupLabel, maxGroups, type GroupSummary } from "@/lib/group-types";
import { plannerKeys, plannerRequest } from "./planner-data";

/** Planner's apps, which are each other's tabs (docs/decisions/0027). */
const plannerTabs: readonly NavTab[] = [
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
export const plannerNav = (current: "calendar" | "tasks" | "recipes", tasksDue = 0): Omit<TabNavProps, "onSelect"> => ({
  label: "Planner",
  tabs: plannerTabs.map((tab) => (tab.id === "tasks" && tasksDue ? { ...tab, count: tasksDue, counts: "due" } : tab)),
  current,
});

/** Opens another of the user's groups (on every device, from its next page), then loads `path` on it. */
export async function openGroup(id: string, path: string) {
  await plannerRequest(`/spaces/${id}/open`, { method: "POST" });
  await loadPlanner(path);
}

/** The list's last choice: not a group's id. */
const newGroup = "new";

/**
 * Planner's name in the top bar, or, for someone in more than one group, the one
 * shown, which opens the list of them to go to another, or to make one more (in the
 * group's settings).
 */
export function PlannerTitle({
  groups,
  groupId,
  userId,
}: {
  groups: readonly GroupSummary[];
  groupId: string;
  userId: string;
}) {
  const router = useRouter();
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  if (groups.length < 2) return <>Planner</>;
  return (
    <span className={shell.groups}>
      <select
        aria-label="Group"
        aria-describedby={failed ? "group-failed" : undefined}
        value={opening ?? groupId}
        disabled={!!opening}
        onChange={async (event) => {
          const id = event.target.value;
          if (id === newGroup) return router.push("/planner/settings?open=new-group");
          setOpening(id);
          setFailed(false);
          try {
            await openGroup(id, window.location.pathname);
          } catch {
            setOpening(null);
            setFailed(true);
          }
        }}
      >
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {groupLabel(group, userId)}
          </option>
        ))}
        {groups.length < maxGroups && <option value={newGroup}>New group…</option>}
      </select>
      <ChevronDownIcon />
      {failed && (
        <span id="group-failed" role="alert" className={shell.groupFailed}>
          Couldn&rsquo;t open that group. Check your connection.
        </span>
      )}
    </span>
  );
}

/** How often an open page looks for what the others changed. */
const lookEvery = 60_000;

/**
 * On the right of Planner's top bar, before Account: the bell, with how many of
 * the others' changes the user hasn't seen (`unseen`, as the page was rendered),
 * then the gear, the group's settings.
 */
export function PlannerLinks({ unseen }: { unseen: number }) {
  const { data: count } = useQuery({
    queryKey: plannerKeys.unseen,
    queryFn: ({ signal }) => plannerRequest<number>("/notifications/seen", { signal }),
    initialData: unseen,
    refetchInterval: lookEvery,
  });
  return (
    <>
      <Link href="/planner/notifications" className={shell.barIcon}>
        <LinkPending icon={<BellIcon />} />
        {count > 0 && (
          <b className={shell.tabCount} aria-hidden="true">
            {count > 9 ? "9+" : count}
          </b>
        )}
        <span className={ui.srOnly}>Notifications{count > 0 && ` (${count} new)`}</span>
      </Link>
      <Link href="/planner/settings" className={shell.barIcon}>
        <LinkPending icon={<SettingsIcon />} />
        <span className={ui.srOnly}>Group settings</span>
      </Link>
    </>
  );
}
