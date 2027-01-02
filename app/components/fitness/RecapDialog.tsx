"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  CloseIcon,
  DumbbellIcon,
  FlameIcon,
  MedalIcon,
  ShareIcon,
  ShoeIcon,
  StepsIcon,
  TargetIcon,
  TrophyIcon,
} from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { dateLabel } from "@/lib/calendar";
import {
  liftedLike,
  liftedText,
  recapsOn,
  weekLine,
  weekRecap,
  yearRecap,
  type WeekRecap,
  type YearRecap,
} from "@/lib/fitness-recap";
import { milestoneName, rangeLabel } from "@/lib/fitness-stats";
import {
  countOf,
  formatKg,
  formatKm,
  formatNumber,
  isDay,
  mondayOf,
  shortDate,
  type FitnessData,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { scoresOf } from "./habits";
import type { Metric } from "./parts";
import { Medal } from "./StatsMilestones";
import { remember } from "./stats-cache";
import { recapPicture, sharePicture, type PictureStat } from "./recap-picture";
import { markSeen, useSeen } from "./seen";
import { Sheet } from "./Sheet";
import { DayGrid } from "./StreakDialog";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";
import own from "./Recap.module.css";

// Looking back (lib/fitness-recap.ts): a week and a year in their best numbers, to
// open from Stats (offered once each is over, or looked up there), or from Monday's notification.
// What went less well is there as a number, never as a judgement.

const weekOfData = (data: FitnessData, monday: string, today: string) =>
  remember(data, `week:${monday}:${today}`, () => weekRecap(data, scoresOf(data, today), monday, today));
const yearOfData = (data: FitnessData, year: string, today: string) =>
  remember(data, `year:${year}:${today}`, () => yearRecap(data, scoresOf(data, today), year, today));

type TileProps = { label: string; value: string; note?: string | false | null; icon: ReactNode; metric?: Metric };

/** One of the numbers, on its metric's tint. */
function Tile({ label, value, note, icon, metric }: TileProps) {
  return (
    <div className={own.tile} data-metric={metric}>
      <dt>
        {icon}
        {label}
      </dt>
      <dd>
        <strong>{value}</strong>
        {note && <span>{note}</span>}
      </dd>
    </div>
  );
}

/** Its picture, made on this device once it is asked for, to share or to save. */
function Share({
  title,
  subtitle,
  stats,
  name,
  main,
}: {
  title: string;
  subtitle: string;
  stats: PictureStat[];
  /** The file's. */
  name: string;
  /** The main thing to do here. */
  main?: boolean;
}) {
  const [said, setSaid] = useState("");
  async function share() {
    setSaid("");
    const picture = await recapPicture({ title, subtitle, stats }).catch(() => null);
    if (!picture) return setSaid("The picture couldn’t be made on this device.");
    if ((await sharePicture(picture, name, title)) === "saved") setSaid("The picture is in your downloads.");
  }
  return (
    <div className={own.share}>
      <Button
        variant={main ? "primary" : undefined}
        className={main ? styles.go : styles.soft}
        onClick={() => void share()}
      >
        <ShareIcon />
        Share as a picture
      </Button>
      <p className={styles.sheetNote} role="status">
        {said}
      </p>
      <p className={styles.sheetNote}>
        Only these numbers are in it, and it is made on this device. Your body weight and supplements never are.
      </p>
    </div>
  );
}

/** A week's numbers, each beside the week before's once the week is over. */
function weekTiles({ stats, before, workoutsGoal, points, best }: WeekRecap, over: boolean): TileProps[] {
  const than = (had: number, as: (value: number) => string) => over && had > 0 && `${as(had)} the week before`;
  return [
    {
      label: "Workouts",
      value: `${formatNumber(stats.workouts)} of ${workoutsGoal}`,
      note: than(before.workouts, formatNumber),
      icon: <DumbbellIcon />,
      metric: "lifting" as const,
    },
    stats.volumeKg > 0 && {
      label: "Lifted",
      value: liftedText(stats.volumeKg),
      note: than(before.volumeKg, liftedText),
      icon: <MedalIcon />,
      metric: "lifting" as const,
    },
    stats.runs > 0 && {
      label: stats.runs === 1 ? "In a run" : `In ${stats.runs} runs`,
      value: formatKm(stats.distanceM),
      note: than(before.distanceM, formatKm),
      icon: <ShoeIcon />,
      metric: "running" as const,
    },
    {
      label: "Points",
      value: formatNumber(points),
      note: best && "Your most in a week",
      icon: <TargetIcon />,
    },
  ].filter((tile) => tile !== false);
}

/** A week to look back on (panel week:<monday>): its days, its numbers, its records, and the weeks in a row. */
export function WeekDialog({ monday }: { monday: string }) {
  const { counted: data, today } = useFitness();
  const { closePanel } = useAppView();
  useEffect(() => markSeen(`week:${monday}`), [monday]);
  if (!data) return null;
  const real = isDay(monday) && mondayOf(monday) === monday && monday <= today;
  const recap = real ? weekOfData(data, monday, today) : null;
  if (!recap)
    return (
      <Sheet title="Your week" onClose={closePanel}>
        <p className={styles.sheetLead}>Nothing was logged in this week.</p>
      </Sheet>
    );
  const { stats, records, weeks, best } = recap;
  const over = recap.to < today;
  const dates = rangeLabel(recap, recap.from.slice(0, 4) !== today.slice(0, 4));
  const picture: (PictureStat | false)[] = [
    { label: "Days that counted", value: `${stats.counted} of ${stats.days}`, ink: "days" },
    stats.workouts > 0 && { label: "Workouts", value: formatNumber(stats.workouts), ink: "lifting" },
    stats.volumeKg > 0 && { label: "Lifted", value: liftedText(stats.volumeKg), ink: "lifting" },
    stats.runs > 0 && { label: "Run", value: formatKm(stats.distanceM), ink: "running" },
    records.length > 0 && {
      label: records.length === 1 ? "Personal record" : "Personal records",
      value: String(records.length),
      ink: "record",
    },
  ];
  return (
    <Sheet title={over ? "Your week" : "Your week so far"} onClose={closePanel}>
      <div className={own.top}>
        <p className={own.when}>{dates}</p>
        <p className={own.headline}>
          <strong>
            {stats.counted} of {countOf(stats.days, "day")}
          </strong>{" "}
          counted
        </p>
        {best && over && (
          <p className={own.best}>
            <TrophyIcon />
            Your best week so far
          </p>
        )}
      </div>
      <DayGrid data={data} today={today} from={monday} weeks={1} />
      <dl className={own.tiles}>
        {weekTiles(recap, over).map((tile) => (
          <Tile key={tile.label} {...tile} />
        ))}
      </dl>
      {weeks > 1 && (
        <p className={own.line}>
          <FlameIcon />
          That&rsquo;s {weeks} weeks in a row with your workouts done.
        </p>
      )}
      {records.length > 0 && (
        <section className={own.group}>
          <h3>{records.length === 1 ? "A personal record" : `${records.length} personal records`}</h3>
          <ul className={own.records} data-metric="lifting">
            {records.map(({ exerciseId, name, set }) => (
              <li key={exerciseId}>
                <TrophyIcon />
                <span>{name}</span>
                <strong>{set}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Share
        title={over ? "My week" : "My week so far"}
        subtitle={dates}
        stats={picture.filter((stat) => stat !== false)}
        name={`fitness-week-${monday}.png`}
      />
    </Sheet>
  );
}

/** A year's numbers: those there is something in. */
function yearTiles(recap: YearRecap, today: string): TileProps[] {
  const { stats, favourite, heaviest, longestRun, streak, records, points } = recap;
  return [
    stats.workouts > 0 && {
      label: "Workouts",
      value: formatNumber(stats.workouts),
      note: favourite && `${favourite.name} in ${formatNumber(favourite.workouts)} of them`,
      icon: <DumbbellIcon />,
      metric: "lifting" as const,
    },
    stats.volumeKg > 0 && {
      label: "Lifted",
      value: liftedText(stats.volumeKg),
      note: liftedLike(stats.volumeKg),
      icon: <MedalIcon />,
      metric: "lifting" as const,
    },
    heaviest && {
      label: "Heaviest set",
      value: formatKg(heaviest.kg),
      note: `${heaviest.name}, ${countOf(heaviest.reps, "rep")}`,
      icon: <TrophyIcon />,
      metric: "lifting" as const,
    },
    stats.runs > 0 && {
      label: "Run",
      value: formatKm(stats.distanceM),
      note: `in ${countOf(stats.runs, "run")}`,
      icon: <ShoeIcon />,
      metric: "running" as const,
    },
    longestRun && {
      label: "Longest run",
      value: formatKm(longestRun.distanceM),
      note: shortDate(longestRun.date, today),
      icon: <ShoeIcon />,
      metric: "running" as const,
    },
    streak > 1 && {
      label: "Days in a row",
      value: formatNumber(streak),
      note: `${countOf(stats.counted, "day")} counted in all`,
      icon: <FlameIcon />,
    },
    // A few days say nothing of a year.
    stats.steps !== null &&
      stats.stepsDays >= 30 && {
        label: "Steps a day",
        value: formatNumber(Math.round(stats.steps)),
        note: `over ${countOf(stats.stepsDays, "day")}`,
        icon: <StepsIcon />,
        metric: "steps" as const,
      },
    records > 0 && {
      label: records === 1 ? "Personal record" : "Personal records",
      value: formatNumber(records),
      icon: <TrophyIcon />,
      metric: "lifting" as const,
    },
    { label: "Points", value: formatNumber(points), icon: <TargetIcon /> },
  ].filter((tile) => !!tile);
}

const medalsShown = 6;

/** A year to look back on (panel year:<year>): the days trained, its numbers, the milestones reached in it, and its picture. */
export function YearDialog({ year }: { year: string }) {
  const { counted: data, today } = useFitness();
  const { closePanel } = useAppView();
  useEffect(() => markSeen(`year:${year}`), [year]);
  if (!data) return null;
  const recap = /^\d{4}$/.test(year) ? yearOfData(data, year, today) : null;
  if (!recap)
    return (
      <Sheet title="Your year" onClose={closePanel}>
        <p className={styles.sheetLead}>Nothing was logged in this year.</p>
      </Sheet>
    );
  const { stats, trainedDays, bestMonth, milestones, streak, records } = recap;
  const over = recap.to < today;
  const picture: (PictureStat | false)[] = [
    trainedDays > 0 && { label: "Days trained", value: formatNumber(trainedDays), ink: "days" },
    stats.workouts > 0 && { label: "Workouts", value: formatNumber(stats.workouts), ink: "lifting" },
    stats.volumeKg > 0 && { label: "Lifted", value: liftedText(stats.volumeKg), ink: "lifting" },
    stats.runs > 0 && { label: "Run", value: formatKm(stats.distanceM), ink: "running" },
    streak > 1 && { label: "Days in a row", value: formatNumber(streak), ink: "days" },
    records > 0 && {
      label: records === 1 ? "Personal record" : "Personal records",
      value: formatNumber(records),
      ink: "record",
    },
    // Only habits logged: they are what the year was.
    stats.steps !== null && { label: "Steps a day", value: formatNumber(Math.round(stats.steps)), ink: "steps" },
  ];
  return (
    <Sheet title={`Your ${year}`} onClose={closePanel}>
      <div className={own.top}>
        <p className={own.headline}>
          <strong>{countOf(trainedDays || stats.counted, "day")}</strong> {trainedDays ? "trained" : "counted"}
        </p>
        <p className={styles.sheetLead}>
          {bestMonth && bestMonth.days < trainedDays
            ? `The most in ${dateLabel(`${bestMonth.month}-01`, { month: "long" })}: ${bestMonth.days}.`
            : ""}
          {!over && " And it isn’t over yet."}
        </p>
      </div>
      <dl className={own.tiles}>
        {yearTiles(recap, today).map((tile) => (
          <Tile key={tile.label} {...tile} />
        ))}
      </dl>
      {milestones.length > 0 && (
        <section className={own.group}>
          <h3>{countOf(milestones.length, "milestone")} reached</h3>
          <ul className={own.medals}>
            {milestones.slice(0, medalsShown).map(({ id, at }) => (
              <li key={`${id}:${at}`}>
                <Medal id={id} at={at} />
                {milestoneName(id, at)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Share
        main
        title={`My ${year}`}
        subtitle="A year in Fitness"
        stats={picture.filter((stat) => stat !== false).slice(0, 6)}
        name={`fitness-${year}.png`}
      />
    </Sheet>
  );
}

/** One of them offered in Stats: what it is, in a line, and × to put it off. */
function Offer({ panel, title, line, open }: { panel: string; title: string; line: string; open: string }) {
  const { openPanel } = useAppView();
  const id = useId();
  return (
    <section className={`${styles.lead} ${look.lead} ${own.offer}`} data-quiet aria-labelledby={id}>
      <div className={look.leadText}>
        <h2 id={id} className={styles.leadName}>
          {title}
        </h2>
        <p className={styles.cardNote}>{line}</p>
      </div>
      <Button className={styles.soft} onClick={() => openPanel(panel)}>
        {open}
      </Button>
      <button
        type="button"
        className={styles.iconButton}
        aria-label={`Hide ${title.toLowerCase()}`}
        onClick={() => markSeen(panel)}
      >
        <CloseIcon />
      </button>
    </section>
  );
}

/** What there is to look back on, over the rest of Stats until it is opened or put off: the year at its end, or else last week. */
export function RecapOffer({ data }: { data: FitnessData }) {
  const { today } = useFitness();
  const seen = useSeen();
  if (!seen) return null;
  const { monday, year } = recapsOn(today);
  const past = year && !seen.has(`year:${year}`) ? yearOfData(data, year, today) : null;
  // A year of a few days is no year yet.
  if (past && past.stats.counted >= 14)
    return (
      <Offer
        panel={`year:${year}`}
        title={`Your ${year}`}
        line={`${countOf(past.trainedDays || past.stats.counted, "day")} ${past.trainedDays ? "trained" : "counted"}, and what they came to.`}
        open="Look back"
      />
    );
  const week = monday && !seen.has(`week:${monday}`) ? weekOfData(data, monday, today) : null;
  return week ? (
    <Offer
      panel={`week:${monday}`}
      title={week.best ? "Your best week so far" : "Last week"}
      line={weekLine(week)}
      open="Look back"
    />
  ) : null;
}

/** Whether a week or a year has anything to look back on, for the way to it in Stats. */
export const hasRecap = (data: FitnessData, kind: string, from: string, today: string) =>
  kind === "week" ? !!weekOfData(data, from, today) : kind === "year" && !!yearOfData(data, from.slice(0, 4), today);
