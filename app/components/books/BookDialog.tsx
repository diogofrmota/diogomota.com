"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { CloseIcon, TrashIcon } from "@/components/common/icons";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import cardStyles from "@/components/trackers/Cards.module.css";
import controlStyles from "@/components/trackers/Controls.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";
import { Overview } from "@/components/shows/TitleDialog";
import { firstShelves, shelfShortLabels, type Book, type CatalogBook } from "@/lib/book-types";
import { catalogInput, ChangeError, seenCatalogBook, useCatalogBook, useShelves } from "./books-data";
import { MovedNotice, YourCopy } from "./BookProgress";
import { Cover, OpenLibraryAttribution, ShelfPicker, shelfIcons, shelfStatus } from "./BookParts";
import { BookSocial } from "@/components/social/TitleSocial";
import styles from "./Books.module.css";

/**
 * Want to Read, Reading and Finished as three tiles, for a catalogue book not on
 * a shelf (as Add to Library in Shows). Just removed, it says so first, with
 * the Undo (`removed`).
 */
function AddToShelves({
  book,
  firstRef,
  removed,
}: {
  book: CatalogBook | undefined;
  firstRef: React.Ref<HTMLButtonElement>;
  removed?: React.ReactNode;
}) {
  const id = useId();
  const { add } = useShelves();
  return (
    <div className={controlStyles.addGroup} role="group" aria-labelledby={id}>
      {removed}
      <h3 id={id}>Add to your shelves</h3>
      <div className={controlStyles.addButtons}>
        {firstShelves.map((shelf, i) => {
          const Icon = shelfIcons[shelf];
          return (
            <button
              key={shelf}
              ref={i === 0 ? firstRef : undefined}
              type="button"
              className={controlStyles.addOption}
              data-status={shelfStatus[shelf]}
              disabled={!book}
              onClick={() => book && add(catalogInput(book, shelf))}
            >
              <Icon />
              {shelfShortLabels[shelf]}
            </button>
          );
        })}
      </div>
      <ChangeError className={styles.addError} />
    </div>
  );
}

