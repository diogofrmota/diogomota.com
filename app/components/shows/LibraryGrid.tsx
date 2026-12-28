"use client";
import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";
import { CheckIcon, ClockIcon, HeartIcon, MoreIcon, PlayIcon } from "@/components/common/icons";
import {
  airsShort,
  airsWhen,
  completedKind,
  formatAbout,
  formatEpisode,
  formatRuntime,
  leftToWatch,
  newEpisodes,
  nextToAir,
  progressOf,
  shareWatched,
  statusChange,
  statusNames,
  today,
  upNext,
  type LibraryItem,
} from "@/lib/show-types";
import { ProgressCard } from "@/components/trackers/ProgressCard";
import { ProgressLine } from "./AddToLibrary";
import { tickOf, useLibrary, type Library } from "./library";
import { useOpenActions } from "./QuickActions";
import { useOpenTitle } from "./shows-data";
import { Poster } from "./TitleGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import styles from "./LibraryGrid.module.css";

const longPressMs = 500;

// Holding a finger (or pen) still on a card for half a second, or a right click,
// calls onLongPress instead of the browser's own menu. Moving the finger (a
// scroll) cancels it. What opens is under the finger, so everything lifting it
// would press, there or on the card, is swallowed (ignoreLift).
/** Swallows the click of the press going on, wherever it lands: until the next press, or just after it ends. */
function ignoreLift() {
  const click = (e: globalThis.MouseEvent) => {
    // The keyboard's and a screen reader's clicks have no press to be the end of.
    if (e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  };
  // The click comes right after the lift; a slow one, well within this.
  const lifted = () => setTimeout(stop, 500);
  const options = { capture: true };
  function stop() {
    window.removeEventListener("click", click, options);
    window.removeEventListener("pointerdown", stop, options);
    window.removeEventListener("pointerup", lifted, options);
    window.removeEventListener("pointercancel", lifted, options);
  }
  window.addEventListener("click", click, options);
  window.addEventListener("pointerdown", stop, options);
  window.addEventListener("pointerup", lifted, options);
  window.addEventListener("pointercancel", lifted, options);
}

export function useLongPress(onLongPress: (x: number, y: number) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  function cancel() {
    clearTimeout(timer.current);
    start.current = null;
  }
  function fire(x: number, y: number) {
    cancel();
    fired.current = true;
    ignoreLift();
    navigator.vibrate?.(10);
    onLongPress(x, y);
  }
  return {
    onPointerDown(e: PointerEvent) {
      fired.current = false;
      if (e.pointerType === "mouse") return;
      const { clientX: x, clientY: y } = e;
      start.current = { x, y };
      timer.current = setTimeout(() => fire(x, y), longPressMs);
    },
    onPointerMove(e: PointerEvent) {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    // A right click, or a long press on Android, which shows a menu of its own.
    onContextMenu(e: MouseEvent) {
      e.preventDefault();
      if (!fired.current) fire(e.clientX, e.clientY);
    },
  };
}

/**
 * "Watching, season 2 episode 5" and "S2 E5" (or "Next: S1 E1", not started) for a TV show being
 * watched, with "next 8 Jan" once all that has aired is; how far one that is stopped got; "Season 3 is
 * out" for a completed one with new episodes, "back 8 Jan" for one whose next season has a date;
 * a movie being watched, how long it is.
 */
function libraryFacts(item: LibraryItem) {
  const { status } = item.library;
  const watching = item.type === "tv" && status === "watching";
  const stoppedAt = item.type === "tv" && status === "stopped" ? progressOf(item.library) : null;
  const progress = watching ? progressOf(item.library) : (stoppedAt ?? undefined);
  const out = newEpisodes(item)?.label;
  const next = watching ? upNext(item, progress ?? null) : null;
  const airs = next && !next.ready ? next.airDate : null;
  const kind = out ? null : completedKind(item);
  const back = kind === "more" ? nextToAir(item)?.airDate : null;
  const length = item.type === "movie" && status === "watching" && item.runtime ? formatRuntime(item.runtime) : null;
  return {
    /** The year, then where the user is in it. */
    facts: [
      item.year && String(item.year),
      progress !== undefined
        ? progress
          ? formatEpisode(progress)
          : next?.ready
            ? `Next: ${formatEpisode(next.episode)}`
            : "Not started"
        : (out ?? length),
      airs && `next ${airsShort(airs)}`,
      back && `back ${airsShort(back)}`,
    ].filter((fact) => !!fact) as string[],
    /** All that has aired is watched: what it waits for. */
    waitsFor: next && !next.ready ? next : null,
    label: [
      item.title,
      item.year,
      statusNames[status],
      out,
      kind && (kind === "ended" ? "ended" : "more to come"),
      progress !== undefined && (progress ? `season ${progress.season} episode ${progress.episode}` : "not started"),
      length,
      airs && `next episode ${airsWhen(airs)}`,
      back && `back ${airsWhen(back)}`,
      item.library.isFavourite && "favourite",
    ]
      .filter(Boolean)
      .join(", "),
  };
}

/** Whether a show being watched waits for an episode to air: nothing to do in it today. */
export const isWaiting = (item: LibraryItem) => {
  const next = item.type === "tv" && item.library.status === "watching" && upNext(item, progressOf(item.library));
  return !!next && !next.ready;
};

/** A title's card opens its panel; a long press, a right click or ⋯ its quick actions. */
function useCard(item: LibraryItem) {
  const openTitle = useOpenTitle();
  const openActions = useOpenActions();
  return {
    open: () => openTitle(item),
    openActions: (anchor: Parameters<typeof openActions>[1]) => openActions(item, anchor),
    longPress: useLongPress((x, y) => openActions(item, { left: x, right: x, top: y, bottom: y })),
  };
}

const cardSizes = "(min-width: 48rem) 160px, 34vw";

/**
 * A title of a grid of the Library: its poster, title and year. Its status is
 * the section's heading, so it isn't on the poster; nor is the line along it
 * once completed (it would be full on every one). As in TitleGrid, the button
 * is the poster and the title, and covers the facts.
 */
export function LibraryCard({ item }: { item: LibraryItem }) {
  const card = useCard(item);
  const { facts, label } = libraryFacts(item);
  return (
    <div className={cardStyles.libraryCard}>
      <button type="button" className={cardStyles.card} aria-label={label} onClick={card.open} {...card.longPress}>
        <span className={cardStyles.posterFrame}>
          <Poster title={item} sizes={cardSizes} />
          {item.library.status === "stopped" && item.type === "tv" && <ProgressLine item={item} />}
          {item.library.isFavourite && (
            <span className={styles.favouriteMark} aria-hidden="true">
              <HeartIcon filled />
            </span>
          )}
        </span>
        <span className={cardStyles.cardTitle}>{item.title}</span>
      </button>
      <span className={cardStyles.cardMeta}>{facts.join(" · ")}</span>
      <button
        type="button"
        className={cardStyles.cardMenu}
        aria-label={`Quick actions for ${item.title}`}
        aria-haspopup="dialog"
        onClick={(e) => card.openActions(e.currentTarget.getBoundingClientRect())}
      >
        <MoreIcon />
      </button>
    </div>
  );
}

/**
 * The next thing to do with a title in progress, in one tap: a show's next
 * episode ticked, with Undo (after the last, the show itself); a completed show
 * with new episodes back to Watching, from the first of them; a movie watched
 * to its end, with Undo. Null while a show waits for an episode.
 */
function nextStep(item: LibraryItem, library: Library) {
  const out = newEpisodes(item);
  if (out) {
    const episode = formatEpisode(out.next);
    return {
      icon: <PlayIcon />,
      caption: episode,
      label: `Watch ${item.title} from ${episode}`,
      onClick: () => library.once(item, () => library.change(item, statusChange(item, "watching"))),
    };
  }
  if (item.type === "movie")
    return {
      icon: <CheckIcon />,
      caption: "Completed",
      label: `Mark ${item.title} as completed`,
      onClick: () =>
        library.once(item, () => {
          library.change(item, { status: "completed" });
          library.undo.schedule({
            label: `Completed “${item.title}”`,
            // Done already, as a tick (library.tsx): nothing is left for when the Undo goes.
            commit: () => {},
            onUndo: () => library.change(item, { status: "watching" }),
          });
        }),
    };
  const tick = tickOf(item);
  return tick && { icon: <CheckIcon />, caption: tick.label, label: tick.button, onClick: () => library.tick(item) };
}

const dayMs = 24 * 60 * 60 * 1000;

/** How long until an episode airs, for under a clock: "Tomorrow", "5 days", or the day itself when it's far. */
function waitText(airDate: string | null) {
  if (!airDate) return "No date";
  const days = Math.round((Date.parse(airDate) - Date.parse(today())) / dayMs);
  return days <= 1 ? "Tomorrow" : days <= 30 ? `${days} days` : airsShort(airDate);
}

/**
 * "2 left in season 2 · about 1h 30m" of those that have aired, so the next finish line is in sight;
 * for a completed show with new ones (its facts say how many), where it was left. Nothing without
 * the show's seasons, or for a movie.
 */
function leftText(item: LibraryItem) {
  const watched = newEpisodes(item)?.watched;
  if (watched) return `Watched up to ${formatEpisode(watched)}`;
  if (item.type !== "tv" || !item.episodesPerSeason?.length) return undefined;
  const left = leftToWatch(item);
  if (!left) return "Up to date";
  const { episodes, season, minutes } = left;
  const what = season ? `${episodes} left in season ${season}` : `${episodes} episode${episodes === 1 ? "" : "s"} left`;
  return minutes ? `${what} · about ${formatAbout(minutes)}` : what;
}

/** A title being watched, or completed with new episodes since: how far, how much is left, and the next step. */
export function WatchingCard({ item }: { item: LibraryItem }) {
  const library = useLibrary();
  const card = useCard(item);
  const { facts, label, waitsFor } = libraryFacts(item);
  const note = leftText(item);
  return (
    <ProgressCard
      title={item.title}
      label={label}
      poster={<Poster title={item} sizes="(min-width: 48rem) 84px, 64px" />}
      isFavourite={item.library.isFavourite}
      facts={facts}
      share={note ? shareWatched(item) : undefined}
      note={note}
      action={(!waitsFor && nextStep(item, library)) || undefined}
      waiting={waitsFor ? { icon: <ClockIcon />, caption: waitText(waitsFor.airDate) } : undefined}
      onOpen={card.open}
      longPress={card.longPress}
      onActions={card.openActions}
    />
  );
}
