"use client";
import { useAppBadge } from "@/components/common/app-badge";
import { AppShell } from "@/components/common/AppShell";
import { Celebrations } from "@/components/common/Celebrations";
import { CalendarIcon, TasksIcon } from "@/components/common/icons";
import type { AppViewState } from "@/lib/app-views";
import type { GroupSummary, Group } from "@/lib/group-types";
import type { User } from "@/lib/users";
import { Calendar } from "./Calendar";
import { JoinedHello } from "./JoinedHello";
import { PlannerData } from "./PlannerData";
import { PlannerLinks, PlannerTitle, plannerNav } from "./PlannerNav";
import { useProgress } from "./progress";
import { Tasks } from "./Tasks";
import { useGroup } from "./useGroup";
import { useTasksDue } from "./useTasks";

type AppProps = {
  user: User;
  /** The group shown, and all of the user's (lib/groups.ts, openPlanner). */
  initialGroup: Group;
  groups: readonly GroupSummary[];
  initial: AppViewState;
  /** For the Tasks tab, as the page was rendered (lib/badges.ts). */
  tasksDue: number;
  /** For the bell: how many of the others' changes the user hasn't seen, as the page was rendered. */
  unseen: number;
  version: string;
};

type PlannerAppProps = AppProps & {
  name: string;
  basePath: "/calendar" | "/tasks";
  icon: React.ReactNode;
  /** The app's one view, for the group shown. */
  view: (group: Group) => React.ReactNode;
};

function PlannerView({
  user,
  initialGroup,
  groups,
  initial,
  name,
  basePath,
  icon,
  view,
  tasksDue,
  unseen,
}: Omit<PlannerAppProps, "version">) {
  const { group } = useGroup(initialGroup);
  const due = useTasksDue(user.id, tasksDue);
  // Home counts those of all their groups.
  useAppBadge(groups.length > 1 ? null : due);
  // Loaded in Calendar too, where a task can be ticked off: what that reaches is said (Celebrations).
  useProgress();
  const page = (
    <>
      {view(group)}
      <JoinedHello group={group} groups={groups} userId={user.id} />
      <Celebrations />
    </>
  );
  return (
    <AppShell
      name={name}
      basePath={basePath}
      initial={initial}
      username={user.username}
      userName={user.name}
      avatarUrl={user.avatarUrl}
      theme={user.themePreference}
      title={<PlannerTitle groups={groups} groupId={group.id} userId={user.id} />}
      beside={<PlannerLinks unseen={unseen} />}
      siblings={plannerNav(basePath === "/calendar" ? "calendar" : "tasks", due)}
      tabs={[{ id: basePath.slice(1), label: name, icon, view: page }]}
    />
  );
}

// An app of Planner (docs/decisions/0023, 0027) with its one view, for the
// group the user has open (there is always one: lib/groups.ts, openPlanner),
// under Planner's tabs (Calendar, Tasks and Recipes) and with the bell and the
// group's settings before Account. Its data is Planner's (PlannerData). The open
// panel is in the URL (/tasks?p=task:...). Another group is another page load.
function PlannerApp({ version, ...props }: PlannerAppProps) {
  return (
    <PlannerData
      key={props.initialGroup.id}
      groupId={props.initialGroup.id}
      userId={props.user.id}
      version={version}
      theme={props.user.themePreference}
    >
      <PlannerView {...props} />
    </PlannerData>
  );
}

/** Calendar (/calendar): the group's events, by month, week or as a list. `used`: there is something in Planner already. */
export function CalendarApp({ used, ...props }: AppProps & { used: boolean }) {
  return (
    <PlannerApp
      {...props}
      name="Calendar"
      basePath="/calendar"
      icon={<CalendarIcon />}
      view={(group) => <Calendar group={group} userId={props.user.id} used={used} />}
    />
  );
}

/** Tasks (/tasks): the group's task lists. */
export function TasksApp(props: AppProps) {
  return (
    <PlannerApp
      {...props}
      name="Tasks"
      basePath="/tasks"
      icon={<TasksIcon />}
      view={(group) => <Tasks group={group} userId={props.user.id} />}
    />
  );
}
