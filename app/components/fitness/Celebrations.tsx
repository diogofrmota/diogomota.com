"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { throwConfetti } from "@/components/common/confetti";
import { CheckIcon, DumbbellIcon, FlameIcon, TrophyIcon } from "@/components/common/icons";
import { usePresence } from "@/components/common/motion";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { together, type Moment, type MomentKind } from "@/lib/fitness-moments";
import { isLive, workoutDone, type FitnessData } from "@/lib/fitness-types";
import { exitMs, motion } from "@/lib/motion";
import { useFitness } from "./fitness-data";
import { momentsIn } from "./habits";
import { Ring, type Metric } from "./parts";
import { Medal } from "./ProgressMilestones";
import styles from "./Fitness.module.css";
import own from "./Celebrations.module.css";

// What was just reached is celebrated: a banner over whatever is open, for a few
// seconds, which takes no taps. Only what is logged on this device brings one: not
// what was there when the page loaded, nor what comes from another device; and each
// moment (lib/fitness-moments.ts) only once, however often it is unticked and
// ticked again. While a workout is being done only its records are; the rest it
// brings (the streak, the week's goal) waits until it is finished or closed.

/** Several changes at once (a set ticked, the answer to it) are looked at together, this long after the last. */
const settleMs = 350;
const shownMs = 5000;

/** The workout on screen, still being done; null once it is finished or closed. */
function useWorkoutGoingOn(): string | null {
  const { counted, today } = useFitness();
  const { panels } = useAppView();
  const id = panels.findLast((panel) => panel.startsWith("workout:"))?.slice("workout:".length);
  const workout = counted?.workouts.find((w) => w.id === id);
  return workout && isLive(workout, today) && !workoutDone(workout) ? workout.id : null;
}

/** The moments that are no news: all there are, but what the workout going on brought. Its records were celebrated as they were set. */
function oldMoments(data: FitnessData, today: string, going: string | null): Moment[] {
  if (!going) return momentsIn(data, today);
  const before = { ...data, workouts: data.workouts.filter((workout) => workout.id !== going) };
  return [...momentsIn(before, today), ...momentsIn(data, today).filter(({ kind }) => kind === "record")];
}

/** What was just reached, as one moment, for as long as it is shown. */
function useCelebration(): Moment | null {
  const { counted, today, logged } = useFitness();
  const going = useWorkoutGoingOn();
  const [moment, setMoment] = useState<Moment | null>(null);
  /** The names of those that are no news any more. */
  const known = useRef(new Set<string>());
  /** Takes what the data had before something was logged as no news: only worked out then, as most visits log nothing. */
  const catchUp = useRef(() => {});
  const seen = useRef<FitnessData | null>(null);
  const wasGoing = useRef<string | null>(null);
  const waiting = useRef(false);
  /** How many of what was logged here have been looked at. Counted, not timed: a busy phone may take a while to show one. */
  const looked = useRef(0);

  useEffect(() => {
    if (!counted) return;
    const first = !seen.current;
    const changed = seen.current !== counted;
    const ended = wasGoing.current !== null && !going;
    seen.current = counted;
    if (first) looked.current = logged.current;
    wasGoing.current = going;
    const fromHere = changed && logged.current > looked.current;
    if (first || !(fromHere || ended || waiting.current)) {
      if (!changed) return;
      // Loaded, or changed elsewhere. With a workout going on, what was so before it was opened counts too.
      if (going) catchUp.current();
      catchUp.current = () => {
        for (const { key } of oldMoments(counted, today, going)) known.current.add(key);
      };
      return;
    }
    waiting.current = true;
    const timer = setTimeout(() => {
      waiting.current = false;
      looked.current = logged.current;
      catchUp.current();
      catchUp.current = () => {};
      const news = momentsIn(counted, today).filter(
        ({ key, kind }) => !known.current.has(key) && (!going || kind === "record"),
      );
      for (const { key } of news) known.current.add(key);
      const next = together(news);
      if (next) setMoment(next);
    }, settleMs);
    return () => clearTimeout(timer);
  }, [counted, today, going, logged]);

  useEffect(() => {
    if (!moment) return;
    const timer = setTimeout(() => setMoment(null), shownMs);
    return () => clearTimeout(timer);
  }, [moment]);
  return moment;
}

