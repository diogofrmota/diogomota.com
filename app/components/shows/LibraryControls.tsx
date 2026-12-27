"use client";
import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon } from "@/components/common/icons";
import { reducedMotion, SegmentThumb, successPulse } from "@/components/common/motion";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  airedEpisodes,
  airsWhen,
  completedKind,
  episodesWatched,
  formatEpisode,
  isLastEpisode,
  libraryStatuses,
  newEpisodes,
  nextToAir,
  progressOf,
  statusChange,
  statusNames,
  today,
  upNext,
  type LibraryItem,
  type LibraryStatus,
  type UpNext,
} from "@/lib/show-types";
import { statusIcons } from "./AddToLibrary";
import { EpisodePicker } from "./EpisodePicker";
import { ChangeError, useLibrary } from "./library";
import { UndoProgress, useEpisodeProgress } from "./progress";
import controlStyles from "@/components/trackers/Controls.module.css";
import { useRefocus } from "@/components/trackers/refocus";
import styles from "./LibraryControls.module.css";

// Each status's own little moment, on its icon, as the title moves to it:
// Planned's bookmark drops in and settles; Watching's play button spins up
// and nudges forward; Completed's tick pops in with a twist; Stopped's square
// just settles, without a fuss.
const iconMoves: Record<LibraryStatus, { keyframes: Keyframe[]; duration: number }> = {
  planned: {
    keyframes: [
      { transform: "translateY(-0.9em) scale(0.6)", opacity: 0 },
      { transform: "translateY(0.15em) scale(1.1)", opacity: 1, offset: 0.55 },
      { transform: "translateY(-0.05em) scale(0.97)", offset: 0.8 },
      { transform: "none", opacity: 1 },
    ],
    duration: 520,
  },
  watching: {
    keyframes: [
      { transform: "scale(0.3) rotate(-120deg)", opacity: 0 },
      { transform: "scale(1.25) rotate(0deg)", opacity: 1, offset: 0.5 },
      { transform: "translateX(0.2em) scale(1)", offset: 0.75 },
      { transform: "none", opacity: 1 },
    ],
    duration: 560,
  },
  completed: {
    keyframes: [
      { transform: "scale(0) rotate(-45deg)", opacity: 0 },
      { transform: "scale(1.45) rotate(10deg)", opacity: 1, offset: 0.5 },
      { transform: "scale(0.9) rotate(-4deg)", offset: 0.75 },
      { transform: "none", opacity: 1 },
    ],
    duration: 600,
  },
  stopped: {
    keyframes: [
      { transform: "scale(1.2)", opacity: 0 },
      { transform: "none", opacity: 1 },
    ],
    duration: 260,
  },
};

/**
 * A title moved to `status`: its button says so, with the status's own move on
 * its icon, a ring in the status's colour (--pulse, Controls.module.css), and,
 * for Completed, a small bounce of the whole button. Nothing with reduced motion.
 */
