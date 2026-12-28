"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/common/ui";
import type { Undoable } from "@/components/common/Undo";
import { UndoProgress } from "@/components/shows/progress";
import controlStyles from "@/components/trackers/Controls.module.css";
import { EditRow, FinishDate } from "@/components/trackers/EditRow";
import { useJournal } from "@/components/trackers/journal";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";
import { isByPercent, maxPages, pagesText, progressPercent, shareRead, shelfLabels, type Book } from "@/lib/book-types";
import { paceLine, readingPace } from "@/lib/tracker-progress";
import { movedId, useShelves } from "./books-data";
import styles from "./BookProgress.module.css";

// How far a book is, in its panel and its quick actions; and what can be set
// right about it at the end of its panel: its number of pages and the day it was finished.

/** Which book each Undo made here is about, so only its panel offers it. */
const aboutBook = new WeakMap<Undoable, string>();

/**
 * Pages read, or the percentage (e-books and audiobooks): a step (+10) moves it
 * at once; or the number, typed in and saved with Save (or Enter). Saving is
 * what makes it the book's way from then on. The last page or 100% moves the
 * book to Finished (on the server too: lib/book-types.ts, normalizeProgress); a
 * step doesn't reach it, so it isn't finished by a tap too many. Each has Undo,
 * here and, once this is closed, in the app's message; but the end, where the
 * shelf is what puts it back, at the page it was on.
 */
