"use client";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { FlagIcon, FlameIcon, MedalIcon, TargetIcon, TrophyIcon } from "@/components/common/icons";
import { usePresence } from "@/components/common/motion";
import ui from "@/components/common/ui.module.css";
import { exitMs, motion } from "@/lib/motion";
import { milestoneText, type Milestone } from "@/lib/tracker-progress";
import { momentOver, nextMoment, onMoments, type Moment } from "./moments";
import styles from "./Celebrations.module.css";

const icons: Record<Milestone["kind"], () => React.ReactNode> = {
  goal: TargetIcon,
  streak: FlameIcon,
  badge: MedalIcon,
  finished: TrophyIcon,
  season: FlagIcon,
};

/** How long one is there: enough to read it, and a little more for each line under the first. */
const shownMs = ({ milestones }: Moment) => 5000 + 1000 * (milestones.length - 1);
const pieces = 26;

// One place says them, though both of Trackers' apps' panels can be on a page.
let places: readonly string[] = [];
const placed = new Set<() => void>();
const setPlaces = (next: readonly string[]) => {
  places = next;
  for (const listener of placed) listener();
};
function subscribe(listener: () => void) {
  placed.add(listener);
  return () => void placed.delete(listener);
}

/**
 * What was just reached (moments.ts), over everything for a few seconds: a season, a
 * show or a book finished, a goal, a mark of the streak, a badge. Nothing in it to press,
 * and it takes no taps: what is under it can be used all the same.
 */
export function Celebrations() {
  const id = useId();
  useEffect(() => {
    setPlaces([...places, id]);
    return () => setPlaces(places.filter((place) => place !== id));
  }, [id]);
  const here = useSyncExternalStore(
    subscribe,
    () => places[0] === id,
    () => false,
  );
  const moment = useSyncExternalStore(onMoments, nextMoment, () => null);
  const { shown, leaving } = usePresence(here ? moment : null, exitMs(motion.base));
  if (!shown) return null;
  return (
    <>
      <Card key={shown.id} moment={shown} leaving={leaving} />
      <Said key={`said:${shown.id}`} moment={shown} />
    </>
  );
}

/**
 * What the card says, for screen readers: in the dialog that is open when there is one, as
 * what is outside it can't be read. Put there empty first, so what then comes in it is said.
 */
function Said({ moment }: { moment: Moment }) {
  const [place] = useState(() => [...document.querySelectorAll<HTMLElement>("dialog[open]")].at(-1) ?? null);
  const [text, setText] = useState("");
  useEffect(() => {
    const lines = moment.milestones.map(milestoneText).map(({ title, line }) => `${title}: ${line}.`);
    const timer = setTimeout(() => setText(lines.join(" ")), 100);
    return () => clearTimeout(timer);
  }, [moment]);
  const status = (
    <p className={ui.srOnly} role="status">
      {text}
    </p>
  );
  return place ? createPortal(status, place) : status;
}

function Card({ moment, leaving }: { moment: Moment; leaving: boolean }) {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Over an open panel too, where the browser has a top layer to put it in.
    try {
      card.current?.showPopover();
    } catch {}
    const timer = setTimeout(() => momentOver(moment.id), shownMs(moment));
    return () => clearTimeout(timer);
  }, [moment]);
  // Where each piece flies: once, as it comes.
  const [burst] = useState(() =>
    Array.from({ length: pieces }, (_, i) => {
      // The golden angle spreads them evenly without a pattern; thrown up more than down.
      const angle = (i * 137.5 * Math.PI) / 180;
      const far = 4 + Math.random() * 4;
      return {
        "--x": `${(Math.cos(angle) * far * 1.5).toFixed(2)}rem`,
        "--y": `${(Math.sin(angle) * far - 2.5).toFixed(2)}rem`,
        "--turn": `${Math.round((i % 2 ? 1 : -1) * (180 + Math.random() * 360))}deg`,
        "--wait": `${(i % 6) * 18}ms`,
      };
    }),
  );
  return (
    <div
      ref={card}
      popover="manual"
      className={styles.card}
      data-leaving={leaving || undefined}
      data-testid="celebration"
      aria-hidden="true"
    >
      {moment.milestones.map((milestone, i) => {
        const Icon = icons[milestone.kind];
        const { title, line } = milestoneText(milestone);
        return (
          <p key={i} className={styles.line} data-kind={milestone.kind} data-first={!i || undefined}>
            <span className={styles.icon}>
              {!i &&
                burst.map((style, piece) => (
                  <span key={piece} className={styles.piece} style={style as React.CSSProperties} />
                ))}
              <Icon />
            </span>
            <span className={styles.text}>
              <strong>{title}</strong> <span>{line}</span>
            </span>
          </p>
        );
      })}
    </div>
  );
}
