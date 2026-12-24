"use client";
import { useId, useRef, useState } from "react";
import { BookIcon, BookmarkIcon, DoneIcon, StoppedIcon } from "@/components/common/icons";
import { SegmentThumb } from "@/components/common/motion";
import attributionStyles from "@/components/trackers/Attribution.module.css";
import cardStyles from "@/components/trackers/Cards.module.css";
import controlStyles from "@/components/trackers/Controls.module.css";
import { useRefocus } from "@/components/trackers/refocus";
import {
  coverUrl,
  shareRead,
  shelfShortLabels,
  shelves,
  type Book,
  type CatalogBook,
  type Shelf,
} from "@/lib/book-types";
import styles from "./Books.module.css";

// Books looks as Shows does (docs/decisions/0020): the same poster grids and
// rows, badges, panels and pickers, from components/trackers. A shelf takes the
// look of the Shows status it is like: Want to Read of Planned, Reading of
// Watching, Finished of Completed, Stopped of Stopped.

/** The Shows status whose look each shelf has (its badge's color, its line on a cover). */
export const shelfStatus: Record<Shelf, "planned" | "watching" | "completed" | "stopped"> = {
  "want-to-read": "planned",
  "currently-reading": "watching",
  finished: "completed",
  stopped: "stopped",
};

/** Each shelf's icon: Want to Read a bookmark, Reading an open book, Finished a tick, Stopped a stop button. */
export const shelfIcons: Record<Shelf, () => React.ReactNode> = {
  "want-to-read": BookmarkIcon,
  "currently-reading": BookIcon,
  finished: DoneIcon,
  stopped: StoppedIcon,
};

/**
 * A book's cover from Open Library, 2:3 like a poster (M, or L on a sharper
 * screen; L for a panel). Without one, or when it fails to load, the title on
 * a tinted card in its place, drawn by CSS (as Shows' Poster does). Decorative:
 * the card's label says the title.
 */
export function Cover({
  book,
  large = false,
  className = "",
}: {
  book: Pick<CatalogBook, "coverId" | "title">;
  large?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState<number | null>(null);
  if (!book.coverId || failed === book.coverId)
    return (
      <span
        className={`${cardStyles.poster} ${cardStyles.noPoster} ${styles.blankCover} ${className}`}
        data-title={book.title}
        aria-hidden="true"
      />
    );
  const { coverId } = book;
  return (
    // Open Library's covers come straight from it, in its fixed sizes: no image proxy.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={coverUrl(coverId, large ? "L" : "M")}
      srcSet={large ? undefined : `${coverUrl(coverId, "M")} 1x, ${coverUrl(coverId, "L")} 2x`}
      alt=""
      loading="lazy"
      draggable={false}
      className={`${cardStyles.poster} ${className}`}
      onError={() => setFailed(coverId)}
    />
  );
}

/** Reading, Finished or Stopped, at the top left of a catalogue book's cover once it's on a shelf. Decorative. */
export function ShelfBadge({ shelf }: { shelf: Shelf }) {
  return (
    <span className={`${cardStyles.badge} ${cardStyles[shelfStatus[shelf]]}`} aria-hidden="true">
      {shelfShortLabels[shelf]}
    </span>
  );
}

/**
 * Along the bottom of a cover: as far as the book has been read (in Reading's
 * blue), all the way once finished (in green), as far as it got once stopped (in grey). Put it in the cover's frame. Decorative.
 */
export function ReadLine({ book }: { book: Pick<Book, "shelf" | "totalPages" | "pagesRead" | "percentRead"> }) {
  if (book.shelf === "want-to-read") return null;
  return (
    <span className={cardStyles.posterProgress} aria-hidden="true">
      <span
        className={`${cardStyles.posterProgressLine} ${cardStyles[shelfStatus[book.shelf]]}`}
        data-testid="progress-line"
        style={{ "--share": shareRead(book) } as React.CSSProperties}
      />
    </span>
  );
}

/**
 * Want to Read | Reading | Finished | Stopped (or only `options`), each with its
 * icon, the current one pressed: its thumb slides to the one chosen, as Shows'
 * status picker's.
 */
export function ShelfPicker({
  shelf,
  onChange,
  options = shelves,
}: {
  shelf: Shelf;
  options?: readonly Shelf[];
  onChange: (shelf: Shelf) => void;
}) {
  const layoutId = `shelf-picker:${useId()}`;
  const group = useRef<HTMLDivElement>(null);
  useRefocus(group, shelf);
  return (
    <div
      ref={group}
      className={`${controlStyles.statusPicker} ${controlStyles.shelfPicker}`}
      role="group"
      aria-label="Shelf"
    >
      {options.map((option) => {
        const Icon = shelfIcons[option];
        return (
          <button
            key={option}
            type="button"
            aria-pressed={option === shelf}
            data-status={shelfStatus[option]}
            onClick={() => {
              if (option !== shelf) onChange(option);
            }}
          >
            <Icon />
            {shelfShortLabels[option]}
            {option === shelf && <SegmentThumb layoutId={layoutId} className={controlStyles.thumb} />}
          </button>
        );
      })}
    </div>
  );
}

/** Where the books come from, at the bottom of Discover and of a book's panel. */
export function OpenLibraryAttribution({ catalogId }: { catalogId?: string | null }) {
  return (
    <footer className={attributionStyles.attribution}>
      <p>
        Book details and covers from{" "}
        <a
          href={catalogId ? `https://openlibrary.org/works/${catalogId}` : "https://openlibrary.org"}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open Library
        </a>
        .
      </p>
    </footer>
  );
}
