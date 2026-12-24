"use client";
import { useId, useState } from "react";
import {
  ClockIcon,
  DumbbellIcon,
  FlagIcon,
  FlameIcon,
  MedalIcon,
  ShoeIcon,
  TargetIcon,
} from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { milestoneSteps, type MilestoneFamily, type MilestoneId } from "@/lib/fitness-stats";
import { formatNumber, shortDate } from "@/lib/fitness-types";
import { CardHeader, GoalBar, type Metric } from "./parts";
import { ShowAll } from "./ProgressRecords";
import styles from "./Fitness.module.css";
import own from "./Progress.module.css";

type Look = { metric?: Metric; icon: React.ReactNode; name: (at: number) => string };

const looks: Record<MilestoneId, Look> = {
  workouts: {
    metric: "lifting",
    icon: <DumbbellIcon />,
    name: (at) => (at === 1 ? "First workout" : `${formatNumber(at)} workouts`),
  },
  lifted: {
    metric: "lifting",
    icon: <MedalIcon />,
    name: (at) => (at === 1 ? "1 tonne lifted" : `${formatNumber(at)} tonnes lifted`),
  },
  streak: { icon: <FlameIcon />, name: (at) => `${at} days in a row` },
  distance: { metric: "running", icon: <ShoeIcon />, name: (at) => `${formatNumber(at)} km run` },
  races: { metric: "running", icon: <FlagIcon />, name: (at) => (at === 1 ? "First race" : `${at} races`) },
  "lift-goals": {
    metric: "lifting",
    icon: <TargetIcon />,
    name: (at) => (at === 1 ? "First lift goal" : `${at} lift goals`),
  },
  "race-goals": {
    metric: "running",
    icon: <ClockIcon />,
    name: (at) => (at === 1 ? "First race at goal pace" : `${at} races at goal pace`),
  },
};

/** The edge of a medal: 16 soft scallops around a circle, in a 100 by 100 box. */
const edge = (() => {
  const count = 16;
  const at = (i: number) => {
    const angle = (i / count) * 2 * Math.PI - Math.PI / 2;
    return `${(50 + 44 * Math.cos(angle)).toFixed(2)},${(50 + 44 * Math.sin(angle)).toFixed(2)}`;
  };
  return `M${at(0)}${Array.from({ length: count }, (_, i) => `A9.5,9.5 0 0 1 ${at(i + 1)}`).join("")}Z`;
})();

/** A medal: its number under its family's icon, in its metric's color; an outline of one still to reach. Decorative: its name is by it. */
function Medal({ id, at, locked = false }: { id: MilestoneId; at: number; locked?: boolean }) {
  return (
    <span className={own.medal} data-metric={looks[id].metric} data-locked={locked || undefined} aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <path className={own.medalEdge} d={edge} />
        <circle className={own.medalRing} cx="50" cy="50" r="37" />
      </svg>
      <span className={own.medalBody}>
        {looks[id].icon}
        <strong>{at >= 1000 ? `${at / 1000}K` : at}</strong>
      </span>
    </span>
  );
}

/** How many medals fit across, on a phone and beside each other from 48rem (Progress.module.css). */
const medalsShown = { phone: 3, wide: 6 };
const nextShown = 3;

/** The latest medals reached and the nearest ones to come, with how far along each is; the rest behind a button. */
export function Milestones({ families, today }: { families: MilestoneFamily[]; today: string }) {
  const id = useId();
  const [all, setAll] = useState(false);
  const reached = families
    .flatMap((family) => family.reached.map((step) => ({ ...step, id: family.id })))
    .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at);
  const next = families
    .flatMap((family) => (family.next === null ? [] : [{ ...family, at: family.next }]))
    .sort((a, b) => b.value / b.at - a.value / a.at);
  // More to show than fits: on any screen, or only on a phone.
  const more = reached.length > medalsShown.wide || next.length > nextShown;
  const morePhone = reached.length > medalsShown.phone;
  return (
    <section className={styles.card} aria-labelledby={id}>
      <CardHeader
        id={id}
        icon={<MedalIcon />}
        title="Milestones"
        action={reached.length > 0 && <span className={own.headerNote}>{reached.length} reached</span>}
      />
      {reached.length > 0 && (
        <ul className={own.medals} data-few={!all || undefined} aria-label="Milestones reached">
          {(all ? reached : reached.slice(0, medalsShown.wide)).map((step) => (
            <li key={`${step.id}:${step.at}`}>
              <Medal id={step.id} at={step.at} />
              <strong>{looks[step.id].name(step.at)}</strong>
              <span>{shortDate(step.date, today)}</span>
            </li>
          ))}
        </ul>
      )}
      {next.length > 0 && (
        <>
          <h4 className={own.group}>Next</h4>
          <ul className={own.next} aria-label="Next milestones">
            {(all ? next : next.slice(0, nextShown)).map((step) => (
              <li key={step.id} data-metric={looks[step.id].metric}>
                <span className={own.nextIcon} aria-hidden="true">
                  {looks[step.id].icon}
                </span>
                <span className={own.nextName}>{looks[step.id].name(step.at)}</span>
                <span className={own.nextValue}>
                  {/* Rounded down: 99.96 km isn't 100 yet. */}
                  {formatNumber(Math.floor(step.value * 10) / 10)}
                  <span> of {formatNumber(step.at)}</span>
                </span>
                <GoalBar value={step.value} goal={step.at} />
              </li>
            ))}
          </ul>
        </>
      )}
      {(more || morePhone) && (
        <ShowAll
          open={all}
          onToggle={setAll}
          more="Show all milestones"
          less="Show fewer milestones"
          phoneOnly={!more}
        />
      )}
    </section>
  );
}

/** The first medals there are to reach, for someone with nothing logged yet. */
export function FirstMedals() {
  const first: MilestoneId[] = ["workouts", "streak", "distance"];
  return (
    <ul className={own.medals} aria-label="First milestones">
      {first.map((family) => (
        <li key={family}>
          <Medal id={family} at={milestoneSteps[family][0]} locked />
          <strong>{looks[family].name(milestoneSteps[family][0])}</strong>
          <span className={ui.srOnly}>Not reached yet</span>
        </li>
      ))}
    </ul>
  );
}
