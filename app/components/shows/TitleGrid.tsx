"use client";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/common/icons";
import { reducedMotion } from "@/components/common/motion";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import Image, { type ImageLoader } from "next/image";
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { statusNames, titleKey, tmdbImageUrl, type TitleSummary } from "@/lib/show-types";
import { ProgressLine, StatusBadge, StatusChooser, useTitleStatus } from "./AddToLibrary";
import { useOpenActions } from "./QuickActions";
import cardStyles from "@/components/trackers/Cards.module.css";
import styles from "@/components/trackers/Discover.module.css";
import { MediaCard, type CardLook } from "@/components/trackers/MediaCard";

// Posters come straight from TMDB's image server, which has them in fixed sizes:
// each width in next/image's srcset gets the closest one.
const tmdbLoader: ImageLoader = ({ src, width }) => tmdbImageUrl(src, width);

// Without a poster, the title in its place. Drawn by CSS (Cards.module.css,
// .noPoster) rather than as text: in a card it would be the button's visible text
// twice over, which its label (the title once, then the facts) doesn't match.
// Not draggable, so dragging a row (TitleRow) scrolls it instead.
export function Poster({ title, sizes, className = "" }: { title: TitleSummary; sizes: string; className?: string }) {
  if (!title.posterPath)
    return (
      <span
        className={`${cardStyles.poster} ${cardStyles.noPoster} ${className}`}
        data-title={title.title}
        aria-hidden="true"
      />
    );
  return (
    <Image
      loader={tmdbLoader}
      src={title.posterPath}
      alt=""
      width={342}
      height={513}
      sizes={sizes}
      draggable={false}
      className={`${cardStyles.poster} ${className}`}
    />
  );
}

/** A space that doesn't break. */
const nbsp = "\u00a0";
const typeName = (title: TitleSummary) => (title.type === "tv" ? "TV show" : "Movie");

/**
 * "2021 · ★ 7.8" (with the type first if `withType`), and the same for screen
 * readers. Short of room it breaks between two facts, never inside one (TV |
 * show, ★ | 7.8): the spaces in a fact, and before a dot, don't break.
 */
export function titleFacts(title: TitleSummary, withType = false) {
  const facts = [withType && typeName(title), title.year].filter(Boolean);
  return {
    text: [...facts, title.rating === null ? "No rating" : `★ ${title.rating.toFixed(1)}`]
      .map((fact) => String(fact).replaceAll(" ", nbsp))
      .join(`${nbsp}· `),
    label: [
      title.title,
      ...facts,
      title.rating === null ? "no rating yet" : `rated ${title.rating.toFixed(1)} out of 10`,
    ].join(", "),
  };
}

/** Card width, for a poster's `sizes`: about a third of a phone screen, 9rem or so on desktop. */
export const cardSizes = "(min-width: 48rem) 160px, 34vw";

