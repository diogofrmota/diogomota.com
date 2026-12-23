"use client";
import { useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { CheckIcon, HeartIcon, MoreIcon } from "@/components/common/icons";
import {
  airsShort,
  airsWhen,
  formatEpisode,
  newEpisodes,
  progressOf,
  statusNames,
  titleKey,
  upNext,
  type SharedEntry,
  type TitleLengths,
  type TitleSummary,
} from "@/lib/show-types";
import { ProgressLine, StatusBadge } from "./AddToLibrary";
import { tickOf, useLibrary } from "./library";
import { useOpenActions } from "./QuickActions";
import { useOpenTitle } from "./shows-data";
import { Poster, SkeletonGrid, useGridColumns } from "./TitleGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import chooserStyles from "@/components/trackers/Chooser.module.css";
import viewStyles from "@/components/trackers/View.module.css";
import styles from "./LibraryGrid.module.css";

const longPressMs = 500;
// A section shows whole rows of titles until "Show all": 3 rows when the grid
// has 4 columns or fewer (a phone), 2 when it's wider; 12 until it's measured.
export const collapsedCount = (columns: number) => (!columns ? 12 : columns * (columns <= 4 ? 3 : 2));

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

/** A title in the user's library, or in a friend's, with its seasons for the progress line. */
type CardItem = TitleSummary & Pick<TitleLengths, "episodesPerSeason" | "upcoming"> & { library: SharedEntry };

/**
 * "Watching, season 2 episode 5" and "S2 E5" (or "Next: S1 E1", not started) for a TV show being
 * watched, with "next 8 Jan" once all that has aired is; how far one that is stopped got; "Season 3 is
 * out" for the user's own completed one (not a friend's) with new episodes.
 */
function libraryFacts(item: CardItem, own: boolean) {
  const { status } = item.library;
  const watching = item.type === "tv" && status === "watching";
  const stoppedAt = item.type === "tv" && status === "stopped" ? progressOf(item.library) : null;
  const progress = watching ? progressOf(item.library) : (stoppedAt ?? undefined);
  const out = own ? newEpisodes(item)?.label : undefined;
  const next = watching ? upNext(item, progress ?? null) : null;
  const airs = next && !next.ready ? next.airDate : null;
  return {
    meta:
      progress !== undefined
        ? [
            progress ? formatEpisode(progress) : next?.ready ? `Next: ${formatEpisode(next.episode)}` : "Not started",
            airs && `next ${airsShort(airs)}`,
          ]
            .filter(Boolean)
            .join(" · ")
        : (out ?? null),
    label: [
      item.title,
      item.year,
      statusNames[status],
      out,
      progress !== undefined && (progress ? `season ${progress.season} episode ${progress.episode}` : "not started"),
      airs && `next episode ${airsWhen(airs)}`,
      item.library.isFavourite && "favourite",
    ]
      .filter(Boolean)
      .join(", "),
  };
}

/**
 * On the poster of a TV show the user is watching: the next episode, ticked with
 * one tap (and Undo). The one after it takes its place; after the last, it
 * marks the show as completed.
 */
function TickButton({ item }: { item: CardItem }) {
  const library = useLibrary();
  const mine = library.find(item);
  const tick = mine && tickOf(mine);
  if (!tick) return null;
  return (
    <span className={chooserStyles.posterSpot}>
      <button type="button" className={styles.tick} aria-label={tick.button} onClick={() => library.tick(item)}>
        <span className={styles.tickMark}>
          <CheckIcon />
          {tick.label}
        </span>
      </button>
    </span>
  );
}

const cardSizes = "(min-width: 48rem) 160px, 34vw";

// A friend's titles are read-only: a card opens the detail panel, which is
// about the user's own library, and has no quick actions. As in TitleGrid, the
// button is the poster and the title, and covers the status badge and the facts.
// Watching, Completed and Stopped are on the poster where the cards' statuses are
// mixed; Planned only where `plannedBadge` says; none where the section's
// heading says it (`statusBadges` false, Library).
function LibraryCard({
  item,
  readOnly,
  plannedBadge,
  statusBadges,
}: {
  item: CardItem;
  readOnly: boolean;
  plannedBadge: boolean;
  statusBadges: boolean;
}) {
  const openTitle = useOpenTitle();
  const openActions = useOpenActions();
  const longPress = useLongPress((x, y) => openActions(item, { left: x, right: x, top: y, bottom: y }));
  const facts = libraryFacts(item, !readOnly);
  // The tick's place is the heart's: with one, it is at the top.
  const ticks = !readOnly && item.type === "tv" && item.library.status === "watching";
  const { status, isFavourite } = item.library;
  return (
    <div className={cardStyles.libraryCard}>
      <button
        type="button"
        className={cardStyles.card}
        aria-label={facts.label}
        onClick={() => openTitle(item)}
        {...(readOnly ? {} : longPress)}
      >
        <span className={cardStyles.posterFrame}>
          <Poster title={item} sizes={cardSizes} />
          <ProgressLine item={item} />
          {isFavourite && (
            <span className={styles.favouriteMark} data-top={ticks || undefined} aria-hidden="true">
              <HeartIcon filled />
            </span>
          )}
        </span>
        <span className={cardStyles.cardTitle}>{item.title}</span>
      </button>
      {statusBadges && (status !== "planned" || plannedBadge) && <StatusBadge status={status} />}
      <span className={cardStyles.cardMeta}>{[item.year, facts.meta].filter(Boolean).join(" · ")}</span>
      {ticks && <TickButton item={item} />}
      {!readOnly && (
        <button
          type="button"
          className={cardStyles.cardMenu}
          aria-label={`Quick actions for ${item.title}`}
          aria-haspopup="dialog"
          onClick={(e) => openActions(item, e.currentTarget.getBoundingClientRect())}
        >
          <MoreIcon />
        </button>
      )}
    </div>
  );
}

export function LibraryGrid({
  items,
  label,
  readOnly = false,
  plannedBadge = true,
  statusBadges = true,
  gridRef,
}: {
  items: readonly CardItem[];
  label: string;
  readOnly?: boolean;
  plannedBadge?: boolean;
  statusBadges?: boolean;
  gridRef?: (grid: HTMLElement | null) => void;
}) {
  return (
    <ul ref={gridRef} className={cardStyles.grid} aria-label={label}>
      {items.map((item) => (
        <li key={titleKey(item)}>
          <LibraryCard item={item} readOnly={readOnly} plannedBadge={plannedBadge} statusBadges={statusBadges} />
        </li>
      ))}
    </ul>
  );
}

/** A section of library titles with its heading and count: whole rows of them until Show all. */
export function LibrarySection({
  heading,
  label,
  loadingLabel,
  items,
  empty,
  readOnly,
  plannedBadge,
  statusBadges,
}: {
  heading: string;
  /** Names the grid, e.g. "Watching TV shows". */
  label: string;
  loadingLabel: string;
  /** null while loading. */
  items: readonly CardItem[] | null;
  empty: React.ReactNode;
  readOnly?: boolean;
  /** Whether Planned titles have a badge too (Watching and Completed do): false where the heading says it. */
  plannedBadge?: boolean;
  /** Whether the posters have their status at all: false where every title is of the heading's (Library). */
  statusBadges?: boolean;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const grid = useGridColumns();
  const count = collapsedCount(grid.columns);
  return (
    <section className={viewStyles.section} aria-labelledby={id} aria-busy={!items}>
      <div className={viewStyles.sectionHeader}>
        <h2 id={id}>{heading}</h2>
        {!!items?.length && (
          <span className={viewStyles.count} aria-hidden="true">
            {items.length}
          </span>
        )}
      </div>
      {!items ? (
        <SkeletonGrid count={6} label={loadingLabel} />
      ) : !items.length ? (
        <p className={viewStyles.empty}>{empty}</p>
      ) : (
        <>
          <LibraryGrid
            items={expanded ? items : items.slice(0, count)}
            label={label}
            readOnly={readOnly}
            plannedBadge={plannedBadge}
            statusBadges={statusBadges}
            gridRef={grid.ref}
          />
          {items.length > count && (
            <button
              type="button"
              className={viewStyles.more}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show fewer" : `Show all ${items.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
