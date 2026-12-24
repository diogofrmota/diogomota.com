"use client";
import { useEffect, useId, useRef, useState } from "react";
import {
  ChevronRightIcon,
  CloseIcon,
  FlagIcon,
  PencilIcon,
  PlusIcon,
  ShoeIcon,
  TrophyIcon,
} from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { dateLabel } from "@/lib/calendar";
import {
  countdown,
  daysUntil,
  goalPaceOf,
  paceGap,
  paceGapText,
  plannedRaces,
  raceForecast,
  raceResults,
  shareOf,
  weekGoals,
  weekOf,
} from "@/lib/fitness-goals";
import {
  countOf,
  formatDuration,
  formatKm,
  formatNumber,
  formatPace,
  longDate,
  mondayOf,
  paceOf,
  runKindLabels,
  runLine,
  shortDate,
  type Race,
  type Run,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { Ring, Segments } from "./parts";
import {
  BestBadge,
  bestRuns,
  distanceName,
  forecastText,
  GoalMet,
  raceKinds,
  setSavedRun,
  useSavedRun,
} from "./RunParts";
import styles from "./Fitness.module.css";
import own from "./Running.module.css";

/** What a list shows at first, and how many more each Show more brings. */
const first = { runs: 8, results: 5 };
const more = 20;

/** A list that starts short, with Show more under it, which puts the focus on the first of what it brings. */
function useShowMore(start: number) {
  const [limit, setLimit] = useState(start);
  const section = useRef<HTMLElement>(null);
  const from = useRef<number | null>(null);
  useEffect(() => {
    if (from.current === null) return;
    section.current?.querySelectorAll<HTMLElement>("li > button")[from.current]?.focus({ preventScroll: true });
    from.current = null;
  }, [limit]);
  const showMore = () => {
    from.current = limit;
    setLimit(limit + more);
  };
  return { limit, section, showMore };
}

/** "21.1 km · Official", kept on one line where the day before it leaves no room. */
const together = ({ distanceM, kind }: { distanceM: number; kind: Run["kind"] }) =>
  [formatKm(distanceM), kind !== "training" && raceKinds[kind]].filter(Boolean).join(" · ").replace(/ /g, "\u00a0");

const EditRace = ({ race }: { race: Race }) => {
  const { openPanel } = useAppView();
  return (
    <button
      type="button"
      className={`${styles.iconButton} ${own.corner}`}
      aria-label={`Edit ${race.name}`}
      onClick={() => openPanel(`race:${race.id}`)}
    >
      <PencilIcon />
    </button>
  );
};

/** The races whose day has passed without a result: the latest as what to do now, any others on a line each. */
function RacesToLog({ races, today }: { races: readonly Race[]; today: string }) {
  const { openPanel } = useAppView();
  const about = (race: Race) =>
    `${shortDate(race.date, today)} · ${formatKm(race.distanceM)}${race.goalS === null ? "" : ` · goal ${formatDuration(race.goalS)}`}`;
  return (
    <ul className={own.toLog} aria-label="Races to log">
      {races.map((race, i) => (
        <li key={race.id} className={i ? own.alsoToLog : `${styles.lead} ${own.due}`}>
          <div className={own.toLogText}>
            {i === 0 && <p className={styles.eyebrow}>How did it go?</p>}
            <h2 className={i ? own.toLogName : `${styles.leadName} ${own.clamp}`}>{race.name}</h2>
            <p className={own.label}>{about(race)}</p>
          </div>
          <Button
            variant={i ? undefined : "primary"}
            className={i ? styles.soft : styles.go}
            aria-label={`Log the result of ${race.name}`}
            onClick={() => openPanel(`new-run:${race.date}:${race.id}`)}
          >
            Log the result
          </Button>
          <EditRace race={race} />
        </li>
      ))}
    </ul>
  );
}

/** The next race: how long until it, its goal, and what recent runs say it would take. */
function NextRace({
  race,
  runs,
  today,
  main,
}: {
  race: Race;
  runs: readonly Run[];
  today: string;
  /** Whether, on its day, logging its result is the one thing to do. */
  main: boolean;
}) {
  const { openPanel } = useAppView();
  const id = useId();
  const days = daysUntil(race.date, today);
  const goalPace = goalPaceOf(race);
  const forecast = raceForecast(runs, race.distanceM, today);
  return (
    <section className={`${styles.lead} ${own.next}`} aria-labelledby={id}>
      <p className={styles.eyebrow}>
        {days === 0 ? "Race day" : "Next race"} · {raceKinds[race.kind]}
      </p>
      <EditRace race={race} />
      <div className={own.nextMain}>
        <div>
          <h2 id={id} className={`${styles.leadName} ${own.clamp}`}>
            {race.name}
          </h2>
          <p className={own.label}>{longDate(race.date)}</p>
        </div>
        <p className={own.countdown}>
          {days > 1 ? (
            <>
              <strong>{formatNumber(days)}</strong> <span>days to go</span>
            </>
          ) : (
            <strong data-word>{countdown(race.date, today)}</strong>
          )}
        </p>
      </div>
      <dl className={own.figures}>
        <div>
          <dt>Distance</dt>
          <dd>{formatKm(race.distanceM)}</dd>
        </div>
        {race.goalS !== null && (
          <div>
            <dt>Goal</dt>
            <dd>{formatDuration(race.goalS)}</dd>
          </div>
        )}
        {goalPace !== null && (
          <div>
            <dt>Goal pace</dt>
            <dd>{formatPace(goalPace)}</dd>
          </div>
        )}
        {race.goalS === null && days > 0 && (
          <button type="button" className={own.link} onClick={() => openPanel(`race:${race.id}`)}>
            Set a goal time
          </button>
        )}
      </dl>
      <p className={own.forecast}>
        {forecast ? (
          <>
            Recent runs say <strong>{formatDuration(forecast)}</strong>
            {race.goalS !== null && `, ${forecastText(forecast, race.goalS).replace(/^R/, "r")}`}
          </>
        ) : (
          `Run ${formatKm(Math.max(1000, race.distanceM / 4))} or more to see what you are on form for.`
        )}
      </p>
      {days === 0 && (
        <Button
          variant={main ? "primary" : undefined}
          className={main ? styles.go : styles.soft}
          onClick={() => openPanel(`new-run:${race.date}:${race.id}`)}
        >
          Log the result
        </Button>
      )}
    </section>
  );
}

/** No race to come: what planning one gives, with what recent runs say of the usual distances. */
function NoRace({ runs, today }: { runs: readonly Run[]; today: string }) {
  const { openPanel } = useAppView();
  const id = useId();
  const onForm = [5000, 10_000, 21_097].flatMap((distanceM) => {
    const time = raceForecast(runs, distanceM, today);
    return time ? [{ distanceM, time }] : [];
  });
  return (
    <section className={`${styles.lead} ${own.noRace}`} aria-labelledby={id}>
      <h2 id={id} className={styles.leadName}>
        Give your runs a finish line
      </h2>
      <p className={own.forecast}>
        {onForm.length
          ? "Your recent runs say you are on form for:"
          : "Plan a race, official or among friends, and see the pace to hold and the days to go."}
      </p>
      {onForm.length > 0 && (
        <dl className={own.figures}>
          {onForm.map(({ distanceM, time }) => (
            <div key={distanceM}>
              <dt>{distanceName(distanceM)}</dt>
              <dd>{formatDuration(time)}</dd>
            </div>
          ))}
        </dl>
      )}
      <Button className={styles.soft} onClick={() => openPanel("new-race")}>
        <PlusIcon />
        Plan a race
      </Button>
    </section>
  );
}

/** What the run just logged came to: its pace, against the one aimed for, and whether it is a best. */
function SavedRun({
  run,
  runs,
  today,
  onClose,
}: {
  run: Run;
  runs: readonly Run[];
  today: string;
  onClose: () => void;
}) {
  const id = useId();
  const title = useRef<HTMLHeadingElement>(null);
  const [said, setSaid] = useState("");
  const gap = paceGap(run);
  const best = bestRuns(runs).has(run.id) ? `Personal best: your fastest ${distanceName(run.distanceM)}` : "";
  const week = weekOf(today).includes(run.date)
    ? `${formatKm(runs.reduce((sum, r) => (mondayOf(r.date) === mondayOf(today) ? sum + r.distanceM : sum), 0))} this week`
    : "";
  const what = `${formatKm(run.distanceM)} in ${formatDuration(run.durationS)}`;
  const line = [what, formatPace(paceOf(run)), gap === null ? "" : paceGapText(gap), best || week]
    .filter(Boolean)
    .join(". ");
  // Once its form has closed: under an open dialog nothing is read out, and focus isn't back yet.
  const atFirst = useRef(line);
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.querySelector("dialog[open]")) return;
      clearInterval(timer);
      setSaid(atFirst.current);
      // The button that opened the form went with the race it was for.
      if (!document.activeElement || document.activeElement === document.body) {
        title.current?.focus({ preventScroll: true });
      }
      title.current?.scrollIntoView({ block: "nearest" });
    }, 100);
    return () => clearInterval(timer);
  }, []);
  return (
    <section className={`${styles.card} ${own.saved}`} aria-labelledby={id}>
      <h2 id={id} ref={title} tabIndex={-1} className={styles.eyebrow}>
        {run.kind === "training" ? "Run saved" : "Result saved"}
      </h2>
      <button type="button" className={`${styles.iconButton} ${own.corner}`} aria-label="Dismiss" onClick={onClose}>
        <CloseIcon />
      </button>
      <div className={own.savedMain}>
        <p className={own.savedPace}>
          {formatDuration(paceOf(run))} <small>/km</small>
        </p>
        <div>
          {run.name && <p className={`${own.savedName} ${own.clamp}`}>{run.name}</p>}
          <p>{what}</p>
          {gap !== null && <p>{gap <= 0 ? <GoalMet>{paceGapText(gap)}</GoalMet> : paceGapText(gap)}</p>}
          {best ? (
            <p className={own.best}>
              <TrophyIcon />
              <span>{best}</span>
            </p>
          ) : (
            week && <p className={own.label}>{week}</p>
          )}
        </div>
      </div>
      <p role="status" className={ui.srOnly}>
        {said}
      </p>
    </section>
  );
}

