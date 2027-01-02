"use client";
import { useMemo, useRef, useState, type RefObject } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { dayScore, firstDay, trainedDays, type DayScore } from "@/lib/fitness-goals";
import {
  periodKinds,
  periodLabels,
  periodOf,
  periodTitle,
  shiftPeriod,
  type Period,
  type PeriodKind,
} from "@/lib/fitness-stats";
import type { FitnessData } from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { scoresOf } from "./habits";
import { Habits, Lifting, Running } from "./StatsCharts";
import { FirstMedals } from "./StatsMilestones";
import { Overview } from "./StatsOverview";
import { ChangeError, LoadError, Segments } from "./parts";
import { RecapOffer } from "./RecapDialog";
import { remember } from "./stats-cache";
import styles from "./Fitness.module.css";
import own from "./Stats.module.css";

const sections = [
  { id: "overview", label: "Overview" },
  { id: "habits", label: "Habits" },
  { id: "lifting", label: "Lifting" },
  { id: "running", label: "Running" },
] as const;
export type Section = (typeof sections)[number]["id"];

/** What every part of Stats works from: the data without what waits for its Undo, the days' scores, and the period. */
export type StatsScope = {
  data: FitnessData;
  scores: ReadonlyMap<string, DayScore>;
  period: Period;
  /** The period's name: "December 2026". */
  title: string;
  today: string;
  /** The first day with anything logged. */
  first: string;
  /** What there is to show: a card hidden in Diet or Workout only with something in it, and health data only once allowed. */
  show: {
    days: boolean;
    habits: boolean;
    kcal: boolean;
    steps: boolean;
    water: boolean;
    weight: boolean;
    supplements: boolean;
  };
};

/** What there is to show of the days logged. */
function shownOf(data: FitnessData, today: string): StatsScope["show"] {
  const visible = (card: "steps" | "water" | "weight" | "supplements") => !data.settings.hiddenCards.includes(card);
  const steps = visible("steps") || data.days.some((day) => day.steps !== null);
  const water = visible("water") || data.days.some((day) => day.waterMl);
  const weight = data.healthConsent && (visible("weight") || data.days.some((day) => day.weightKg !== null));
  const supplements =
    data.healthConsent &&
    data.supplements.length > 0 &&
    (visible("supplements") || data.days.some((day) => day.taken.length));
  const kcal = data.meals.length > 0;
  return {
    // With every goal's card hidden, a workout or a run still makes a day count.
    days: dayScore(data, today).total > 0 || trainedDays(data).size > 0,
    habits: kcal || steps || water || weight || supplements,
    kcal,
    steps,
    water,
    weight,
    supplements,
  };
}

const kindOptions = periodKinds.map((id) => ({ id, label: periodLabels[id] }));

/** What is shown and over which time: a week, a month, a year or all of it, and the one before or after. */
function Controls({
  picker,
  offered,
  section,
  period,
  today,
  first,
  onSection,
  onPeriod,
}: {
  picker: RefObject<HTMLDivElement | null>;
  offered: readonly { id: Section; label: string }[];
  section: Section;
  period: Period;
  today: string;
  /** Null while it loads: there is nowhere to go back to yet. */
  first: string | null;
  onSection: (section: Section) => void;
  onPeriod: (kind: PeriodKind, date: string) => void;
}) {
  const now = period.to >= today;
  const move = (by: -1 | 1) => {
    const next = shiftPeriod(period, by);
    // Back to where today is, so a change from Month to Week there is this week.
    onPeriod(period.kind, next.from <= today && next.to >= today ? today : next.to);
  };
  return (
    <div className={own.controls}>
      <div className={own.controlsRow}>
        <div ref={picker} className={own.sections}>
          <Segments label="Show" layoutId="stats-section" options={offered} value={section} onChange={onSection} />
        </div>
        <Segments
          small
          label="Period"
          layoutId="stats-period"
          options={kindOptions}
          value={period.kind}
          onChange={(kind) => onPeriod(kind, now ? today : period.to)}
        />
        <div className={own.periodTitle}>
          {period.kind !== "all" && (
            <button
              type="button"
              className={own.step}
              aria-label={`Previous ${period.kind}`}
              disabled={!first || period.from <= first}
              onClick={() => move(-1)}
            >
              <ChevronLeftIcon />
            </button>
          )}
          <h2 aria-live="polite">{periodTitle(period)}</h2>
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
    </div>
  );
}

