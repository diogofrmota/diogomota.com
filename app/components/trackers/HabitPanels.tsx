"use client";
import dynamic from "next/dynamic";
import { Sheet } from "@/components/common/Sheet";
import { FailedState } from "@/components/common/States";
import { useAppView } from "@/hooks/useAppView";
import { GoalsSheet } from "./GoalsSheet";
import { useJournalLoaded } from "./journal";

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

/**
 * The sheets of the goals and the recaps, in both of Trackers' apps: the one of the panel on
 * top. A link to the streak there was (?p=streak) opens none. It is there whatever the app
 * shows, so it has what they are made from loaded.
 */
export function HabitPanels() {
  useJournalLoaded();
  const { panels, closePanel } = useAppView();
  const top = panels.at(-1);
  if (top === "goals") return <GoalsSheet onClose={closePanel} />;
  const period = recapPattern.exec(top ?? "")?.[1];
  return period ? <RecapSheet period={period} onClose={closePanel} /> : null;
}
