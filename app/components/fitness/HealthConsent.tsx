"use client";
import Link from "next/link";
import { useId } from "react";
import { ScaleIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { hasHealthData, type FitnessData } from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { CardHeader } from "./parts";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

/**
 * In place of Diet's Body weight and Supplements until the user allows them to be
 * kept: they can say something about their health, so nothing is kept before. The kcal
 * calculator asks the same (MaintenanceDialog): it is one answer for all three.
 * Not now hides both cards; Choose cards has them back, and asks again.
 * Someone who logged them before this was asked can delete them instead.
 */
export function HealthConsent({ data }: { data: FitnessData }) {
  const { setHealthConsent, updateSettings, undo } = useFitness();
  const id = useId();
  const logged = hasHealthData(data);
  return (
    <section className={`${styles.card} ${look.card}`} data-metric="weight" aria-labelledby={id}>
      <CardHeader id={id} icon={<ScaleIcon />} title="Body weight and supplements" />
      <p className={styles.cardNote}>
        These say something about your health, as the kcal calculator does, so they are kept only if you allow it. Only
        you see them, and stopping deletes them. <Link href="/privacy">Privacy</Link>
      </p>
      {logged && (
        <p className={styles.cardNote}>You logged some before this was asked. They stay hidden until you choose.</p>
      )}
      <div className={styles.cardActions}>
        <Button className={styles.soft} onClick={() => setHealthConsent(true)}>
          Allow
        </Button>
        {!logged && (
          <Button
            variant="quiet"
            onClick={(event) => {
              const view = event.currentTarget.closest("[data-day-view]");
              updateSettings({
                hiddenCards: [...new Set([...data.settings.hiddenCards, "weight", "supplements"] as const)],
              });
              // The card goes, and the focus with it: to what brings it back.
              requestAnimationFrame(() => view?.querySelector<HTMLElement>("[data-choose-cards]")?.focus());
            }}
          >
            Not now
          </Button>
        )}
        {logged && (
          <Button
            variant="remove"
            onClick={() => {
              undo.commit();
              setHealthConsent(false);
            }}
          >
            Delete what I logged
          </Button>
        )}
      </div>
    </section>
  );
}

/** Under Diet's and Workout's cards: the reminders, which of the cards to show, and, in Diet once health data is allowed, the way to take it back. */
export function DayFooter({ health = false }: { health?: boolean }) {
  const { openPanel } = useAppView();
  return (
    <p className={styles.dayFooter}>
      <Button variant="quiet" onClick={() => openPanel("reminders")}>
        Reminders
      </Button>
      <Button variant="quiet" data-choose-cards onClick={() => openPanel("cards")}>
        Choose cards
      </Button>
      {health && (
        <Button variant="quiet" onClick={() => openPanel("health")}>
          Health data
        </Button>
      )}
    </p>
  );
}

/** Health data (panel health): what was allowed, and stopping, which deletes it. */
export function HealthDataDialog() {
  const { data, setHealthConsent, undo } = useFitness();
  const { closePanel } = useAppView();
  if (!data?.healthConsent) return null;
  return (
    <Sheet title="Health data" onClose={closePanel}>
      <p className={styles.sheetLead}>
        You allowed Fitness to keep your body weight, goal weight, supplements and what you told the kcal calculator.
        Stopping deletes all of it, every weight and supplement you logged too, and can&rsquo;t be undone. Meals,
        workouts, runs, steps and water stay.
      </p>
      <div className={ui.actions}>
        <Button
          variant="danger"
          onClick={() => {
            // What waits for its Undo can't come back after this.
            undo.commit();
            setHealthConsent(false);
            closePanel();
          }}
        >
          Stop and delete them
        </Button>
      </div>
    </Sheet>
  );
}
