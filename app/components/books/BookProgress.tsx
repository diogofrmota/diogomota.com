"use client";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/common/ui";
import controlStyles from "@/components/trackers/Controls.module.css";
import { EditRow, FinishDate } from "@/components/trackers/EditRow";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";
import { isByPercent, maxPages, pagesText, progressPercent, shareRead, shelfLabels, type Book } from "@/lib/book-types";
import { movedId, useShelves } from "./books-data";
import styles from "./Books.module.css";

// How far a book is, in its panel and its quick actions; and in its panel what
// can be set right about it: its number of pages and the day it was finished.

/**
 * Pages read, or the percentage (e-books and audiobooks), typed in and saved
 * with Save (or Enter). Saving is what makes it the book's way from then on. The
 * last page or 100% moves the book to Finished (on the server too:
 * lib/book-types.ts, normalizeProgress).
 */
export function ProgressForm({ book }: { book: Book }) {
  // Again from the start once it is saved, or changed elsewhere.
  return <ProgressFields key={`${book.pagesRead}/${book.percentRead}/${book.totalPages}`} book={book} />;
}

function ProgressFields({ book }: { book: Book }) {
  const { change } = useShelves();
  const id = useId();
  const [byPercent, setByPercent] = useState(isByPercent(book));
  const [error, setError] = useState("");
  const max = byPercent ? 100 : (book.totalPages ?? maxPages);
  const now = byPercent ? (progressPercent(book) ?? 0) : book.pagesRead;
  const of = byPercent ? "%" : book.totalPages ? `of ${book.totalPages}` : "";
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("read") ?? "").trim();
    const read = Number(text);
    if (!text || !Number.isInteger(read) || read < 0 || read > max) {
      setError(
        byPercent
          ? "Enter a whole number from 0 to 100."
          : book.totalPages
            ? `Enter a page from 0 to ${book.totalPages}.`
            : "Enter how many pages you’ve read.",
      );
      return;
    }
    setError("");
    if (read === now && byPercent === isByPercent(book)) return;
    change(book, byPercent ? { percentRead: read } : { pagesRead: read, percentRead: null });
  }
  return (
    <form className={styles.pagesForm} onSubmit={save} noValidate>
      <div className={styles.pagesLabel}>
        <label htmlFor={id}>{byPercent ? "Percentage read" : "Pages read"}</label>
        <button
          type="button"
          className={titlePageStyles.textButton}
          onClick={() => {
            setByPercent(!byPercent);
            setError("");
          }}
        >
          {byPercent ? "Use pages" : "Use percentage"}
        </button>
      </div>
      <div className={styles.pagesRow}>
        <input
          // The other way has its own number.
          key={String(byPercent)}
          id={id}
          name="read"
          type="number"
          inputMode="numeric"
          min={0}
          max={max}
          step={1}
          defaultValue={now}
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-error` : of ? `${id}-of` : undefined}
        />
        {of && (
          <span id={`${id}-of`} className={styles.ofPages}>
            {of}
          </span>
        )}
        <Button type="submit">Save</Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={styles.fieldError}>
          {error}
        </p>
      )}
    </form>
  );
}

/** Just moved to another shelf, losing the page it was on: so it says, with the Undo that puts all of it back. */
export function MovedNotice({ book }: { book: Book }) {
  const { undo } = useShelves();
  const moved = undo.pending?.id === movedId(book.id);
  return (
    // Always there, so screen readers say what comes in it.
    <div role="status" className={styles.moved} {...undo.hold}>
      {moved && (
        <p className={controlStyles.removedNotice}>
          Moved to {shelfLabels[book.shelf]}.
          <Button variant="quiet" onClick={undo.undo}>
            Undo
          </Button>
        </p>
      )}
    </div>
  );
}

/** The book's number of pages: Open Library's is only the middle of its editions'. */
function PageCount({ book }: { book: Book }) {
  const { change } = useShelves();
  // Followed by pages, it can't have fewer than were read.
  const least = book.shelf !== "finished" && !isByPercent(book) ? Math.max(1, book.pagesRead) : 1;
  return (
    <EditRow
      label="Number of pages"
      value={book.totalPages === null ? null : String(book.totalPages)}
      hint="In your edition. Leave it empty if you don’t know."
      field={{
        type: "number",
        inputMode: "numeric",
        min: least,
        max: maxPages,
        step: 1,
        defaultValue: book.totalPages ?? "",
      }}
      save={(text) => {
        const pages = text ? Number(text) : null;
        if (pages !== null && (!Number.isInteger(pages) || pages < 1 || pages > maxPages))
          return "Enter a whole number from 1 to 100,000, or leave it empty.";
        if (pages !== null && pages < least) return `You’ve read ${least} pages, so it has at least that many.`;
        if (pages !== book.totalPages) change(book, { totalPages: pages });
      }}
    />
  );
}

/** The day a finished book was finished: saved as it moves to Finished, and not known for those finished before that. */
function FinishedOn({ book }: { book: Book }) {
  const { change } = useShelves();
  return <FinishDate date={book.finishedOn ?? null} onChange={(finishedOn) => change(book, { finishedOn })} />;
}

// Of a book being read or stopped, how far: a bar, and the pages in words.
function Progress({ book }: { book: Book }) {
  const id = useId();
  const percent = progressPercent(book);
  const reading = book.shelf === "currently-reading";
  const byPercent = isByPercent(book);
  const pages = `${book.pagesRead} ${book.pagesRead === 1 ? "page" : "pages"}`;
  return (
    <div className={controlStyles.progress} role="group" aria-labelledby={id}>
      <div className={controlStyles.progressHeader}>
        <span id={id} className={controlStyles.label}>
          {reading ? "Progress" : "Stopped at"}
        </span>
        <span className={controlStyles.progressValue}>{percent !== null ? `${percent}%` : pages}</span>
      </div>
      {percent !== null && (
        <div className={controlStyles.progressTrack} aria-hidden="true">
          <span style={{ "--share": shareRead(book) } as React.CSSProperties} />
        </div>
      )}
      <p className={controlStyles.progressNote}>
        {!reading
          ? `${pagesText(book)}. Move it back to Reading to go on from there.`
          : byPercent
            ? "100% moves it to Finished."
            : book.totalPages !== null
              ? `${book.pagesRead} of ${book.totalPages} pages read. The last page moves it to Finished.`
              : "Its number of pages isn’t known, so only the pages read show."}
      </p>
      {reading && <ProgressForm book={book} />}
    </div>
  );
}

/** In a book's panel, for one on the shelves: how far it is, when it was finished and its number of pages. */
export function YourCopy({ book }: { book: Book }) {
  return (
    <section className={controlStyles.library} aria-label="Your copy">
      {(book.shelf === "currently-reading" || book.shelf === "stopped") && <Progress book={book} />}
      <div className={styles.facts}>
        {book.shelf === "finished" && <FinishedOn book={book} />}
        <PageCount book={book} />
      </div>
    </section>
  );
}
