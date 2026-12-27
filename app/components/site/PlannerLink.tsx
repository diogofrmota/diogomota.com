"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { loadPlanner } from "@/lib/planner-pages";

/**
 * A link from home to something in Planner. In a group that isn't the one open
 * (`otherGroup`), opening it is another page load, without the pages kept of the one that is.
 */
export function PlannerLink({
  href,
  otherGroup,
  className,
  children,
}: {
  href: string;
  otherGroup: boolean;
  className?: string;
  children: ReactNode;
}) {
  function open(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !navigator.onLine) return;
    event.preventDefault();
    void loadPlanner(href);
  }
  return otherGroup ? (
    <a href={href} className={className} onClick={open}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}
