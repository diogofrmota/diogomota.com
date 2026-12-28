"use client";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "@/components/common/icons";
import { reducedMotion } from "@/components/common/motion";
import { SkeletonGrid, useGridColumns } from "@/components/shows/TitleGrid";
import { motion } from "@/lib/motion";
import cardStyles from "./Cards.module.css";
import { progressListClass, ProgressSkeleton } from "./ProgressCard";
import viewStyles from "./View.module.css";

/**
 * How many a section shows until Show all. Posters: whole rows of them, 3 when
 * the grid has 4 columns or fewer (a phone), 2 when it's wider; 12 until it's
 * measured. Wide cards: 5 under each other on a phone, 6 or two rows on a wider
 * screen; and no Show all for just one more.
 */
function collapsedCount(columns: number, wide: boolean, total: number) {
  if (!wide) return !columns ? 12 : columns * (columns <= 4 ? 3 : 2);
  const count = columns === 1 ? 5 : Math.max(6, columns * 2);
  return total === count + 1 ? total : count;
}

/**
 * Cards that change places (one above them went to Completed, or came in) move
 * there rather than jump. Only when their order changed: a list laid out anew
 * (the screen turned) is just there.
 */
function useMoves(list: React.RefObject<HTMLElement | null>, order: string) {
  const last = useRef<{ order: string; places: Map<string, { x: number; y: number }> } | null>(null);
  useLayoutEffect(() => {
    if (!list.current) return;
    const before = last.current;
    const places = new Map<string, { x: number; y: number }>();
    for (const row of list.current.children as HTMLCollectionOf<HTMLElement>) {
      const place = { x: row.offsetLeft, y: row.offsetTop };
      places.set(row.dataset.key!, place);
      const from = before?.places.get(row.dataset.key!);
      if (!from || before?.order === order || (from.x === place.x && from.y === place.y) || reducedMotion()) continue;
      row.animate([{ transform: `translate(${from.x - place.x}px, ${from.y - place.y}px)` }, { transform: "none" }], {
        duration: motion.move,
        easing: motion.easeInOut,
      });
    }
    last.current = { order, places };
  });
}

/**
 * A section of a library (a status, a shelf) with its heading and count: posters
 * in a grid, or a wide card each (`wide`: what is in progress), the first of
 * them until Show all.
 */
export function LibrarySection<Item>({
  heading,
  label,
  items,
  keyOf,
  renderItem,
  empty,
  wide = false,
  count: total = items.length,
  action,
}: {
  heading: string;
  /** Names the list, e.g. "Watching TV shows". */
  label: string;
  items: readonly Item[];
  keyOf: (item: Item) => string;
  renderItem: (item: Item) => React.ReactNode;
  /** What is said with nothing in it (EmptyNote). */
  empty: React.ReactNode;
  wide?: boolean;
  /** How many the heading says, when not all `items` are of it. */
  count?: number;
  /** At the heading's end: Pick for me. */
  action?: { label: string; onClick: () => void };
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const { ref: gridRef, columns } = useGridColumns();
  const list = useRef<HTMLUListElement>(null);
  const listRef = useCallback(
    (element: HTMLUListElement | null) => {
      list.current = element;
      gridRef(element);
    },
    [gridRef],
  );
  const more = useRef<HTMLButtonElement>(null);
  const count = collapsedCount(columns, wide, items.length);
  const shown = expanded ? items : items.slice(0, count);
  useMoves(list, wide ? shown.map(keyOf).join() : "");
  // Show fewer, pressed at the end of a long list: still in view once the list is short.
  const wasExpanded = useRef(false);
  useEffect(() => {
    if (wasExpanded.current && !expanded) more.current?.scrollIntoView({ block: "center" });
    wasExpanded.current = expanded;
  }, [expanded]);
  return (
    <section className={viewStyles.section} aria-labelledby={id}>
      <div className={viewStyles.sectionHeader}>
        <h2 id={id}>{heading}</h2>
        {total > 0 && (
          <span className={viewStyles.count} aria-hidden="true">
            {total}
          </span>
        )}
        {action && (
          <button type="button" className={viewStyles.sectionAction} aria-haspopup="dialog" onClick={action.onClick}>
            {action.label}
          </button>
        )}
      </div>
      {!shown.length ? (
        empty
      ) : (
        <>
          <ul ref={listRef} className={wide ? progressListClass : cardStyles.grid} aria-label={label}>
            {shown.map((item) => (
              <li key={keyOf(item)} data-key={keyOf(item)}>
                {renderItem(item)}
              </li>
            ))}
          </ul>
          {items.length > count && (
            <button
              ref={more}
              type="button"
              className={viewStyles.more}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show fewer" : `Show all ${items.length}`}
              <ChevronDownIcon />
            </button>
          )}
        </>
      )}
    </section>
  );
}

/**
 * A library while it loads, with `label` for screen readers: grey cards to the
 * end of the screen, what is in progress first (`wide`; a movie rarely is).
 * All of it goes at once for the sections: their names and lengths aren't
 * guessed, so nothing there already is pushed down.
 */
export function LibrarySkeleton({ label, wide }: { label: string; wide: boolean }) {
  const heading = <span className={`${viewStyles.skeletonHeading} ${cardStyles.skeleton}`} aria-hidden="true" />;
  return (
    <>
      {wide && (
        <section className={viewStyles.section} aria-busy="true">
          {heading}
          <ProgressSkeleton count={3} />
        </section>
      )}
      <section className={viewStyles.section} aria-busy="true">
        {heading}
        <SkeletonGrid count={wide ? 6 : 12} label={label} />
      </section>
    </>
  );
}
