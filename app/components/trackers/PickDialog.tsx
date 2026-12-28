"use client";
import { useState } from "react";
import { ChevronRightIcon, RepeatIcon } from "@/components/common/icons";
import { Segments } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { Button } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import styles from "./PickDialog.module.css";

/** One of what is planned, as it is offered. `size`: how long it takes (minutes, pages), or null when that isn't known. */
export type Pick = {
  key: string;
  title: string;
  facts: string;
  picture: React.ReactNode;
  size: number | null;
  open: () => void;
  start: () => void;
};

/** Up to this much, or any (null). `unit`: what it is of, said by the first one shown. */
export type PickLimit = { label: string; most: number | null; unit?: string };

function shuffled<T>(items: readonly T[]): T[] {
  const mixed = [...items];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

/**
 * Pick for me (panel pick): one of what is planned, by chance, that fits the time there is.
 * Another goes on to the next, each once before any comes again.
 */
export function PickDialog({
  picks,
  limits,
  limitsLabel,
  startLabel,
}: {
  picks: readonly Pick[];
  limits: readonly PickLimit[];
  limitsLabel: string;
  startLabel: string;
}) {
  const { closePanel } = useAppView();
  const [order] = useState(() => shuffled(picks.map(({ key }) => key)));
  const [limit, setLimit] = useState(limits[0].label);
  const [turn, setTurn] = useState(0);
  // As they are now, in the order drawn: one started or removed since isn't offered.
  const there = order.flatMap((key) => picks.find((pick) => pick.key === key) ?? []);
  const fits = (most: number | null) => there.filter(({ size }) => most === null || (size !== null && size <= most));
  // Only the limits that leave something out, and something in.
  const offered = limits.filter(({ most }) => {
    const { length } = fits(most);
    return most === null || (length > 0 && length < there.length);
  });
  const { most } = offered.find(({ label }) => label === limit) ?? limits[0];
  const chosen = fits(most);
  const pick = chosen[turn % Math.max(1, chosen.length)];
  return (
    <Sheet title="Pick for me" onClose={closePanel} styles={styles}>
      {offered.length > 1 && (
        <Segments
          label={limitsLabel}
          layoutId="pick-limit"
          options={offered.map(({ label, unit }, at) => ({
            id: label,
            label: unit && at === 1 ? `${label} ${unit}` : label,
          }))}
          value={limit}
          onChange={(label) => {
            setLimit(label);
            setTurn(0);
          }}
          small
        />
      )}
      {pick ? (
        <>
          <div role="status">
            <button key={`${pick.key}/${turn}`} type="button" className={styles.pick} onClick={pick.open}>
              <span className={styles.picture}>{pick.picture}</span>
              <strong>{pick.title}</strong>
              <span className={styles.facts}>
                {pick.facts}
                <ChevronRightIcon />
              </span>
            </button>
          </div>
          <div className={styles.actions}>
            <Button
              variant="go"
              onClick={() => {
                pick.start();
                closePanel();
              }}
            >
              {startLabel}
            </Button>
            {chosen.length > 1 && (
              <Button variant="soft" onClick={() => setTurn(turn + 1)}>
                <RepeatIcon />
                Another one
              </Button>
            )}
          </div>
        </>
      ) : (
        <p className={styles.none}>Nothing to pick from: plan something first.</p>
      )}
    </Sheet>
  );
}
