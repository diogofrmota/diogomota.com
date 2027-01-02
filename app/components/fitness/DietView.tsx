"use client";
import type { DayCard, FitnessData } from "@/lib/fitness-types";
import { useDay } from "./day";
import { BodyWeight, Supplements, Water } from "./DayCards";
import { DayHero } from "./DayHero";
import { DayView } from "./DayPicker";
import { useFitness } from "./fitness-data";
import { DayFooter, HealthConsent } from "./HealthConsent";
import { Meals } from "./Meals";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

/** While it loads for the first time: grey shapes where the meals, the water and the goals will be. */
function DietSkeleton() {
  const grey = (shape: string) => <span className={`${styles.skeleton} ${shape}`} />;
  const card = (minHeight: string) => (
    <div className={styles.card} style={{ minHeight }}>
      {grey(look.greyLine)}
      {grey(look.greyButtons)}
    </div>
  );
  return (
    <div className={look.columns} aria-hidden="true">
      <div className={look.column}>
        {card("15rem")}
        {card("11rem")}
      </div>
      <div className={look.column}>
        <div className={`${styles.card} ${look.greyHero}`}>
          {grey(look.greyRing)}
          <span className={look.greyLines}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={`${styles.skeleton} ${look.greyLine}`} />
            ))}
          </span>
        </div>
        {card("8rem")}
      </div>
    </div>
  );
}

/** The day's cards, those the user hid (Choose cards) left out; each starts anew on another day. */
function Cards({ day, today, data }: { day: string; today: string; data: FitnessData }) {
  const shows = (card: DayCard) => !data.settings.hiddenCards.includes(card);
  const health = data.healthConsent;
  return (
    <div className={look.columns}>
      <div className={look.column}>
        <Meals key={`meals:${day}`} day={day} data={data} />
        {shows("water") && <Water key={`water:${day}`} day={day} data={data} />}
      </div>
      <div className={look.column}>
        <DayHero day={day} today={today} data={data} />
        {health && shows("supplements") && <Supplements key={`supplements:${day}`} day={day} data={data} />}
        {health && shows("weight") && <BodyWeight key={`weight:${day}`} day={day} data={data} />}
        {!health && (shows("weight") || shows("supplements")) && <HealthConsent data={data} />}
      </div>
    </div>
  );
}

/**
 * Diet: a day of what was eaten and drunk (today to start with, or one before it, the
 * same as Workout's). The meals and their kcal first, then the water, the day's goals at
 * a glance with the streak and the level, the supplements and the body weight, which are
 * there once the user allowed them to be kept (HealthConsent). A card turns green once it
 * is done for the day, but the meals': their kcal are no goal.
 */
export function DietView() {
  const { counted: data, today, loadError } = useFitness();
  const { day } = useDay();
  return (
    <DayView name="Diet">
      {data ? (
        <div className={look.stack}>
          <Cards day={day} today={today} data={data} />
          <DayFooter health={data.healthConsent} />
        </div>
      ) : (
        !loadError && <DietSkeleton />
      )}
    </DayView>
  );
}