/** The view while it loads: grey shapes where its cards will be, as tall as they are. */
function Loading({ section }: { section: Section }) {
  const shape = (name: string) => <span className={`${styles.skeleton} ${name}`} />;
  return section === "overview" ? (
    <div className={own.content} aria-hidden="true">
      <div className={`${styles.card} ${own.loadingHero}`}>
        {shape(own.loadingTitle)}
        {shape(own.loadingBlock)}
      </div>
      <div className={own.summaries}>
        {[0, 1, 2].map((i) => (
          <div key={i} className={`${styles.card} ${own.loadingSummary}`}>
            {shape(own.loadingTitle)}
            {shape(own.loadingBlock)}
          </div>
        ))}
      </div>
    </div>
  ) : (
    <div className={`${own.content} ${own.charts}`} aria-hidden="true">
      {[0, 1].map((i) => (
        <div key={i} className={`${styles.card} ${own.loadingChart}`}>
          {shape(own.loadingTitle)}
          {shape(own.loadingBlock)}
        </div>
      ))}
    </div>
  );
}

/**
 * Stats: a week, a month, a year or all of it in numbers, against the one before (with
 * last week or the year to look back on offered over them); the days that counted, the personal records and the milestones; and
 * the charts of the habits, lifting and running.
 */
export function StatsView() {
  const { counted: data, loadError, today } = useFitness();
  const { setView, openPanel } = useAppView();
  const [picked, setSection] = useState<Section>("overview");
  const [kind, setKind] = useState<PeriodKind>("month");
  // The day whose period it is; null for today's, also once that is tomorrow.
  const [at, setAt] = useState<string | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const first = useMemo(() => {
    if (!data) return null;
    // A meal doesn't make a day count, but is something to show: they are in the order of their days.
    const day = [firstDay(data), data.meals[0]?.date].filter((date) => !!date).sort()[0];
    return day ? (day > today ? today : day) : null;
  }, [data, today]);
  const period = useMemo(
    () => periodOf(kind, kind === "all" ? today : (at ?? today), first ?? today),
    [kind, at, today, first],
  );
  const scope = useMemo<StatsScope | null>(
    () =>
      data && first
        ? {
            data,
            scores: scoresOf(data, today),
            period,
            title: periodTitle(period),
            today,
            first,
            show: remember(data, `shown:${today}`, () => shownOf(data, today)),
          }
        : null,
    [data, first, period, today],
  );
  const offered = scope ? sections.filter(({ id }) => id !== "habits" || scope.show.habits) : sections;
  const section = offered.some(({ id }) => id === picked) ? picked : "overview";

  /** From a card of the overview: its section, from its top, the focus on its name in the picker. */
  function open(next: Section) {
    setSection(next);
    // At once: what would be scrolled past is no longer there.
    window.scrollTo({ top: 0, behavior: "instant" });
    const index = offered.findIndex(({ id }) => id === next);
    picker.current?.querySelectorAll("button")[index]?.focus({ preventScroll: true });
  }

  const empty = data !== null && !first;
  return (
    <div className={styles.view}>
      <h1 className={styles.title}>Stats</h1>
      <ChangeError />
      <LoadError />
      {data && !empty && <RecapOffer data={data} />}
      {(data ? !empty : !loadError) && (
        <Controls
          picker={picker}
          offered={offered}
          section={section}
          period={period}
          today={today}
          first={first}
          onSection={setSection}
          onPeriod={(next, date) => {
            setKind(next);
            setAt(date === today ? null : date);
          }}
        />
      )}
      {empty && (
        <section className={`${styles.card} ${own.start}`}>
          <FirstMedals />
          <h2>Your stats, over time</h2>
          <p>
            Each day you log adds to it: how your weeks compare, your personal records, and milestones like these. The
            first is one workout away.
          </p>
          <div className={own.startButtons}>
            <Button variant="primary" className={styles.go} onClick={() => setView("diet")}>
              Log today
            </Button>
            <Button className={styles.soft} onClick={() => openPanel("goals")}>
              Set your goals
            </Button>
          </div>
        </section>
      )}
      {!data && !loadError && <Loading section={section} />}
      {scope && section === "overview" && <Overview scope={scope} onSection={open} />}
      {scope && section === "habits" && <Habits scope={scope} />}
      {scope && section === "lifting" && <Lifting scope={scope} />}
      {scope && section === "running" && <Running scope={scope} />}
    </div>
  );
}
