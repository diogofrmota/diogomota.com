"use client";
import { useEffect, useMemo } from "react";
import { AppShell } from "@/components/common/AppShell";
import { ChartIcon, CutleryIcon, DumbbellIcon } from "@/components/common/icons";
import { OpenAfterCloseProvider, useOpenQueuedPanel } from "@/components/common/OpenAfterClose";
import { QueryProvider } from "@/components/common/QueryProvider";
import { UndoToast } from "@/components/common/Undo";
import { useAppView } from "@/hooks/useAppView";
import type { AppViewState } from "@/lib/app-views";
import { renewDevice } from "@/lib/push-client";
import type { Theme } from "@/lib/themes";
import { Celebrations } from "./Celebrations";
import { CardsDialog, GoalsDialog, RestDialog, SupplementsDialog } from "./DailyDialogs";
import { DayProvider } from "./day";
import { DietView } from "./DietView";
import { ExerciseForm } from "./ExerciseForm";
import { FitnessProvider, setupFitness, useFitness } from "./fitness-data";
import { HealthDataDialog } from "./HealthConsent";
import { useUndoInPlace } from "./InlineUndo";
import { LiftGoalForm } from "./LiftGoalForm";
import { MaintenanceDialog } from "./MaintenanceDialog";
import { ProgramsDialog } from "./ProgramsDialog";
import { RaceForm } from "./RaceForm";
import { WeekDialog, YearDialog } from "./RecapDialog";
import { RemindersDialog, remindersOn } from "./RemindersDialog";
import { RestAlarm, RestPill } from "./RestTimer";
import { RoutineForm } from "./RoutineForm";
import { RunForm } from "./RunForm";
import { StartWorkout } from "./StartWorkout";
import { StatsView } from "./StatsView";
import { StreakDialog } from "./StreakDialog";
import { WorkoutDialog } from "./WorkoutDialog";
import { WorkoutView } from "./WorkoutView";

// The panels, in the URL (hooks/useAppView.ts), bottom to top:
//   start:<date>     Start a workout on that day (a routine, or an empty one)
//   start:<date>:<routine>  the same for one routine, when another workout isn't finished
//   workout:<id>     a workout, its exercises and sets
//   new-routine      a new routine's form; routine:<id> one's
//   programs         the ready-made routines, to add; programs:<id> with one of them shown first
//   new-run:<date>   Log a run on that day; run:<id> a run's
//   new-run:<date>:<race>  the result of a planned race
//   new-race         a race to plan; race:<id> one's form
//   new-lift-goal:<exercise>  a goal for an exercise (or, without one, for one to pick); lift-goal:<id> one's
//   supplements      the supplements taken each day
//   maintenance      the kcal calculator: how many a day keep the weight as it is
//   goals            the goals of each day, the week, the pace and the body weight
//   exercise:<name>  an exercise's name and how it is counted, wherever it is written
//   rest             the rest timer: how long, its sound, or off
//   cards            which of the things logged each day to show
//   streak           the days in a row and the level, and what makes them grow
//   reminders        what to be reminded of and when, and the days to train
//   week:<monday>    a week to look back on; year:<year> a year
//   health           what was allowed to be kept (body weight, supplements, the calculator), and stopping it
// A workout started from Start a workout opens once that has closed (useOpenAfterClose).

function Panel({ panel }: { panel: string }) {
  const colon = panel.indexOf(":");
  const [kind, value] = colon < 0 ? [panel, ""] : [panel.slice(0, colon), panel.slice(colon + 1)];
  switch (kind) {
    case "start":
      return <StartWorkout date={value.split(":")[0]} routineId={value.split(":")[1]} />;
    case "workout":
      return <WorkoutDialog id={value} />;
    case "new-routine":
      return <RoutineForm />;
    case "routine":
      return <RoutineForm id={value} />;
    case "programs":
      return <ProgramsDialog id={value} />;
    case "new-run":
      return <RunForm date={value.split(":")[0]} raceId={value.split(":")[1] ?? null} />;
    case "run":
      return <RunForm id={value} />;
    case "new-race":
      return <RaceForm />;
    case "race":
      return <RaceForm id={value} />;
    case "new-lift-goal":
      return <LiftGoalForm exercise={value} />;
    case "lift-goal":
      return <LiftGoalForm id={value} />;
    case "supplements":
      return <SupplementsDialog />;
    case "maintenance":
      return <MaintenanceDialog />;
    case "goals":
      return <GoalsDialog />;
    case "exercise":
      return <ExerciseForm name={value} />;
    case "rest":
      return <RestDialog />;
    case "cards":
      return <CardsDialog />;
    case "health":
      return <HealthDataDialog />;
    case "streak":
      return <StreakDialog />;
    case "reminders":
      return <RemindersDialog />;
    case "week":
      return <WeekDialog monday={value} />;
    case "year":
      return <YearDialog year={value} />;
    default:
      return null;
  }
}

function Panels() {
  const { panels } = useAppView();
  const { undo, data } = useFitness();
  useOpenQueuedPanel();
  // As Planner does: a device with notifications on says so again, or a new login here would be told nothing.
  const reminded = !!data && remindersOn(data.settings);
  useEffect(() => {
    if (reminded) void renewDevice();
  }, [reminded]);
  // Offered beside what changed (InlineUndo), it isn't at the bottom of the page too.
  const inPlace = useUndoInPlace(undo.pending?.id);
  return (
    <>
      {panels.map((panel) => (
        <Panel key={panel} panel={panel} />
      ))}
      <Celebrations />
      <RestAlarm />
      <RestPill raised={!!undo.pending && !inPlace} />
      {!inPlace && <UndoToast undo={undo} />}
    </>
  );
}

// Diet, Workout and Stats, as tabs: the first two a day to fill in, the same one in both
// (day.tsx), the last what they come to. The view and its open panels are in the URL:
// /fitness/workout?p=workout:<id>.
export function FitnessApp({
  user,
  theme,
  initial,
  version,
}: {
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  version: string;
}) {
  const tabs = useMemo(
    () => [
      { id: "diet", label: "Diet", icon: <CutleryIcon />, view: <DietView /> },
      { id: "workout", label: "Workout", icon: <DumbbellIcon />, view: <WorkoutView /> },
      { id: "stats", label: "Stats", icon: <ChartIcon />, view: <StatsView /> },
    ],
    [],
  );
  return (
    <QueryProvider app="fitness" userId={user.id} version={version} setup={setupFitness} theme={theme} look="fitness">
      <FitnessProvider userId={user.id}>
        <DayProvider>
          <OpenAfterCloseProvider>
            <AppShell
              name="Fitness"
              basePath="/fitness"
              initial={initial}
              username={user.username}
              userName={user.name}
              avatarUrl={user.avatarUrl}
              theme={theme}
              look="fitness"
              tabs={tabs}
            >
              <Panels />
            </AppShell>
          </OpenAfterCloseProvider>
        </DayProvider>
      </FitnessProvider>
    </QueryProvider>
  );
}
