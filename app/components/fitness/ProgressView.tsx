"use client";
import { useMemo, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/common/icons";
import { scrollToTop, SegmentThumb } from "@/components/common/motion";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { dayScore, type DayScore } from "@/lib/fitness-goals";
import {
  comparedWith,
  firstDay,
  periodKinds,
  periodLabels,
  periodOf,
  periodTitle,
  rangeLabel,
  scoreDays,
  shiftPeriod,
  type Period,
  type PeriodKind,
} from "@/lib/fitness-stats";
import { shortDate, type FitnessData } from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { Habits, Lifting, Running } from "./ProgressCharts";
import { FirstMedals } from "./ProgressMilestones";
import { Overview } from "./ProgressOverview";
import { ChangeError, LoadError, Skeleton } from "./parts";
import styles from "./Fitness.module.css";
import own from "./Progress.module.css";

const sections = [
  { id: "overview", label: "Overview" },
  { id: "habits", label: "Habits" },
  { id: "lifting", label: "Lifting" },
  { id: "running", label: "Running" },
] as const;
export type Section = (typeof sections)[number]["id"];

/** What every part of Progress works from: the data without what waits for its Undo, the days' scores, and the period. */
export type ProgressScope = {
  data: FitnessData;
  scores: ReadonlyMap<string, DayScore>;
  period: Period;
  /** The period's name: "December 2026". */
  title: string;
  today: string;
  /** The first day with anything logged. */
  first: string;
  /** What there is to show: a card hidden on Today only with something in it, and health data only once allowed. */
  show: {
    days: boolean;
    habits: boolean;
    steps: boolean;
    water: boolean;
    weight: boolean;
    supplements: boolean;
  };
};

/** The data without what was just deleted, while its Undo is there. */
function withoutHidden(data: FitnessData, hidden: ReadonlySet<string>): FitnessData {
  if (!hidden.size) return data;
  const kept = (item: { id: string }) => !hidden.has(item.id);
  return {
    ...data,
    workouts: data.workouts.filter(kept),
    runs: data.runs.filter(kept),
    races: data.races.filter(kept),
    liftGoals: data.liftGoals.filter(kept),
    supplements: data.supplements.filter(({ id }) => !hidden.has(`supplement:${id}`)),
  };
}

/** What there is to show of the days logged. */
function shownOf(data: FitnessData, today: string): ProgressScope["show"] {
  const visible = (card: "steps" | "water" | "weight" | "supplements") => !data.settings.hiddenCards.includes(card);
  const steps = visible("steps") || data.days.some((day) => day.steps !== null);
  const water = visible("water") || data.days.some((day) => day.waterMl);
  const weight = data.healthConsent && (visible("weight") || data.days.some((day) => day.weightKg !== null));
  const supplements =
    data.healthConsent &&
    data.supplements.length > 0 &&
    (visible("supplements") || data.days.some((day) => day.taken.length));
  return {
    days: dayScore(data, today).total > 0,
    habits: steps || water || weight || supplements,
    steps,
    water,
    weight,
    supplements,
  };
}

/** The time everything is about: a week, a month, a year or all of it, and the one before or after. */
function PeriodBar({
  period,
  title,
  today,
  first,
  compares,
  onPeriod,
}: {
  period: Period;
  title: string;
  today: string;
  first: string;
  /** Whether what is shown is compared with the period before: the overview's numbers, not the charts. */
  compares: boolean;
  onPeriod: (kind: PeriodKind, date: string) => void;
}) {
  const before = comparedWith(period, today);
  const now = period.to >= today;
  const move = (by: -1 | 1) => {
    const next = shiftPeriod(period, by);
    // Back to where today is, so a change from Month to Week there is this week.
    onPeriod(period.kind, next.from <= today && next.to >= today ? today : next.to);
  };
  const compared = before && before.to >= first;
  return (
    <div className={own.period}>
      <div className={own.kinds} role="group" aria-label="Period">
        {periodKinds.map((kind) => (
          <button
            key={kind}
            type="button"
            aria-pressed={kind === period.kind}
            onClick={() => onPeriod(kind, now ? today : period.to)}
          >
            {periodLabels[kind]}
            {kind === period.kind && <SegmentThumb layoutId="progress-period" className={own.thumb} />}
          </button>
        ))}
      </div>
      <div className={own.periodTitle}>
        {period.kind !== "all" && (
          <button
            type="button"
            className={own.step}
            aria-label={`Previous ${period.kind}`}
            disabled={period.from <= first}
            onClick={() => move(-1)}
          >
            <ChevronLeftIcon />
          </button>
        )}
        <div aria-live="polite">
          <h2>{title}</h2>
          <p>
            {period.kind === "all"
              ? `Since ${shortDate(first, today)}`
              : !compares
                ? now
                  ? `This ${period.kind}`
                  : `Up to ${shortDate(period.to, today)}`
                : compared
                  ? `Compared with ${rangeLabel(before, before.from.slice(0, 4) !== today.slice(0, 4))}`
                  : "Nothing before it to compare with"}
          </p>
        </div>
        {period.kind !== "all" && (
          <button
            type="button"
            className={own.step}
            aria-label={`Next ${period.kind}`}
            disabled={now}
            onClick={() => move(1)}
          >
            <ChevronRightIcon />
          </button>
        )}
      </div>
    </div>
  );
}

/** Progress with something logged: which part of it, over which time. */
function Progress({ data, first }: { data: FitnessData; first: string }) {
  const { today } = useFitness();
  const [section, setSection] = useState<Section>("overview");
  const [kind, setKind] = useState<PeriodKind>("month");
  // The day whose period it is; null for today's, also once that is tomorrow.
  const [at, setAt] = useState<string | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const scores = useMemo(() => scoreDays(data, today), [data, today]);
  const show = useMemo(() => shownOf(data, today), [data, today]);
  const period = useMemo(() => periodOf(kind, kind === "all" ? today : (at ?? today), first), [kind, at, today, first]);
  const title = periodTitle(period);
  const scope: ProgressScope = { data, scores, period, title, today, first, show };
  const offered = sections.filter(({ id }) => id !== "habits" || show.habits);

  /** From a card of the overview: its section, from its top, the focus on its name in the picker. */
  function open(next: Section) {
    setSection(next);
    scrollToTop();
    picker.current?.querySelector<HTMLButtonElement>(`[data-section="${next}"]`)?.focus({ preventScroll: true });
  }

  return (
    <>
      <div className={own.controls}>
        <div ref={picker} className={own.sections} role="group" aria-label="Show">
          {offered.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              data-section={id}
              aria-pressed={id === section}
              onClick={() => setSection(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <PeriodBar
          period={period}
          title={title}
          today={today}
          first={first}
          compares={section === "overview"}
          onPeriod={(next, date) => {
            setKind(next);
            setAt(date === today ? null : date);
          }}
        />
      </div>
      {section === "overview" && <Overview scope={scope} onSection={open} />}
      {section === "habits" && <Habits scope={scope} />}
      {section === "lifting" && <Lifting scope={scope} />}
      {section === "running" && <Running scope={scope} />}
    </>
  );
}

/**
 * Progress: a week, a month, a year or all of it in numbers, against the one
 * before; the days that counted, the milestones and the personal records; and
 * the charts of the habits, lifting and running.
 */
export function ProgressView() {
  const { data: kept, loadError, hidden, today } = useFitness();
  const { setView, openPanel } = useAppView();
  const data = useMemo(() => kept && withoutHidden(kept, hidden), [kept, hidden]);
  const first = useMemo(() => {
    const day = data && firstDay(data);
    return day && day > today ? today : day;
  }, [data, today]);
  return (
    <div className={styles.view}>
      {/* The tab shows which view this is. */}
      <h1 className={ui.srOnly}>Progress</h1>
      <ChangeError />
      <LoadError />
      {!data ? (
        !loadError && <Skeleton count={4} />
      ) : !first ? (
        <section className={`${styles.card} ${own.start}`}>
          <FirstMedals />
          <h2>Your progress, over time</h2>
          <p>
            Each day you log adds to it: how your weeks compare, your personal records, and milestones like these. The
            first is one workout away.
          </p>
          <div className={own.startButtons}>
            <Button variant="primary" onClick={() => setView("today")}>
              Log today
            </Button>
            <Button onClick={() => openPanel("goals")}>Set your goals</Button>
          </div>
        </section>
      ) : (
        <Progress data={data} first={first} />
      )}
    </div>
  );
}