/** This week's distance against its goal, and the days it was run on. */
function Week({ runs }: { runs: readonly Run[] }) {
  const { data, today } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const week = weekGoals({ workouts: [], runs: [...runs], goals: data!.goals }, today);
  const goal = week.distanceGoalM;
  const left = goal === null ? 0 : Math.max(0, goal - week.distanceM);
  const days = weekOf(today).map((date) => ({
    date,
    metres: runs.reduce((sum, run) => (run.date === date ? sum + run.distanceM : sum), 0),
  }));
  const most = Math.max(...days.map((day) => day.metres), 1);
  const km = formatNumber(Math.round(week.distanceM / 100) / 10);
  return (
    <section className={`${styles.card} ${own.week}`} aria-labelledby={id}>
      <div className={own.weekHead}>
        <h2 id={id}>This week</h2>
        <button type="button" className={own.link} onClick={() => openPanel("goals")}>
          {goal === null ? "Set a goal" : "Edit goal"}
        </button>
      </div>
      <div className={own.weekBody}>
        <span className={own.weekRing}>
          <Ring share={goal === null ? 0 : shareOf(week.distanceM, goal)} size={112} width={11}>
            <span className={own.ringValue}>{km}</span>
            <span className={own.label}>km</span>
          </Ring>
        </span>
        <div className={own.weekText}>
          <p className={own.weekLead}>
            {goal === null ? (
              week.runs ? (
                countOf(week.runs, "run")
              ) : (
                "No runs yet"
              )
            ) : left ? (
              `${formatKm(left)} to go`
            ) : (
              <GoalMet>Goal met</GoalMet>
            )}
          </p>
          <p className={own.label}>
            {goal === null
              ? "Pick a distance to aim for each week."
              : `of ${formatKm(goal)}${week.runs ? ` · ${countOf(week.runs, "run")}` : ""}`}
          </p>
          <ul className={own.days} aria-label="Distance each day">
            {days.map(({ date, metres }) => (
              <li key={date} data-today={date === today || undefined}>
                <span className={own.dayTrack} aria-hidden="true">
                  {metres > 0 && <span style={{ blockSize: `${Math.max(20, (metres / most) * 100)}%` }} />}
                </span>
                <span aria-hidden="true">{dateLabel(date, { weekday: "narrow" })}</span>
                <span className={ui.srOnly}>
                  {dateLabel(date, { weekday: "long" })}: {metres ? formatKm(metres) : "no run"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

const DayBadge = ({ date }: { date: string }) => (
  <time className={styles.dateBadge} dateTime={date}>
    <span>{dateLabel(date, { weekday: "short" })}</span>
    <strong>{Number(date.slice(8))}</strong>
  </time>
);

/** A race run: its time and pace, and how that compared with its goal. */
function ResultRow({ run, best, today }: { run: Run; best: boolean; today: string }) {
  const { openPanel } = useAppView();
  const gap = paceGap(run);
  return (
    <li>
      <button type="button" className={`${styles.row} ${own.result}`} onClick={() => openPanel(`run:${run.id}`)}>
        <span className={`${own.resultName} ${own.clamp}`}>{run.name || runKindLabels[run.kind]}</span>
        <span className={own.resultTime}>{formatDuration(run.durationS)}</span>
        <span className={own.resultMeta}>{`${shortDate(run.date, today)} · ${together(run)}`}</span>
        <span className={own.resultPace}>{formatPace(paceOf(run))}</span>
        {(best || gap !== null) && (
          <span className={own.resultMarks}>
            {gap !== null && (
              <span className={own.gap}>{gap <= 0 ? <GoalMet>{paceGapText(gap)}</GoalMet> : paceGapText(gap)}</span>
            )}
            {best && <BestBadge />}
          </span>
        )}
      </button>
    </li>
  );
}

const filters = [
  { id: "all", label: "All" },
  { id: "official", label: "Official" },
  { id: "casual", label: "Casual" },
] as const;

function Results({ runs, today }: { runs: readonly Run[]; today: string }) {
  const [picked, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const { limit, section, showMore } = useShowMore(first.results);
  const id = useId();
  const races = raceResults(runs);
  if (!races.length) return null;
  const best = bestRuns(runs);
  // Only something to pick with both kinds there.
  const both = races.some((run) => run.kind === "official") && races.some((run) => run.kind === "casual");
  const filter = both ? picked : "all";
  const shown = races.filter((run) => filter === "all" || run.kind === filter);
  return (
    <section ref={section} className={styles.section} aria-labelledby={id}>
      <div className={styles.sectionHeader}>
        <h2 id={id}>Race results</h2>
      </div>
      {both && (
        <Segments
          label="Show races"
          layoutId={`${id}-filter`}
          options={filters}
          value={filter}
          onChange={setFilter}
          small
        />
      )}
      <div className={own.list}>
        <ul className={styles.rows} aria-label="Race results">
          {shown.slice(0, limit).map((run) => (
            <ResultRow key={run.id} run={run} best={best.has(run.id)} today={today} />
          ))}
        </ul>
      </div>
      {shown.length > limit && (
        <Button className={`${styles.soft} ${styles.showMore}`} onClick={showMore}>
          Show more races
        </Button>
      )}
    </section>
  );
}

/** A run of the list: its distance first, then its time, its pace, and whether that met its goal. */
function RunRow({ run, saved }: { run: Run; saved: boolean }) {
  const { openPanel } = useAppView();
  const gap = paceGap(run);
  const name = run.kind === "training" ? "Run" : run.name || runKindLabels[run.kind];
  return (
    <li>
      <button
        type="button"
        className={`${styles.row} ${own.runRow}`}
        data-saved={saved || undefined}
        onClick={() => openPanel(`run:${run.id}`)}
      >
        {/* In a sentence for screen readers, in place of what is drawn. */}
        <span
          className={ui.srOnly}
        >{`${name} ${runLine(run)}${gap === null ? "" : `, ${gap <= 0 ? "goal pace met" : paceGapText(gap)}`}, ${longDate(run.date)}`}</span>
        <span className={own.runDrawn} aria-hidden="true">
          <DayBadge date={run.date} />
          <span className={`${styles.rowText} ${own.runText}`}>
            <span className={own.runDistance}>{formatKm(run.distanceM)}</span>
            <span className={own.runMeta}>
              {formatDuration(run.durationS)}
              {run.kind !== "training" && (
                <span className={own.runRace}>
                  <FlagIcon />
                  <span>{name}</span>
                </span>
              )}
            </span>
          </span>
          <span className={own.runPace}>
            <strong>{formatPace(paceOf(run))}</strong>
            {gap !== null && (
              <span className={own.gap}>
                {gap <= 0 ? <GoalMet>Goal met</GoalMet> : `${formatDuration(gap)} off goal`}
              </span>
            )}
          </span>
          <ChevronRightIcon />
        </span>
      </button>
    </li>
  );
}

function Runs({ runs, saved }: { runs: readonly Run[]; saved: string | null }) {
  const { limit, section, showMore } = useShowMore(first.runs);
  const id = useId();
  const months: { label: string; metres: number; runs: Run[] }[] = [];
  runs.forEach((run, i) => {
    const label = dateLabel(run.date, { month: "long", year: "numeric" });
    if (months.at(-1)?.label !== label) months.push({ label, metres: 0, runs: [] });
    // The month's distance is all of its runs', shown yet or not.
    months.at(-1)!.metres += run.distanceM;
    if (i < limit) months.at(-1)!.runs.push(run);
  });
  return (
    <section ref={section} className={styles.section} aria-labelledby={id}>
      <div className={styles.sectionHeader}>
        <h2 id={id}>All runs</h2>
      </div>
      {runs.length ? (
        months
          .filter((month) => month.runs.length)
          .map((month) => (
            <div key={month.label} className={own.list}>
              <div className={own.monthHead}>
                <h3>{month.label}</h3>
                <span>{formatKm(month.metres)}</span>
              </div>
              <ul
                className={`${styles.rows} ${own.runs}`}
                data-many={month.runs.length > 1 || undefined}
                aria-label={`Runs in ${month.label}`}
              >
                {month.runs.map((run) => (
                  <RunRow key={run.id} run={run} saved={run.id === saved} />
                ))}
              </ul>
            </div>
          ))
      ) : (
        <div className={own.firstRun}>
          <span className={styles.cardIcon} aria-hidden="true">
            <ShoeIcon />
          </span>
          <p>Your runs will be listed here by month, each with its pace. A distance and a time are all it takes.</p>
        </div>
      )}
      {runs.length > limit && (
        <Button className={`${styles.soft} ${styles.showMore}`} onClick={showMore}>
          Show more runs
        </Button>
      )}
    </section>
  );
}

/** Its own shapes while the data loads for the first time: the next race, what to do, the week, the runs. */
function RunningSkeleton() {
  return (
    <div className={own.running} data-metric="running" aria-hidden="true">
      <div className={own.top} data-race>
        <span className={`${styles.skeleton} ${own.nextSkeleton}`} />
        <div className={own.actions}>
          <span className={styles.skeleton} />
          <span className={styles.skeleton} />
        </div>
        <span className={`${styles.skeleton} ${own.weekSkeleton}`} />
      </div>
      <span className={`${styles.skeleton} ${own.runsSkeleton}`} />
    </div>
  );
}

/**
 * Workouts' Running side: a race whose result isn't logged, then the next one with
 * its countdown, goal and what recent runs say of it; Log a run; the week's
 * distance; the other races to come and the results; then every run, by month.
 * One button is filled: the result to log, or else Log a run.
 */
export function RunningSection() {
  const { data, today, hidden } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const savedId = useSavedRun();
  const logRun = useRef<HTMLButtonElement>(null);
  if (!data) return <RunningSkeleton />;
  // What waits for its Undo is gone from here: a race whose result was deleted is open again.
  const runs = data.runs.filter((run) => !hidden.has(run.id));
  const races = data.races.filter((race) => !hidden.has(race.id));
  const { coming, toLog } = plannedRaces({ runs, races }, today);
  const [next, ...later] = coming;
  const saved = runs.find((run) => run.id === savedId);
  const resultDue = toLog.length > 0 || next?.date === today;
  return (
    <div className={own.running} data-metric="running">
      <div className={own.top} data-race={next ? true : undefined}>
        {saved && (
          <SavedRun
            key={saved.id}
            run={saved}
            runs={runs}
            today={today}
            onClose={() => {
              setSavedRun(null);
              logRun.current?.focus({ preventScroll: true });
            }}
          />
        )}
        {toLog.length > 0 && <RacesToLog races={toLog} today={today} />}
        {next && <NextRace race={next} runs={runs} today={today} main={!toLog.length} />}
        <div className={own.actions}>
          <Button
            ref={logRun}
            variant={resultDue ? undefined : "primary"}
            className={resultDue ? styles.soft : styles.go}
            onClick={() => openPanel(`new-run:${today}`)}
          >
            <ShoeIcon />
            Log a run
          </Button>
          {next && (
            <Button className={styles.soft} onClick={() => openPanel("new-race")}>
              <PlusIcon />
              Plan a race
            </Button>
          )}
        </div>
        <Week runs={runs} />
        {!next && <NoRace runs={runs} today={today} />}
      </div>
      <div className={own.races}>
        {later.length > 0 && (
          <section className={styles.section} aria-labelledby={id}>
            <div className={styles.sectionHeader}>
              <h2 id={id}>Races to come</h2>
            </div>
            <div className={own.list}>
              <ul className={styles.rows} aria-label="Races to come">
                {later.map((race) => (
                  <li key={race.id}>
                    <button
                      type="button"
                      className={`${styles.row} ${own.result}`}
                      onClick={() => openPanel(`race:${race.id}`)}
                    >
                      <span className={`${own.resultName} ${own.clamp}`}>{race.name}</span>
                      <span className={own.resultTime}>{countdown(race.date, today)}</span>
                      <span className={own.resultMeta}>{`${shortDate(race.date, today)} · ${together(race)}`}</span>
                      <span className={own.resultPace}>
                        {race.goalS === null ? "No goal yet" : `Goal ${formatDuration(race.goalS)}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
        <Results runs={runs} today={today} />
      </div>
      <Runs runs={runs} saved={saved?.id ?? null} />
    </div>
  );
}