function celebrateStatus(button: HTMLElement | null, status: LibraryStatus) {
  if (!button || reducedMotion()) return;
  const { keyframes, duration } = iconMoves[status];
  button.querySelector("svg")?.animate(keyframes, { duration, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  successPulse(button);
  if (status === "completed")
    button.animate([{ scale: "1" }, { scale: "1.06", offset: 0.4 }, { scale: "1" }], { duration: 420 });
}

/**
 * Planned | Watching | Completed | Stopped in one row, each its icon over its
 * name (beside it, where there is room), the current one pressed. Its thumb is
 * one object that slides to the status chosen (a SegmentThumb, its layoutId
 * this picker's own), in that status's colour; the status chosen plays its own
 * move (celebrateStatus), and so does the first one, when the title was just
 * added (`celebrate`).
 */
export function StatusPicker({
  status,
  onChange,
  celebrate = false,
  offer,
}: {
  status: LibraryStatus;
  onChange: (status: LibraryStatus) => void;
  celebrate?: boolean;
  /** The new episodes offered with it: once answered, the focus is on the status. */
  offer?: string;
}) {
  const layoutId = `status-picker:${useId()}`;
  const group = useRef<HTMLDivElement>(null);
  useRefocus(group, status, offer);
  const celebrateFirst = useRef(celebrate);
  useEffect(() => {
    if (!celebrateFirst.current) return;
    celebrateFirst.current = false;
    celebrateStatus(group.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? null, status);
  }, [status]);
  return (
    <div ref={group} className={controlStyles.statusPicker} role="group" aria-label="Status">
      {libraryStatuses.map((s) => {
        const Icon = statusIcons[s];
        return (
          <button
            key={s}
            type="button"
            aria-pressed={s === status}
            data-status={s}
            onClick={(event) => {
              if (s === status) return;
              celebrateStatus(event.currentTarget, s);
              onChange(s);
            }}
          >
            <Icon />
            {statusNames[s]}
            {s === status && <SegmentThumb layoutId={layoutId} className={controlStyles.thumb} />}
          </button>
        );
      })}
    </div>
  );
}

const sum = (counts: readonly number[]) => counts.reduce((total, count) => total + count, 0);

/** An episode that is still to air, and when: "S2 E6 airs on Friday 8 January." */
export function airingText({ episode, airDate }: UpNext): string {
  return airDate
    ? `${formatEpisode(episode)} airs ${airsWhen(airDate)}.`
    : `${formatEpisode(episode)} is still to air. No date yet.`;
}

/**
 * Mark S1 E1 watched, the next episode, the one filled button of a TV show's page and of its quick
 * actions: what's done most often. One still to air says when it does instead;
 * nothing once there is none.
 */
export function NextEpisode({ item, buttonRef }: { item: LibraryItem; buttonRef?: React.Ref<HTMLButtonElement> }) {
  const { set } = useEpisodeProgress(item);
  const next = upNext(item, progressOf(item.library));
  if (!next) return null;
  if (!next.ready) return <p className={styles.airing}>{airingText(next)}</p>;
  return (
    <Button ref={buttonRef} variant="primary" className={styles.nextEpisode} onClick={() => set(next.episode, today())}>
      <CheckIcon />
      <span>
        Mark <span className={styles.episode}>{formatEpisode(next.episode)}</span> watched
      </span>
    </Button>
  );
}

// A TV show's progress: the last episode watched, how far through the show that
// is (a bar, and the episodes in words: watched, and left of those out), then
// Mark watched. The season and the episode can be set by hand too, folded away
// under it (Seasons has every episode to tap). The last episode completes the
// show (progressChange); one back in Watching from there is offered it again.
function Progress({ item, seasons }: { item: LibraryItem; seasons: readonly number[] }) {
  const { change } = useLibrary();
  const { set, undoable } = useEpisodeProgress(item);
  const id = useId();
  const offerId = useId();
  const [notYet, setNotYet] = useState(false);
  const nextButton = useRef<HTMLButtonElement>(null);
  const byHand = useRef<HTMLElement>(null);
  const progress = progressOf(item.library);
  const next = upNext(item, progress);
  // "Not yet" is about being at the end: asked again once back there.
  if (notYet && next) setNotYet(false);
  if (!seasons.length) return <p className={ui.muted}>TMDB lists no episodes of this show yet.</p>;

  const total = sum(seasons);
  const watched = Math.min(total, episodesWatched(item));
  const aired = airedEpisodes(item);
  const left = aired - watched;
  return (
    <div className={controlStyles.progress} role="group" aria-labelledby={id}>
      <div className={controlStyles.progressHeader}>
        <span id={id} className={controlStyles.label}>
          Progress
        </span>
        <span className={controlStyles.progressValue}>{progress ? formatEpisode(progress) : "Not started"}</span>
      </div>
      <div className={controlStyles.progressTrack} aria-hidden="true">
        <span style={{ "--share": total ? watched / total : 0 } as React.CSSProperties} />
      </div>
      <p className={controlStyles.progressNote}>
        <span>
          {watched} of {total} episodes watched
        </span>
        {/* Of those out: "left" would read as wrong when others are still to air. */}
        <span>{left > 0 ? `${left} ${aired < total ? "out now" : "left"}` : next ? "Up to date" : ""}</span>
      </p>
      <NextEpisode item={item} buttonRef={nextButton} />
      {progress && !next && isLastEpisode(seasons, progress) && !notYet && (
        <div className={styles.offer} role="group" aria-labelledby={offerId}>
          <p id={offerId} role="status">
            That&rsquo;s the last episode. Mark {item.title} as completed?
          </p>
          <div className={ui.actions}>
            <Button variant="primary" onClick={() => change(item, { status: "completed" })}>
              Mark as completed
            </Button>
            <button
              type="button"
              onClick={() => {
                setNotYet(true);
                byHand.current?.focus();
              }}
            >
              Not yet
            </button>
          </div>
        </div>
      )}
      <div className={styles.byHand}>
        <details>
          <summary ref={byHand}>Set the episode</summary>
          <EpisodePicker seasons={seasons} progress={progress} onChange={(episode) => set(episode)} />
        </details>
        <UndoProgress undoable={undoable} onUndone={() => (nextButton.current ?? byHand.current)?.focus()} />
      </div>
    </div>
  );
}

/**
 * The detail panel's status, for a title in the library. That adding it worked
 * is said to screen readers; on screen, the status shows it, with its move when
 * `celebrate` (just added).
 */
export function StatusControls({ item, celebrate = false }: { item: LibraryItem; celebrate?: boolean }) {
  const { change } = useLibrary();
  return (
    <>
      <p role="status" className={ui.srOnly}>
        In your library
      </p>
      <ChangeError className={controlStyles.changeError} />
      <StatusPicker
        celebrate={celebrate}
        status={item.library.status}
        offer={newEpisodes(item)?.label}
        onChange={(status) => change(item, statusChange(item, status))}
      />
    </>
  );
}

/**
 * A completed TV show with new episodes since: what came out and how far the
 * user was, then the two answers, back to Watching from there, or seen already.
 */
export function NewEpisodesOffer({ item }: { item: LibraryItem }) {
  const { change } = useLibrary();
  const id = useId();
  const out = newEpisodes(item);
  if (!out) return null;
  return (
    <div className={styles.offer} role="group" aria-labelledby={id}>
      <p id={id}>
        {out.label}
        {out.watched && `. You watched up to ${formatEpisode(out.watched)}`}.
      </p>
      <div className={ui.actions}>
        <Button variant="primary" onClick={() => change(item, statusChange(item, "watching"))}>
          Watch it
        </Button>
        <button type="button" onClick={() => change(item, { status: "completed" })}>
          Seen it
        </button>
      </div>
    </div>
  );
}

/** What a completed TV show has left to give: nothing, it ended; or more seasons, and when the next one starts. */
function completedText(item: LibraryItem): string {
  const kind = completedKind(item);
  if (!kind) return "";
  if (kind === "ended") return "This show has ended: you’ve finished it for good.";
  const next = nextToAir(item);
  if (!next) return "More seasons can still come.";
  return next.episode.episode === 1 && next.airDate
    ? `Season ${next.episode.season} starts ${airsWhen(next.airDate)}.`
    : airingText(next);
}

/**
 * Of a completed TV show, up to date: whether more is to come, with the Undo of
 * the last episode, when that is what has just completed it.
 */
export function CompletedNote({ item }: { item: LibraryItem }) {
  const { undoable } = useEpisodeProgress(item);
  if (item.type !== "tv" || item.library.status !== "completed" || newEpisodes(item)) return null;
  const text = completedText(item);
  if (!text && !undoable) return null;
  return (
    <div className={`${controlStyles.withUndo} ${styles.completed}`}>
      <p>{text || "Completed."}</p>
      <UndoProgress undoable={undoable} />
    </div>
  );
}

/** What comes after the status: a TV show being watched, its progress; one with new episodes since, those. */
export function LibraryProgress({ item, seasons }: { item: LibraryItem; seasons: readonly number[] }) {
  if (newEpisodes(item)) return <NewEpisodesOffer item={item} />;
  if (item.library.status === "completed") return <CompletedNote item={item} />;
  if (item.type !== "tv" || item.library.status !== "watching") return null;
  return (
    <div className={controlStyles.library}>
      <Progress item={item} seasons={seasons} />
    </div>
  );
}