// A title to find, in one of the looks (MediaCard.tsx). + adds it: it opens the
// status chooser (Planned, Watching, Completed) over the poster, or over all of
// a wide card. Once the title is in the library it is a tick, which opens its
// quick actions, and a title Watching or Completed says so.
function TitleCard({
  title,
  look = "poster",
  onOpen,
  index,
}: {
  title: TitleSummary;
  look?: CardLook;
  onOpen: (title: TitleSummary) => void;
  index: number;
}) {
  // Movies and TV shows together in the results: each says which it is.
  const facts = titleFacts(title, look === "line");
  const status = useTitleStatus(title);
  const openActions = useOpenActions();
  const [choosing, setChoosing] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const { item, busy } = status;
  const shownStatus = item?.library.status;
  return (
    <MediaCard
      look={look}
      index={index}
      label={shownStatus ? `${facts.label}, ${statusNames[shownStatus]}` : facts.label}
      title={title.title}
      facts={facts.text}
      status={shownStatus && statusNames[shownStatus]}
      note={title.note}
      message={title.message}
      error={status.error}
      picture={<Poster title={title} sizes={look === "line" ? "56px" : look === "lead" ? "160px" : cardSizes} />}
      backdrop={title.posterPath && tmdbImageUrl(title.posterPath, 92)}
      onPoster={
        <>
          {item && <ProgressLine item={item} />}
          {shownStatus && shownStatus !== "planned" && <StatusBadge status={shownStatus} />}
        </>
      }
      add={{
        ref: addButton,
        label: item ? `Quick actions for ${title.title}` : `Add ${title.title} to your library`,
        added: !!item,
        busy,
        onPress: (button) => {
          if (busy) return;
          if (item) openActions(item, button.getBoundingClientRect());
          else setChoosing(true);
        },
      }}
      chooser={
        choosing && (
          <StatusChooser
            title={title}
            status={status}
            onClose={() => setChoosing(false)}
            returnFocus={() => addButton.current}
          />
        )
      }
      onOpen={() => {
        if (choosing) setChoosing(false);
        else onOpen(title);
      }}
    />
  );
}

/** What a search found, a line each (MediaCard's `line`), in as many columns as fit. */
export function TitleLines({
  titles,
  label,
  onOpen,
}: {
  titles: readonly TitleSummary[];
  label: string;
  onOpen: (title: TitleSummary) => void;
}) {
  return (
    <ul className={styles.lines} aria-label={label}>
      {titles.map((title, i) => (
        <TitleCard key={titleKey(title)} title={title} look="line" onOpen={onOpen} index={i} />
      ))}
    </ul>
  );
}

// With a mouse, dragging a row scrolls it, as a swipe does on a touch screen,
// and the click at the end of a drag doesn't open the card it ended on. Touch
// scrolls natively.
export function useDragScroll() {
  const drag = useRef<{ x: number; left: number; pointer: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  function end(list: HTMLElement) {
    const moved = drag.current?.moved;
    drag.current = null;
    if (!moved) return;
    delete list.dataset.dragging;
    swallowClick.current = true;
    setTimeout(() => {
      swallowClick.current = false;
    });
  }
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.pointerType !== "mouse" || e.button !== 0) return;
      drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, pointer: e.pointerId, moved: false };
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const current = drag.current;
      if (!current) return;
      const dx = e.clientX - current.x;
      if (!current.moved) {
        // A click that wobbles a little is still a click.
        if (Math.abs(dx) < 6) return;
        current.moved = true;
        e.currentTarget.setPointerCapture(current.pointer);
        e.currentTarget.dataset.dragging = "true";
      }
      e.currentTarget.scrollLeft = current.left - dx;
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e.currentTarget),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e.currentTarget),
    onClickCapture(e: MouseEvent) {
      if (swallowClick.current) {
        swallowClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}

/**
 * A list in one row that scrolls sideways: a swipe on a touch screen, with the
 * cards snapping into place; with a mouse, a drag, a trackpad's sideways scroll,
 * or the ‹ › buttons at its ends, which show while the pointer is over the row
 * (or the focus in it) and there is more that way. Edges with more to see fade
 * out. The keyboard goes from card to card, scrolling each into view, so ‹ ›
 * are the mouse's alone: no stop for Tab, nothing for screen readers.
 */
export function RowScroller({ label, children }: { label: string; children: React.ReactNode }) {
  const drag = useDragScroll();
  const frame = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const row = list.current!;
    function measure() {
      const left = row.scrollLeft > 4;
      const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 4;
      setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
      // ‹ › at the middle of the posters, not of the posters and their titles.
      const poster = row.querySelector<HTMLElement>("li > button > :first-child");
      if (poster)
        frame.current!.style.setProperty(
          "--row-middle",
          `${poster.getBoundingClientRect().top - frame.current!.getBoundingClientRect().top + poster.offsetHeight / 2}px`,
        );
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    row.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", measure);
    };
  }, [children]);
  const by = (way: 1 | -1) =>
    list.current?.scrollBy({
      left: way * list.current.clientWidth * 0.8,
      behavior: reducedMotion() ? "auto" : "smooth",
    });
  return (
    <div
      ref={frame}
      className={`${cardStyles.row} ${styles.scroller}`}
      data-left={more.left || undefined}
      data-right={more.right || undefined}
    >
      {/* data-scrolls-sideways: on purpose, in a panel too (e2e/checks.ts). */}
      <ul ref={list} className={cardStyles.rowList} aria-label={label} data-scrolls-sideways {...drag}>
        {children}
      </ul>
      {(["left", "right"] as const).map((way) => (
        <button
          key={way}
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className={styles.arrow}
          data-way={way}
          data-more={more[way]}
          onClick={() => by(way === "left" ? -1 : 1)}
        >
          {way === "left" ? <ChevronLeftIcon /> : <ChevronRightIcon />}
        </button>
      ))}
    </div>
  );
}

