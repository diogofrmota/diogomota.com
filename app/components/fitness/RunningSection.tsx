"use client";
import { useId, useState } from "react";
import { ChevronRightIcon, FlagIcon, PencilIcon, PlusIcon, ShoeIcon } from "@/components/common/icons";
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
  paceOf,
  runKindLabels,
  runLine,
  shortDate,
  type Race,
  type Run,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { Ring } from "./parts";
import { BestBadge, bestRuns, distanceName, forecastText, GoalMet, KindBadge } from "./RunParts";
import styles from "./Fitness.module.css";
import own from "./Running.module.css";

const pageSize = 20;

/** A number with its label under it, on the hero. */
function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** The next race: how long until it, its goal, and what recent runs say it would take. */
function NextRace({ race, runs, today }: { race: Race; runs: readonly Run[]; today: string }) {
  const { openPanel } = useAppView();
  const id = useId();
  const days = daysUntil(race.date, today);
  const goalPace = goalPaceOf(race);
  const forecast = raceForecast(runs, race.distanceM, today);
  return (
    <section className={own.hero} aria-labelledby={id}>
      <div className={own.heroTop}>
        <span className={own.eyebrow}>
          <FlagIcon />
          {days === 0 ? "Race day" : "Next race"}
        </span>
        <KindBadge kind={race.kind} />
        <button
          type="button"
          className={own.heroEdit}
          aria-label={`Edit ${race.name}`}
          onClick={() => openPanel(`race:${race.id}`)}
        >
          <PencilIcon />
        </button>
      </div>
      <div className={own.heroMain}>
        <div>
          <h2 id={id}>{race.name}</h2>
          <p>{longDate(race.date)}</p>
        </div>
        <p className={own.countdown}>
          {days > 1 ? (
            <>
              <strong>{formatNumber(days)}</strong> <span>days to go</span>
            </>
          ) : (
            <strong>{countdown(race.date, today)}</strong>
          )}
        </p>
      </div>
      <dl className={own.figures}>
        <Figure label="Distance" value={formatKm(race.distanceM)} />
        {race.goalS !== null && <Figure label="Goal time" value={formatDuration(race.goalS)} />}
        {goalPace !== null && <Figure label="Goal pace" value={formatPace(goalPace)} />}
      </dl>
      {days === 0 ? (
        <Button className={own.heroButton} onClick={() => openPanel(`new-run:${race.date}:${race.id}`)}>
          Log the result
        </Button>
      ) : (
        <div className={own.forecast}>
          {forecast ? (
            <>
              <p>
                On form for <strong>{formatDuration(forecast)}</strong>,{" "}
                {formatPace(paceOf({ distanceM: race.distanceM, durationS: forecast }))}
              </p>
              <small>
                {race.goalS !== null && `${forecastText(forecast, race.goalS)}. `}Estimated from your recent runs.
              </small>
            </>
          ) : (
            <small>
              Log a run of {formatKm(Math.max(1000, race.distanceM / 4))} or more to see what you are on form for.
            </small>
          )}
        </div>
      )}
      {race.goalS === null && days > 0 && (
        <Button className={own.heroButton} onClick={() => openPanel(`race:${race.id}`)}>
          Set a goal time
        </Button>
      )}
    </section>
  );
}

