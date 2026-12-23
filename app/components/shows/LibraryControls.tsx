"use client";
import { useEffect, useId, useRef, useState } from "react";
import { HeartIcon, TrashIcon } from "@/components/common/icons";
import { IconSwap, reducedMotion, SegmentThumb, successPulse } from "@/components/common/motion";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  formatEpisode,
  isLastEpisode,
  libraryStatuses,
  newEpisodes,
  nextEpisode,
  progressOf,
  statusChange,
  statusNames,
  type Episode,
  type LibraryItem,
  type LibraryStatus,
} from "@/lib/show-types";
import { statusIcons } from "./AddToLibrary";
import { EpisodePicker } from "./EpisodePicker";
import { ChangeError, useLibrary } from "./library";
import styles from "./Shows.module.css";

// Each status's own little moment, on its icon, as the title moves to it:
// Planned's bookmark drops in and settles; Watching's play button spins up
// and nudges forward; Completed's tick pops in with a twist.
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
};

/**
 * A title moved to `status`: its button says so, with the status's own move on
 * its icon, a ring in the status's colour (--pulse, Shows.module.css), and,
 * for Completed, a small bounce of the whole button. Nothing with reduced motion.
 */
export function celebrateStatus(button: HTMLElement | null, status: LibraryStatus) {
  if (!button || reducedMotion()) return;
  const { keyframes, duration } = iconMoves[status];
  button.querySelector("svg")?.animate(keyframes, { duration, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  successPulse(button);
  if (status === "completed")
    button.animate([{ scale: "1" }, { scale: "1.06", offset: 0.4 }, { scale: "1" }], { duration: 420 });
}

/**
 * Planned | Watching | Completed, the current one pressed; with each one's icon
 * in the detail panel. Its thumb is one object that slides to the status
 * chosen (a SegmentThumb, its layoutId this picker's own), in that status's
 * colour; the status chosen plays its own move (celebrateStatus), and so does
 * the first one, when the title was just added (`celebrate`).
 */
export function StatusPicker({
  status,
  onChange,
  icons = false,
  celebrate = false,
}: {
  status: LibraryStatus;
  onChange: (status: LibraryStatus) => void;
  icons?: boolean;
  celebrate?: boolean;
}) {
  const layoutId = `status-picker:${useId()}`;
  const group = useRef<HTMLDivElement>(null);
  const celebrateFirst = useRef(celebrate);
  useEffect(() => {
    if (!celebrateFirst.current) return;
    celebrateFirst.current = false;
    celebrateStatus(group.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? null, status);
  }, [status]);
  return (
    <div ref={group} className={styles.statusPicker} role="group" aria-label="Status">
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
            {icons && <Icon />}
            {statusNames[s]}
            {s === status && <SegmentThumb layoutId={layoutId} className={styles.thumb} />}
          </button>
        );
      })}
    </div>
  );
}

const sum = (counts: readonly number[]) => counts.reduce((total, count) => total + count, 0);

// A TV show's progress: the last episode watched, how far through the show
// that is (a bar, and the episodes in words), Next episode (what's done most
// often, so first), and a season and an episode picker to set it to any
// episode. Reaching the last episode offers to mark the show completed.
function Progress({ item, seasons }: { item: LibraryItem; seasons: readonly number[] }) {
  const { change } = useLibrary();
  const id = useId();
  const offerId = useId();
  const [notYet, setNotYet] = useState(false);
  const progress = progressOf(item.library);
  const next = nextEpisode(seasons, progress);
  const set = (episode: Episode | null) => {
    setNotYet(false);
    change(item, { currentSeason: episode?.season ?? null, currentEpisode: episode?.episode ?? null });
  };
  if (!seasons.length) return <p className={ui.muted}>TMDB lists no episodes of this show yet.</p>;

  const total = sum(seasons);
  const watched = progress ? Math.min(total, sum(seasons.slice(0, progress.season - 1)) + progress.episode) : 0;
  return (
    <div className={styles.progress} role="group" aria-labelledby={id}>
      <div className={styles.progressHeader}>
        <span id={id} className={styles.label}>
          Progress
        </span>
        <span className={styles.progressValue}>{progress ? formatEpisode(progress) : "Not started"}</span>
      </div>
      <div className={styles.progressTrack} aria-hidden="true">
        <span style={{ "--share": total ? watched / total : 0 } as React.CSSProperties} />
      </div>
      <p className={styles.progressNote}>
        {watched} of {total} episodes watched
      </p>
      {next && (
        <Button variant="primary" className={styles.nextEpisode} onClick={() => set(next)}>
          Next episode <span>{formatEpisode(next)}</span>
        </Button>
      )}
      <EpisodePicker seasons={seasons} progress={progress} onChange={set} />
      {progress && isLastEpisode(seasons, progress) && !notYet && (
        <div className={styles.offer} role="group" aria-labelledby={offerId}>
          <p id={offerId} role="status">
            That&rsquo;s the last episode. Mark {item.title} as completed?
          </p>
          <div className={styles.offerButtons}>
            <Button variant="primary" onClick={() => change(item, { status: "completed" })}>
              Mark as completed
            </Button>
            <button type="button" onClick={() => setNotYet(true)}>
              Not yet
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The detail panel's controls for a title in the library, under its poster and
 * facts: the status (Planned | Watching | Completed, one over the other beside
 * the overview, in a row on a phone), then Favourite and Remove side by side,
 * half each. Remove takes it out at once: the panel then says so, with Undo,
 * which adds it back as it was (TitleDialog's `onRemoved`). That adding it
 * worked is said to screen readers; on screen, the status shows it, with its
 * move when `celebrate` (just added).
 */
export function StatusControls({
  item,
  onRemoved,
  celebrate = false,
}: {
  item: LibraryItem;
  onRemoved: (entry: LibraryItem["library"]) => void;
  celebrate?: boolean;
}) {
  const { change, remove } = useLibrary();
  const entry = item.library;
  return (
    <section className={styles.libraryStatus} aria-label="Your library">
      <p role="status" className={ui.srOnly}>
        In your library
      </p>
      <ChangeError className={styles.changeError} />
      <StatusPicker
        icons
        celebrate={celebrate}
        status={entry.status}
        onChange={(status) => change(item, statusChange(item, status))}
      />
      <div className={styles.libraryActions}>
        <button
          type="button"
          className={styles.favourite}
          aria-pressed={entry.isFavourite}
          onClick={(event) => {
            // Made one: said with a ring from the button, as the heart fills.
            if (!entry.isFavourite) successPulse(event.currentTarget);
            change(item, { isFavourite: !entry.isFavourite });
          }}
        >
          <IconSwap swapKey={entry.isFavourite ? "full" : "empty"}>
            <HeartIcon filled={entry.isFavourite} />
          </IconSwap>
          Favourite
        </button>
        <button
          type="button"
          className={styles.removeButton}
          onClick={() => {
            remove(item);
            onRemoved(entry);
          }}
        >
          <TrashIcon />
          Remove
          <span className={ui.srOnly}> from library</span>
        </button>
      </div>
    </section>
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
      <div className={styles.offerButtons}>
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

/** A TV show being watched: its progress, in a panel of its own beside the status; one with new episodes: those. */
export function LibraryProgress({ item, seasons }: { item: LibraryItem; seasons: readonly number[] }) {
  if (newEpisodes(item))
    return (
      <div className={styles.library}>
        <NewEpisodesOffer item={item} />
      </div>
    );
  if (item.type !== "tv" || item.library.status !== "watching") return null;
  return (
    <div className={styles.library}>
      <Progress item={item} seasons={seasons} />
    </div>
  );
}
