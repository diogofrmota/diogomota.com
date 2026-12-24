"use client";
import { useMemo, useState } from "react";
import ui from "@/components/common/ui.module.css";
import { todayCards, type TodayCard } from "@/lib/fitness-types";
import { supplementUndoId, useFitness } from "./fitness-data";
import { HealthConsent, TodayFooter } from "./HealthConsent";
import { ChangeError, LoadError, Skeleton } from "./parts";
import { BodyWeight, Steps, Supplements, Water } from "./TodayCards";
import { DayHero, DayPicker } from "./TodayHero";
import { Training } from "./TodayTraining";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

/**
 * Today: a day of the log (today to start with, or one before it). Its goals at
 * a glance first (TodayHero), then its cards, but those the user hid (Choose
 * cards): the workouts and runs, steps, body weight, water and supplements. Each
 * turns green once it is done for the day; body weight and supplements fold to a
 * line, and are there once the user allowed them to be kept (HealthConsent).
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
  const health = data?.healthConsent;
  return (
    <div className={styles.view}>
      {/* The tab shows which view this is. */}
      <h1 className={ui.srOnly}>Today</h1>
      <ChangeError />
      <LoadError />
      <DayPicker day={day} today={today} data={data} onChange={setPicked} />
      {!data ? (
        !loadError && <Skeleton count={4} />
      ) : (
        <>
          <DayHero day={day} today={today} data={data} />
          <div className={styles.cards}>
            {shows("training") && <Training day={day} data={data} />}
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
            {!health && (shows("weight") || shows("supplements")) && <HealthConsent data={data} />}
          </div>
          {!todayCards.some(shows) && (
            <p className={styles.empty}>Every card is hidden. Choose cards brings them back.</p>
          )}
          <TodayFooter health={data.healthConsent} />
        </>
      )}
    </div>
  );
}
