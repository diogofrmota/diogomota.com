"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { Dialog } from "@/components/common/Dialog";
import { CloseIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import { useAppView } from "@/hooks/useAppView";
import { firstShelves, maxPages, normalizeProgress, type Shelf } from "@/lib/book-types";
import { bookFormTitle, useShelves } from "./books-data";
import { ShelfPicker } from "./BookParts";
import styles from "./Books.module.css";

/**
 * Add a book yourself (panel "new"), for one Open Library doesn't have: its
 * title (the one searched for, opened from a search) and author; the shelf it
 * goes on; and its number of pages (and the pages read, on Reading; its page
 * has the percentage instead), in three groups.
 * Save checks them as the API does (lib/schemas.ts, bookInput).
 */
type Field = "title" | "totalPages" | "pagesRead";

const textIn = (data: FormData, name: string) => String(data.get(name) ?? "").trim();
const numberIn = (data: FormData, name: string) => (textIn(data, name) === "" ? null : Number(textIn(data, name)));
/** The pages, as typed. */
const read = (data: FormData) => ({
  totalPages: numberIn(data, "totalPages"),
  pagesRead: numberIn(data, "pagesRead") ?? 0,
});

export function BookForm() {
  const headingId = useId();
  const { closePanel } = useAppView();
  const { add } = useShelves();
  const [shelf, setShelf] = useState<Shelf>("want-to-read");
  const [error, setError] = useState<{ field: Field; message: string } | null>(null);
  const [title] = useState(bookFormTitle);
  const form = useRef<HTMLFormElement>(null);

  /** The first thing to put right in what is typed, if anything. */
  function problemIn(data: FormData, shelf: Shelf): { field: Field; message: string } | null {
    const { totalPages, pagesRead } = read(data);
    const reading = shelf === "currently-reading";
    if (totalPages !== null && (!Number.isInteger(totalPages) || totalPages < 1 || totalPages > maxPages))
      return { field: "totalPages", message: "Enter the number of pages, from 1 to 100,000, or leave it empty." };
    if (reading && totalPages !== null && pagesRead > totalPages)
      return { field: "pagesRead", message: "Pages read can’t be more than its number of pages." };
    if (!textIn(data, "title")) return { field: "title", message: "Enter a title." };
    if (reading && (!Number.isInteger(pagesRead) || pagesRead < 0 || pagesRead > maxPages))
      return { field: "pagesRead", message: "Enter how many pages you’ve read." };
    return null;
  }

  /** Gone as soon as it is put right, not at the next Save; what is still wrong is only said by Save. */
  function recheck(shelf: Shelf) {
    if (error && problemIn(new FormData(form.current!), shelf)?.field !== error.field) setError(null);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const problem = problemIn(data, shelf);
    if (problem) {
      setError(problem);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    const { totalPages, pagesRead } = read(data);
    const book = normalizeProgress({
      title: textIn(data, "title"),
      author: textIn(data, "author"),
      totalPages,
      pagesRead: shelf === "currently-reading" ? pagesRead : 0,
      percentRead: null,
      shelf,
      finishedOn: null,
      catalogId: null,
      coverId: null,
    });
    add(book);
    closePanel();
  }

  const invalid = (field: Field) => (error?.field === field ? true : undefined);

  return (
    <Dialog
      className={`${dialogStyles.dialog} ${styles.formDialog}`}
      aria-labelledby={headingId}
      onClose={closePanel}
      keepTyped
    >
      <div className={dialogStyles.dialogBody}>
        <div className={dialogStyles.dialogHeader}>
          <h2 id={headingId}>Add a book</h2>
          <button type="button" className={dialogStyles.close} aria-label="Close" onClick={closePanel}>
            <CloseIcon />
          </button>
        </div>
        <form ref={form} className={styles.form} onSubmit={save} onInput={() => recheck(shelf)} noValidate>
          {error && <Alert>{error.message}</Alert>}
          <div className={styles.group}>
            <label>
              Title
              <input
                name="title"
                required
                maxLength={300}
                defaultValue={title}
                autoComplete="off"
                data-autofocus
                aria-invalid={invalid("title")}
              />
            </label>
            <label>
              Author
              <input name="author" maxLength={500} autoComplete="off" />
            </label>
          </div>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>Shelf</span>
            <ShelfPicker
              options={firstShelves}
              shelf={shelf}
              onChange={(to) => {
                setShelf(to);
                recheck(to);
              }}
            />
          </div>
          {/* Side by side while reading: how far, out of how many. */}
          <div className={styles.pagesGroup}>
            <label>
              <span>
                Number of pages <span className={styles.hint}>(optional)</span>
              </span>
              <input
                name="totalPages"
                type="number"
                inputMode="numeric"
                min={1}
                max={100000}
                step={1}
                aria-invalid={invalid("totalPages")}
              />
            </label>
            {shelf === "currently-reading" && (
              <label>
                Pages read
                <input
                  name="pagesRead"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100000}
                  step={1}
                  defaultValue={0}
                  aria-invalid={invalid("pagesRead")}
                />
              </label>
            )}
          </div>
          {/* No Cancel: the × at the top closes it without saving. */}
          <Button variant="primary" type="submit" className={styles.save}>
            Save
          </Button>
        </form>
      </div>
    </Dialog>
  );
}
