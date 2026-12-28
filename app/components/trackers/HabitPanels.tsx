"use client";
import dynamic from "next/dynamic";
import { Sheet } from "@/components/common/Sheet";
import { FailedState } from "@/components/common/States";
import { useAppView } from "@/hooks/useAppView";
import { GoalsSheet } from "./GoalsSheet";
import { StreakSheet } from "./StreakSheet";

type RecapProps = { period: string; onClose: () => void };

/** It couldn't be loaded: no connection, or the site was updated since the page opened. */
function RecapUnavailable({ onClose }: RecapProps) {
  return (
    <Sheet title="Looking back" onClose={onClose}>
      <FailedState
        message="This couldn’t be loaded. Check your connection, then reload the page."
        onRetry={() => window.location.reload()}
      />
    </Sheet>
  );
}
const RecapSheet = dynamic<RecapProps>(
  () =>
    import("./RecapSheet").then(
      ({ RecapSheet }) => ({ default: RecapSheet }),
      () => ({ default: RecapUnavailable }),
    ),
  { ssr: false },
);

const recapPattern = /^recap:(\d{4}(?:-(?:0[1-9]|1[0-2]))?)$/;

/** The sheets of the streak, the goals and the recaps, in both of Trackers' apps: the one of the panel on top. */
export function HabitPanels() {
  const { panels, closePanel } = useAppView();
  const top = panels.at(-1);
  if (top === "streak") return <StreakSheet onClose={closePanel} />;
  if (top === "goals") return <GoalsSheet onClose={closePanel} />;
  const period = recapPattern.exec(top ?? "")?.[1];
  return period ? <RecapSheet period={period} onClose={closePanel} /> : null;
}
