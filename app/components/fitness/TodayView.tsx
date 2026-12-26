"use client";
import { useMemo, useState } from "react";
import ui from "@/components/common/ui.module.css";
import { todayCards, type FitnessData, type TodayCard } from "@/lib/fitness-types";
import { supplementUndoId, useFitness } from "./fitness-data";
import { HealthConsent, TodayFooter } from "./HealthConsent";
import { ChangeError, LoadError } from "./parts";
import { BodyWeight, Steps, Supplements, Water } from "./TodayCards";
import { DayHero, DayPicker } from "./TodayHero";
import { Leads, Training } from "./TodayTraining";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

/** The cards for logging, those the user hid (Choose cards) left out. */
function Habits({ day, data, shows }: { day: string; data: FitnessData; shows: (card: TodayCard) => boolean }) {
  const health = data.healthConsent;
  return (
    <div className={look.columns}>
      {(shows("steps") || (health && shows("weight"))) && (
        <div className={look.column}>
          {shows("steps") && <Steps key={`steps:${day}`} day={day} data={data} />}
          {health && shows("weight") && <BodyWeight key={`weight:${day}`} day={day} data={data} />}
        </div>
      )}
      {(shows("water") || (health && shows("supplements"))) && (
        <div className={look.column}>
          {shows("water") && <Water key={`water:${day}`} day={day} data={data} />}
          {health && shows("supplements") && <Supplements key={`supplements:${day}`} day={day} data={data} />}
        </div>
      )}
    </div>
  );
}

/** While it loads for the first time: grey shapes where the goals and the cards will be. */
function TodaySkeleton() {
  const grey = (shape: string) => <span className={`${styles.skeleton} ${shape}`} />;
  return (
    <div className={look.stack} aria-hidden="true">
      <div className={`${styles.card} ${look.greyHero}`}>
        {grey(look.greyRing)}
        <span className={look.greyLines}>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`${styles.skeleton} ${look.greyLine}`} />
          ))}
        </span>
      </div>
      {["8rem", "13rem", "13rem"].map((minHeight, i) => (
        <div key={i} className={styles.card} style={{ minHeight }}>
          {grey(look.greyLine)}
          {grey(look.greyButtons)}
        </div>
      ))}
    </div>
  );
}

/**
 * Today: a day of the log (today to start with, or one before it). What is going
 * on comes first (Leads: a workout in progress, a race waiting for its result),
 * then the day's goals at a glance (TodayHero), its training, and a card for each
 * habit. A card turns green once it is done for the day; body weight and
 * supplements then fold to a line, and are there once the user allowed them to be
 * kept (HealthConsent).
 */
export function TodayView() {
  const { data: all, today, loadError, hidden } = useFitness();
  const [picked, setPicked] = useState<string | null>(null);
  // Never past today (a page left open overnight moves on with it).
  const day = picked && picked < today ? picked : today;
  // Without what waits for its Undo: it isn't shown, nor counted in the goals.
  const data = useMemo(
    () =>
      all && {
        ...all,
        workouts: all.workouts.filter((workout) => !hidden.has(workout.id)),
        runs: all.runs.filter((run) => !hidden.has(run.id)),
        races: all.races.filter((race) => !hidden.has(race.id)),
        supplements: all.supplements.filter((s) => !hidden.has(supplementUndoId(s.id))),
      },
    [all, hidden],
  );
  const shows = (card: TodayCard) => !data?.settings.hiddenCards.includes(card);
  return (
    <div className={styles.view}>
      {/* The day's name is the title: Today, or the day it is. */}
      <h1 className={ui.srOnly}>Today</h1>
      <ChangeError />
      <LoadError />
      <DayPicker day={day} today={today} data={data} onChange={setPicked} />
      {!data ? (
        !loadError && <TodaySkeleton />
      ) : (
        <div className={look.stack}>
          {day === today && <Leads data={data} />}
          <DayHero day={day} today={today} data={data} />
          {shows("training") && <Training day={day} data={data} />}
          <Habits day={day} data={data} shows={shows} />
          {!data.healthConsent && (shows("weight") || shows("supplements")) && <HealthConsent data={data} />}
          {!todayCards.some(shows) && (
            <p className={styles.empty}>Every card is hidden. Choose cards brings them back.</p>
          )}
          <TodayFooter health={data.healthConsent} />
        </div>
      )}
    </div>
  );
}
