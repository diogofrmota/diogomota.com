"use client";
import { queryOptions, useMutationState, useQuery, type QueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { CheckIcon, FlameIcon, TrophyIcon } from "@/components/common/icons";
import { sayMoment } from "@/components/common/moments";
import {
  doneDays,
  doneOn,
  manyInADay,
  plannerMoments,
  plannerMomentText,
  plannerStreak,
  withTaskChange,
  type PlannerMoment,
  type PlannerProgress,
} from "@/lib/planner-progress";
import { dueTasks, type TaskList } from "@/lib/task-types";
import { applyTaskChange, plannerKeys, plannerRequest, taskChanges, type TaskChange } from "./planner-data";
import { useToday } from "./useToday";

// What the user ticked off each day (lib/task-ticks.ts), kept in this browser as the rest of
// Planner is: with the changes not sent yet put in it, so the count and the streak move with
// the tick, offline too. planner-data.ts puts in what is saved and loads it again.

const progressQuery = queryOptions<PlannerProgress>({
  queryKey: plannerKeys.progress,
  queryFn: ({ signal }) => plannerRequest<PlannerProgress>("/progress", { signal }),
  // Always loaded again as it shows: the copy kept here may be from before the last ticks.
  staleTime: 0,
  meta: { persist: true },
});

const withChanges = (progress: PlannerProgress, changes: readonly TaskChange[]) =>
  changes.reduce((now, change) => (change.kind === "updateTask" ? withTaskChange(now, change) : now), progress);

/** The days as they are now, with the changes not sent yet; null before they have loaded. */
function progressNow(client: QueryClient): PlannerProgress | null {
  const progress = client.getQueryData<PlannerProgress>(plannerKeys.progress);
  if (!progress) return null;
  const changes = client
    .getMutationCache()
    .findAll({ mutationKey: taskChanges.changeKey, status: "pending" })
    .map(({ state }) => state.variables as TaskChange);
  return withChanges(progress, changes);
}

/**
 * The days with something ticked off, the streak they make, and today's count. `days` is null
 * until they have loaded; `failed`: they couldn't be, and there is no copy here, with why and
 * `reload`, which tries again.
 */
export function useProgress() {
  const today = useToday();
  const query = useQuery(progressQuery);
  const changes = useMutationState({
    filters: { mutationKey: taskChanges.changeKey, status: "pending" },
    select: ({ state }) => state.variables as TaskChange,
  });
  const { refetch, data } = query;
  const failed = data
    ? ""
    : (query.error?.message ?? (query.fetchStatus === "paused" ? "You’re offline. Connect to see this." : ""));
  return useMemo(() => {
    const days = data ? doneDays(withChanges(data, changes)) : null;
    return {
      days,
      streak: days && plannerStreak(days, today),
      done: days ? doneOn(days, today) : 0,
      today,
      failed,
      reload: () => void refetch(),
    };
  }, [data, changes, today, failed, refetch]);
}

// --- What ticking off reached -----------------------------------------------------------

const icons: Record<PlannerMoment["kind"], () => React.ReactNode> = {
  clear: CheckIcon,
  tasks: TrophyIcon,
  streak: FlameIcon,
};

/** Each is said once: undone and ticked again isn't reached twice. */
const said = new Set<string>();
/** The day cleared last, on this device: once a day, however often its last task is ticked off. */
const clearedKey = "planner-cleared";
function firstToday(today: string) {
  if (said.has(`clear:${today}`)) return false;
  said.add(`clear:${today}`);
  try {
    if (localStorage.getItem(clearedKey) === today) return false;
    localStorage.setItem(clearedKey, today);
  } catch {}
  return true;
}

/**
 * The user ticks tasks off with `changes`, about to be made to `lists`: what that reaches is
 * said over everything. The day's last one clears it, with confetti after a few of them.
 */
export function celebrateTicks(
  client: QueryClient,
  {
    lists,
    changes,
    userId,
    today,
  }: { lists: TaskList[]; changes: readonly TaskChange[]; userId: string; today: string },
) {
  const before = progressNow(client);
  // Not loaded yet, or the page was put away: nothing to compare with, and nobody to say it to.
  if (!before || document.visibilityState === "hidden") return;
  const dueIn = (lists: readonly TaskList[]) =>
    dueTasks(
      lists.flatMap((list) => list.tasks),
      userId,
      today,
    ).count;
  const reached = plannerMoments(
    { days: doneDays(before), due: dueIn(lists) },
    { days: doneDays(withChanges(before, changes)), due: dueIn(changes.reduce(applyTaskChange, lists)) },
    today,
  ).filter((moment) => {
    if (moment.kind === "clear") return firstToday(today);
    const name = JSON.stringify(moment);
    return !said.has(name) && !!said.add(name);
  });
  sayMoment(
    reached.map((moment) => ({
      icon: icons[moment.kind],
      done: moment.kind !== "tasks",
      ...plannerMomentText(moment),
    })),
    reached.some((moment) => moment.kind === "tasks" || (moment.kind === "clear" && moment.done >= manyInADay))
      ? "paper"
      : null,
  );
}