/** How many of a page's first row lead it, as wide cards. */
export const leadCount = 5;

/**
 * Titles in one row that scrolls sideways (Discover's sections). With `look`,
 * all of them as what friends sent (`message`), or the first few as wide cards
 * (`lead`), for the row that opens the page.
 */
export function TitleRow({
  titles,
  label,
  look = "poster",
  onOpen,
}: {
  titles: readonly TitleSummary[];
  label: string;
  look?: "poster" | "lead" | "message";
  onOpen: (title: TitleSummary) => void;
}) {
  return (
    <RowScroller label={label}>
      {titles.map((title, i) => (
        <TitleCard
          key={titleKey(title)}
          title={title}
          look={look === "lead" && i >= leadCount ? "poster" : look}
          onOpen={onOpen}
          index={i}
        />
      ))}
    </RowScroller>
  );
}

/**
 * How many columns a CSS grid has, following its size (0 until it's measured).
 * Give `ref` to the grid.
 */
export function useGridColumns() {
  const [grid, setGrid] = useState<HTMLElement | null>(null);
  const [columns, setColumns] = useState(0);
  useEffect(() => {
    if (!grid) return;
    const measure = () => setColumns(getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length);
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [grid]);
  return { ref: setGrid, columns };
}

/**
 * Grey cards in place of what is loading, in its shape, with `label` for screen
 * readers: a grid of posters, a `row` of them (`lead`: its first ones wide), or
 * the `lines` of a search.
 */
export function SkeletonGrid({
  count,
  label,
  row = false,
  lead = false,
  lines = false,
}: {
  count: number;
  /** Left out where something else says that it is loading. */
  label?: string;
  row?: boolean;
  lead?: boolean;
  lines?: boolean;
}) {
  const list = lines ? styles.lines : row ? `${cardStyles.rowList} ${styles.rowSkeleton}` : cardStyles.grid;
  return (
    <>
      {label && (
        <p role="status" className={ui.srOnly}>
          {label}
        </p>
      )}
      <ul className={list} aria-hidden="true" data-testid="skeleton" data-scrolls-sideways={row || undefined}>
        {Array.from({ length: count }, (_, i) =>
          lead && i < leadCount ? (
            <li key={i} className={styles.leadSkeleton}>
              <span className={cardStyles.skeleton} />
            </li>
          ) : (
            <li key={i} className={lines ? styles.lineSkeleton : undefined}>
              <span className={`${cardStyles.poster} ${cardStyles.skeleton}`} />
              <span className={`${cardStyles.skeletonLine} ${cardStyles.skeleton}`} />
              <span className={`${cardStyles.skeletonLine} ${cardStyles.skeletonShort} ${cardStyles.skeleton}`} />
            </li>
          ),
        )}
      </ul>
    </>
  );
}

/** A load that failed, with Retry (the apps' Alert). */
export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <Alert onRetry={onRetry}>{message}</Alert>;
}