export function ProgressForm({ book }: { book: Book }) {
  const { change, undo } = useShelves();
  const steps = useRef<HTMLDivElement>(null);
  const saved = isByPercent(book);
  // The way it is typed; the book's own again once that changes.
  const [way, setWay] = useState({ byPercent: saved, saved });
  if (way.saved !== saved) setWay({ byPercent: saved, saved });
  const { byPercent } = way;
  const max = byPercent ? 100 : (book.totalPages ?? maxPages);
  const now = byPercent ? (progressPercent(book) ?? 0) : book.pagesRead;
  const { pending } = undo;
  const undoable = pending && aboutBook.get(pending) === book.id ? { ...undo, label: pending.label } : null;
  const save = (read: number) => {
    change(book, byPercent ? { percentRead: read } : { pagesRead: read, percentRead: null });
    // The end moves it to Finished, where its shelf is what moves it back.
    if (read === max && (byPercent || book.totalPages !== null)) {
      if (undoable) undo.commit();
      return;
    }
    const { pagesRead, percentRead } = book;
    const done: Undoable = {
      label: `Read ${byPercent ? `${read}%` : `${read} ${read === 1 ? "page" : "pages"}`} of “${book.title}”`,
      // Done already: nothing is left for when the Undo goes.
      commit: () => {},
      onUndo: () => change(book, { pagesRead, percentRead }),
    };
    aboutBook.set(done, book.id);
    undo.schedule(done);
  };
  return (
    <div className={styles.reading}>
      <ProgressFields
        // The other way has its own number.
        key={String(byPercent)}
        book={book}
        byPercent={byPercent}
        now={now}
        max={max}
        save={save}
        onWay={() => setWay({ byPercent: !byPercent, saved })}
        undo={
          <UndoProgress
            undoable={undoable}
            onUndone={() => steps.current?.querySelector<HTMLElement>("button:enabled")?.focus()}
          />
        }
      />
      <div ref={steps} className={styles.steps}>
        {(byPercent ? [-1, 1, 5, 10] : [-1, 1, 10, 25]).map((step) => {
          const sign = step < 0 ? "−" : "+";
          const size = Math.abs(step);
          return (
            <button
              key={step}
              type="button"
              aria-label={`${sign}${size} ${byPercent ? "percent" : size === 1 ? "page" : "pages"}`}
              disabled={now + step >= max || now + step < 0}
              onClick={() => save(now + step)}
            >
              {sign}
              {size}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ProgressFields({
  book,
  byPercent,
  now,
  max,
  save,
  onWay,
  undo,
}: {
  book: Book;
  byPercent: boolean;
  now: number;
  max: number;
  save: (read: number) => void;
  onWay: () => void;
  undo: React.ReactNode;
}) {
  const id = useId();
  const [problem, setProblem] = useState({ text: "", at: "" });
  // The field starts again once its number is saved, or changed elsewhere. It is
  // the same field, so Enter in it (or Save) keeps the focus, to type the next.
  const at = `${book.pagesRead}/${book.percentRead}/${book.totalPages}`;
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = field.current!;
    input.value = String(now);
    if (document.activeElement === input) input.select();
  }, [at, now]);
  const error = problem.at === at ? problem.text : "";
  const setError = (text: string) => setProblem({ text, at });
  const of = byPercent ? "%" : book.totalPages ? `of ${book.totalPages}` : "";
  function submit(event: FormEvent<HTMLFormElement>) {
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
    save(read);
  }
  return (
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.way}>
        <label htmlFor={id}>{byPercent ? "Percentage read" : "Pages read"}</label>
        {undo}
        <button type="button" className={titlePageStyles.textButton} onClick={onWay}>
          {byPercent ? "Use pages" : "Use percentage"}
        </button>
      </div>
      <div className={styles.row}>
        <input
          ref={field}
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
          // The page it was on is typed over, rather than edited.
          onFocus={(event) => event.currentTarget.select()}
        />
        {of && (
          <span id={`${id}-of`} className={styles.of}>
            {of}
          </span>
        )}
        <Button variant="primary" type="submit">
          Save
        </Button>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );
}

/** Just moved to another shelf, losing the page it was on: so it says, with the Undo that puts all of it back. */
export function MovedNotice({ book }: { book: Book }) {
  const { undo } = useShelves();
  // Closed with the pointer or focus on it, its Undo would wait forever.
  const { resume } = undo;
  useEffect(() => resume, [resume]);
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

/** The book's number of pages, to set right: Open Library's is only the middle of its editions'. */
export function PageCount({ book }: { book: Book }) {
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
export function FinishedOn({ book }: { book: Book }) {
  const { change } = useShelves();
  return <FinishDate date={book.finishedOn ?? null} onChange={(finishedOn) => change(book, { finishedOn })} />;
}

/** How fast it goes, and when that finishes it; nothing until there is enough to go by. */
function Pace({ book }: { book: Book }) {
  const { journal, today } = useJournal();
  const pace = journal && readingPace(book, journal.reading[book.id] ?? [], today);
  return pace && <p className={controlStyles.progressNote}>{paceLine(book, pace, today)}</p>;
}

/** In a book's panel, for one being read or stopped: how far it is (a bar, and the pages in words), and setting it. */
export function YourCopy({ book }: { book: Book }) {
  const id = useId();
  const reading = book.shelf === "currently-reading";
  if (!reading && book.shelf !== "stopped") return null;
  const percent = progressPercent(book);
  const byPercent = isByPercent(book);
  const pages = `${book.pagesRead} ${book.pagesRead === 1 ? "page" : "pages"}`;
  const left = !byPercent && book.totalPages !== null ? book.totalPages - book.pagesRead : 0;
  return (
    <section className={controlStyles.library} aria-label="Your copy">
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
        {!reading ? (
          <p className={controlStyles.progressNote}>{pagesText(book)}. Move it back to Reading to go on from there.</p>
        ) : (
          !byPercent && (
            <p className={controlStyles.progressNote}>
              <span>
                {book.totalPages !== null
                  ? `${book.pagesRead} of ${book.totalPages} pages read`
                  : "Its number of pages isn’t known, so only the pages read show."}
              </span>
              {left > 0 && <span>{left} left</span>}
            </p>
          )
        )}
        {reading && <Pace book={book} />}
        {reading && <ProgressForm book={book} />}
      </div>
    </section>
  );
}