/** No race to come: what planning one gives, with the user's own form or an example. */
function NoRace({ runs, today }: { runs: readonly Run[]; today: string }) {
  const { openPanel } = useAppView();
  const id = useId();
  const onForm = [5000, 10_000, 21_097].flatMap((distanceM) => {
    const time = raceForecast(runs, distanceM, today);
    return time ? [{ distanceM, time }] : [];
  });
  return (
    <section className={own.hero} aria-labelledby={id}>
      <div className={own.heroTop}>
        <span className={own.eyebrow}>
          <FlagIcon />
          Next race
        </span>
      </div>
      <div className={own.heroMain}>
        <div>
          <h2 id={id}>Give your runs a finish line</h2>
          <p>Plan a race, official or among friends, and see the pace to hold and the days to go.</p>
        </div>
      </div>
      <div className={own.example}>
        <small>{onForm.length ? "On form for, estimated from your recent runs" : "For example"}</small>
        <dl className={own.figures}>
          {onForm.length ? (
            onForm.map(({ distanceM, time }) => (
              <Figure key={distanceM} label={distanceName(distanceM)} value={formatDuration(time)} />
            ))
          ) : (
            <>
              <Figure label="Distance" value="10 km" />
              <Figure label="Goal time" value="55:00" />
              <Figure label="Goal pace" value="5:30 /km" />
            </>
          )}
        </dl>
      </div>
      <Button className={own.heroButton} onClick={() => openPanel("new-race")}>
        <PlusIcon />
        Plan a race
      </Button>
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
        <Ring share={goal === null ? 0 : shareOf(week.distanceM, goal)} size={112} width={11}>
          <span className={own.ringValue}>{km}</span>
          <span className={own.label}>km</span>
        </Ring>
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
        <span className={own.resultName}>{run.name || runKindLabels[run.kind]}</span>
        <span className={own.resultTime}>{formatDuration(run.durationS)}</span>
        <span className={own.resultMeta}>
          {shortDate(run.date, today)} · {formatKm(run.distanceM)}
        </span>
        <span className={own.resultPace}>{formatPace(paceOf(run))}</span>
        <span className={own.resultMarks}>
          {run.kind !== "training" && <KindBadge kind={run.kind} />}
          {best && <BestBadge />}
          {gap !== null && (
            <span className={own.gap}>{gap <= 0 ? <GoalMet>{paceGapText(gap)}</GoalMet> : paceGapText(gap)}</span>
          )}
        </span>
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
  const [filter, setFilter] = useState<(typeof filters)[number]["id"]>("all");
  const [limit, setLimit] = useState(pageSize);
  const id = useId();
  const races = raceResults(runs);
  if (!races.length) return null;
  const best = bestRuns(runs);
  const shown = races.filter((run) => filter === "all" || run.kind === filter);
  return (
    <section className={styles.section} aria-labelledby={id}>
      <div className={styles.sectionHeader}>
        <h2 id={id}>Race results</h2>
      </div>
      <div className={styles.chips} role="group" aria-label="Show races">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => {
              setFilter(f.id);
              setLimit(pageSize);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      {shown.length ? (
        <div className={own.list}>
          <ul className={styles.rows} aria-label="Race results">
            {shown.slice(0, limit).map((run) => (
              <ResultRow key={run.id} run={run} best={best.has(run.id)} today={today} />
            ))}
          </ul>
        </div>
      ) : (
        <p className={styles.empty}>No {filter} races yet.</p>
      )}
      {shown.length > limit && (
        <Button className={styles.showMore} onClick={() => setLimit((n) => n + pageSize)}>
          Show more races
        </Button>
      )}
    </section>
  );
}

/** A run of the list: its distance first, then its time, its pace, and whether that met its goal. */
function RunRow({ run }: { run: Run }) {
  const { openPanel } = useAppView();
  const gap = paceGap(run);
  const name = run.kind === "training" ? "Run" : run.name || runKindLabels[run.kind];
  return (
    <li>
      <button type="button" className={styles.row} onClick={() => openPanel(`run:${run.id}`)}>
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

function Runs({ runs }: { runs: readonly Run[] }) {
  const [limit, setLimit] = useState(pageSize);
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
    <section className={styles.section} aria-labelledby={id}>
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
              <ul className={styles.rows} aria-label={`Runs in ${month.label}`}>
                {month.runs.map((run) => (
                  <RunRow key={run.id} run={run} />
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
        <Button className={styles.showMore} onClick={() => setLimit((n) => n + pageSize)}>
          Show more runs
        </Button>
      )}
    </section>
  );
}

/**
 * Workouts' Running side: the next race with its countdown, goal and what the
 * user is on form for; the week's distance; the races whose result isn't logged,
 * those to come and the results; then every run, by month.
 */
export function RunningSection() {
  const { data, today, hidden } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  if (!data) return null;
  // What waits for its Undo is gone from here: a race whose result was deleted is open again.
  const runs = data.runs.filter((run) => !hidden.has(run.id));
  const races = data.races.filter((race) => !hidden.has(race.id));
  const { coming, toLog } = plannedRaces({ runs, races }, today);
  const [next, ...later] = coming;
  return (
    <div className={own.running} data-metric="running">
      <div className={own.top}>
        {next ? <NextRace race={next} runs={runs} today={today} /> : <NoRace runs={runs} today={today} />}
        <div className={own.actions}>
          <Button variant="primary" className={own.go} onClick={() => openPanel(`new-run:${today}`)}>
            <ShoeIcon />
            Log a run
          </Button>
          {next && (
            <Button className={own.soft} onClick={() => openPanel("new-race")}>
              <PlusIcon />
              Plan a race
            </Button>
          )}
        </div>
        <Week runs={runs} />
      </div>
      {toLog.length > 0 && (
        <ul className={own.toLog} aria-label="Races to log">
          {toLog.map((race) => (
            <li key={race.id}>
              <div>
                <h3>How did {race.name} go?</h3>
                <p>
                  {shortDate(race.date, today)} · {formatKm(race.distanceM)}
                  {race.goalS !== null && ` · goal ${formatDuration(race.goalS)}`}
                </p>
              </div>
              <div className={own.toLogActions}>
                <Button
                  variant="primary"
                  className={own.go}
                  aria-label={`Log the result of ${race.name}`}
                  onClick={() => openPanel(`new-run:${race.date}:${race.id}`)}
                >
                  Log the result
                </Button>
                <Button
                  className={own.soft}
                  aria-label={`Edit ${race.name}`}
                  onClick={() => openPanel(`race:${race.id}`)}
                >
                  Edit
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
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
                    <span className={own.resultName}>{race.name}</span>
                    <span className={own.resultTime}>{countdown(race.date, today)}</span>
                    <span className={own.resultMeta}>
                      {shortDate(race.date, today)} · {formatKm(race.distanceM)}
                    </span>
                    <span className={own.resultPace}>
                      {race.goalS === null ? "No goal yet" : `Goal ${formatDuration(race.goalS)}`}
                    </span>
                    <span className={own.resultMarks}>
                      <KindBadge kind={race.kind} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      <Results runs={runs} today={today} />
      <Runs runs={runs} />
    </div>
  );
}
