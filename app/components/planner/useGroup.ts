"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { loadPlanner } from "@/lib/planner-pages";
import type { Group } from "@/lib/group-types";
import { groupQuery } from "./planner-data";

/**
 * The group a page of Planner shows, inside its
 * PlannerData: the one the server rendered, checked once shown, and as it is
 * whenever it is read again (or put in the query's data: renamed).
 */
export function useGroup(initialGroup: Group) {
  const [group, setGroup] = useState(initialGroup);
  // The page may be one the browser kept for Back, rendered before the group
  // changed (left, or members came or went): checked once shown (and kept in
  // this browser for offline use), and replaced if it did. A failed check keeps
  // what's shown; the views say so themselves if the group can't be reached.
  const checked = useQuery({ ...groupQuery, initialData: initialGroup, initialDataUpdatedAt: 0 });
  // Once the check is done: isFetchedAfterMount alone is also set by restoring the group kept in this browser.
  const done = checked.isFetchedAfterMount && !checked.isFetching && !checked.isError;
  const current = done ? checked.data : group;
  // The one shown is kept if nothing changed, so the views don't load again for nothing.
  if (current && current !== group && JSON.stringify(current) !== JSON.stringify(group)) setGroup(current);
  // No longer in it (left on another device): the page again, on the group open now.
  const gone = done && !checked.data;
  useEffect(() => {
    if (gone) void loadPlanner(window.location.pathname);
  }, [gone]);
  return { group, checked };
}
