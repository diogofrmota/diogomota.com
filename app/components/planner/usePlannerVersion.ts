"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useRef } from "react";
import type { PlannerVersion } from "@/lib/planner-version";
import { plannerRequest } from "./planner-data";

/**
 * While the page is on screen, asks every `everyMs` whether the others changed the
 * group's calendar or tasks (`part`), and calls `onChange` when they did, to load
 * them again. One small question (/api/planner/version) rather than everything
 * again. `paused`: while changes made here are going out, as an answer from before
 * them would show them undone for a moment. One's own changes count too, so
 * they are loaded once more after they are saved.
 */
export function usePlannerVersion(
  part: keyof PlannerVersion,
  { everyMs, paused = false, onChange }: { everyMs: number; paused?: boolean; onChange: () => void },
) {
  const { data } = useQuery({
    queryKey: ["shared", "version"],
    queryFn: ({ signal }) => plannerRequest<PlannerVersion>("/version", { signal }),
    // Not while the tab is hidden (refetchIntervalInBackground is off); at once when it is back.
    refetchInterval: paused ? false : everyMs,
    refetchOnWindowFocus: "always",
    refetchOnMount: "always",
    staleTime: 0,
    // Gone with the page: the version of what was loaded then isn't of what will be next time.
    gcTime: 0,
    // Missed once, it is asked again soon anyway.
    retry: false,
  });
  const version = data?.[part];
  // The first is of about when the page loaded its data.
  const seen = useRef<string>(undefined);
  const changed = useEffectEvent(onChange);
  useEffect(() => {
    if (!version || paused || version === seen.current) return;
    const first = seen.current === undefined;
    seen.current = version;
    if (!first) changed();
  }, [version, paused]);
}