/** The color of what each is about; the apps' accent for a level. */
const metrics: Partial<Record<MomentKind, Metric>> = { week: "lifting", record: "lifting" };

/** Its picture: the milestone's medal, the level in a full ring, or an icon. */
function Picture({ moment }: { moment: Moment }) {
  if (moment.medal) return <Medal id={moment.medal.id} at={moment.medal.at} />;
  if (moment.level)
    return (
      <Ring share={1} size={64} width={7}>
        <strong className={own.level}>{moment.level}</strong>
      </Ring>
    );
  const icon =
    moment.kind === "week" ? (
      <DumbbellIcon />
    ) : moment.kind === "record" ? (
      <TrophyIcon />
    ) : moment.kind === "day" ? (
      <CheckIcon />
    ) : (
      <FlameIcon />
    );
  return (
    <span className={own.icon} data-done={moment.kind === "day" || undefined}>
      {icon}
    </span>
  );
}

/** What confetti falls all over the screen for: not what comes most days (a record, the day counting). */
const big: readonly MomentKind[] = ["medal", "level", "week", "challenge", "day"];

const colors = ["steps", "water", "weight", "lifting", "running", "supplements"];

/** Confetti: pieces in the colors of what Fitness keeps, thrown from behind the picture. Each has its own way, always the same. */
function Confetti() {
  return (
    <span className={own.confetti}>
      {Array.from({ length: 26 }, (_, i) => {
        // The golden angle spreads them evenly without a pattern; thrown up more than down.
        const angle = (i * 137.5 * Math.PI) / 180;
        const far = 4 + ((i * 7) % 5);
        return (
          <i
            key={i}
            style={
              {
                "--color": `var(--${colors[i % colors.length]}-vivid)`,
                "--x": `${(Math.cos(angle) * far * 1.5).toFixed(2)}rem`,
                "--y": `${(Math.sin(angle) * far - 2.5).toFixed(2)}rem`,
                "--turn": `${(i % 2 ? 1 : -1) * (180 + ((i * 53) % 360))}deg`,
                "--wait": `${(i % 6) * 18}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
}

/**
 * The banner, over everything (the top layer, so over an open dialog too), at the
 * top. What it says is said to screen readers by Said: what is outside an open
 * dialog can't be read.
 */
function Banner({ moment, leaving }: { moment: Moment; leaving: boolean }) {
  const place = useRef<HTMLDivElement>(null);
  const { kind } = moment;
  useEffect(() => {
    // Before the banner, which is then over it: what was reached can be read through it all.
    if (big.includes(kind)) throwConfetti("sparks");
    try {
      place.current?.showPopover();
    } catch {
      // Without the top layer it is at its place on the page.
    }
  }, [kind]);
  // The two that come most days are quieter.
  const quiet = kind === "streak" || kind === "record";
  return (
    <div ref={place} popover="manual" className={`${styles.view} ${own.place}`} aria-hidden="true">
      <div
        className={own.banner}
        data-metric={metrics[moment.kind]}
        data-kind={moment.kind}
        data-leaving={leaving || undefined}
      >
        <span className={own.picture}>
          {!quiet && <Confetti />}
          <Picture moment={moment} />
        </span>
        <span className={own.text}>
          <strong>{moment.title}</strong>
          <span>{moment.text}</span>
        </span>
      </div>
    </div>
  );
}

/** The same for screen readers, in the dialog that is open when there is one: put there empty first, so what then comes in it is said. */
function Said({ moment }: { moment: Moment }) {
  const [place] = useState(() => [...document.querySelectorAll<HTMLElement>("dialog[open]")].at(-1) ?? null);
  const [text, setText] = useState("");
  const words = `${moment.title}. ${moment.text}`;
  useEffect(() => {
    const timer = setTimeout(() => setText(words), 100);
    return () => clearTimeout(timer);
  }, [words]);
  const status = (
    <p className={ui.srOnly} role="status">
      {text}
    </p>
  );
  return place ? createPortal(status, place) : status;
}

export function Celebrations() {
  const moment = useCelebration();
  const { shown, leaving } = usePresence(moment, exitMs(motion.base));
  if (!shown) return null;
  return (
    <>
      <Banner key={shown.key} moment={shown} leaving={leaving} />
      <Said key={`said:${shown.key}`} moment={shown} />
    </>
  );
}