/** A book's panel that has nothing to show: still loading, or not on the shelves anymore. */
function NotFound({ onClose }: { onClose: () => void }) {
  const headingId = useId();
  const { books, loadError, reload } = useShelves();
  return (
    <Dialog
      className={`${dialogStyles.dialog} ${dialogStyles.menuDialog}`}
      aria-labelledby={headingId}
      onClose={onClose}
    >
      <div className={dialogStyles.dialogBody}>
        <div className={dialogStyles.dialogHeader}>
          <h2 id={headingId}>{books || loadError ? "Book not found" : "Loading…"}</h2>
          <button type="button" className={dialogStyles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {loadError ? (
          <Alert onRetry={reload}>{loadError}</Alert>
        ) : books ? (
          <p className={ui.muted}>It isn&rsquo;t on your shelves anymore, on this device or another.</p>
        ) : (
          <Spinner label="Loading your books…" />
        )}
      </div>
    </Dialog>
  );
}

/**
 * A book's panel ("book:<id>" for one on the shelves, "work:OL…W" for one from
 * the catalogue), laid out as Shows' title panel over a blurred copy of its
 * cover, and working as it does. On one side the cover, the title, the author
 * and its facts, then, for a book on the shelves, its shelf (Want to Read |
 * Reading | Finished | Stopped) and Remove under it; on the other, how far it
 * is and what can be set right first (BookProgress.tsx), the description from Open Library, then Add to your shelves
 * (not on one yet). Removed, the panel stays, saying so with Undo (as the
 * app's Undo message does once it's closed) over Add to your shelves.
 */
export function BookDialog({
  bookId,
  catalogId,
  onClose,
}: {
  bookId?: string;
  catalogId?: string;
  onClose: () => void;
}) {
  const headingId = useId();
  const descriptionId = useId();
  const { byId, byCatalogId, change, remove, undo } = useShelves();
  const [removed, setRemoved] = useState<Book | null>(null);
  const undoButton = useRef<HTMLButtonElement>(null);
  const firstAdd = useRef<HTMLButtonElement>(null);
  // The book on the shelves; a catalogue book added again after it was removed here is it too.
  const book = (bookId ? byId(bookId) : undefined) ?? byCatalogId(catalogId ?? removed?.catalogId);
  // Removed here, and not back: still shown, with Undo until its Undo has gone.
  const gone = removed && !book ? removed : null;
  const canUndo = !!gone && undo.pending?.id === gone.id;
  // The focused Remove button is gone: on to adding it again (as in Shows), or to Undo.
  useEffect(() => {
    if (removed) (firstAdd.current ?? undoButton.current)?.focus();
  }, [removed]);
  const workId = (book ?? gone)?.catalogId ?? catalogId ?? null;
  const work = useCatalogBook(workId);
  // Not loaded (offline), the book just removed stands for the catalogue's, to be added back.
  const catalog = work.data ?? (workId ? seenCatalogBook(workId) : undefined) ?? gone ?? undefined;
  const shown = book ?? gone ?? catalog;
  if (bookId && !book && !gone) return <NotFound onClose={onClose} />;

  const totalPages = shown?.totalPages ?? null;
  const facts = [work.data?.year, totalPages && `${totalPages} pages`].filter(Boolean).join(" · ");
  const removedNotice = gone && (
    <p role="status" className={controlStyles.removedNotice} {...undo.hold}>
      Removed from your shelves.
      {canUndo && (
        <Button ref={undoButton} variant="quiet" onClick={undo.undo}>
          Undo
        </Button>
      )}
    </p>
  );
  return (
    <Dialog
      className={`${dialogStyles.dialog} ${dialogStyles.titleDialog}`}
      aria-labelledby={headingId}
      onClose={onClose}
    >
      <div className={dialogStyles.dialogBody}>
        {shown?.coverId && (
          <div className={titlePageStyles.titleBackdrop} aria-hidden="true">
            <Cover book={shown} large className={styles.backdropCover} />
          </div>
        )}
        {/* Stays at the top while the panel scrolls; takes no room of its own. */}
        <div className={dialogStyles.closeBar}>
          <button type="button" className={dialogStyles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <div className={titlePageStyles.titlePage}>
          <div className={titlePageStyles.titleAside}>
            <div className={titlePageStyles.titlePoster}>
              {shown ? (
                <Cover book={shown} large className={titlePageStyles.detailPoster} />
              ) : (
                <span className={`${cardStyles.poster} ${cardStyles.skeleton} ${titlePageStyles.detailPoster}`} />
              )}
            </div>
            <div className={titlePageStyles.titleHead}>
              <h2 id={headingId}>{shown?.title ?? "Loading…"}</h2>
              {shown && <p className={styles.author}>{shown.author || "Unknown author"}</p>}
              {facts && <p className={titlePageStyles.titleFacts}>{facts}</p>}
              {!!work.data?.subjects.length && (
                <p className={titlePageStyles.genres}>{work.data.subjects.join(" · ")}</p>
              )}
            </div>
            {book && (
              <section className={controlStyles.libraryStatus} aria-label="Your shelves">
                <p role="status" className={ui.srOnly}>
                  On your shelves
                </p>
                <ChangeError className={controlStyles.changeError} />
                <ShelfPicker icons shelf={book.shelf} onChange={(shelf) => change(book, { shelf })} />
                <MovedNotice book={book} />
                <div className={`${controlStyles.libraryActions} ${styles.shelfActions}`}>
                  <button
                    type="button"
                    className={controlStyles.removeButton}
                    onClick={() => {
                      remove(book);
                      setRemoved({ ...book });
                    }}
                  >
                    <TrashIcon />
                    Remove
                    <span className={ui.srOnly}> from shelves</span>
                  </button>
                </div>
              </section>
            )}
          </div>
          <div className={titlePageStyles.titleMain}>
            {/* A book of one's own (not Open Library's) has no Add to your shelves to say it in. */}
            {!workId && removedNotice}
            {book && <YourCopy book={book} />}
            {workId && (
              <section className={titlePageStyles.synopsis} aria-labelledby={descriptionId}>
                <h3 id={descriptionId}>Description</h3>
                {work.error ? (
                  <Alert onRetry={() => void work.refetch()}>{work.error.message}</Alert>
                ) : !work.data ? (
                  <div className={titlePageStyles.overviewSkeleton} aria-busy="true">
                    <p role="status" className={ui.srOnly}>
                      Loading the description…
                    </p>
                    {[1, 2, 3].map((line) => (
                      <span key={line} className={`${cardStyles.skeletonLine} ${cardStyles.skeleton}`} />
                    ))}
                  </div>
                ) : (
                  <Overview
                    key={work.data.description}
                    text={work.data.description || "No description on Open Library yet."}
                  />
                )}
              </section>
            )}
            {!book && workId && <AddToShelves book={catalog} firstRef={firstAdd} removed={removedNotice} />}
            {(book || catalog) && <BookSocial book={book} catalog={catalog} />}
            {workId && <OpenLibraryAttribution catalogId={workId} />}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
