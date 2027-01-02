"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { CloseIcon } from "@/components/common/icons";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import cardStyles from "@/components/trackers/Cards.module.css";
import controlStyles from "@/components/trackers/Controls.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";
import { FinishedToday, HideRow, Rows } from "@/components/trackers/EditRow";
import {
  ActionSkeleton,
  focusAtTop,
  Offline,
  Overview,
  OverviewSkeleton,
  PanelBar,
  TitleHeading,
} from "@/components/shows/TitleDialog";
import { firstShelves, shelfShortLabels, type Book, type CatalogBook } from "@/lib/book-types";
import { catalogInput, ChangeError, seenCatalogBook, useCatalogBook, useShelves } from "./books-data";
import { FinishedOn, MovedNotice, PageCount, YourCopy } from "./BookProgress";
import { Cover, OpenLibraryAttribution, ShelfPicker, shelfIcons, shelfStatus } from "./BookParts";
import { BookSaid, BookTiles, FriendsWithBook } from "@/components/social/TitleSocial";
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
      <ChangeError className={controlStyles.changeError} />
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
 * cover, and working as it does: the cover, the title, the author and its facts;
 * then what to do with it: Add to your shelves, or, for one on them, its shelf,
 * how far it is (BookProgress.tsx) and the tiles; the description from Open
 * Library; and last what can be set right about it, and hiding it. Removed (the
 * trash at the top), the panel stays, saying so with Undo (as the app's Undo
 * message does once it's closed) over Add to your shelves.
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
  const { byId, byCatalogId, change, setForFriends, remove, undo } = useShelves();
  const [removed, setRemoved] = useState<Book | null>(null);
  // Not there when this opened, or removed since: finished as it was added, its day isn't known.
  const [had] = useState(() => !!(bookId || byCatalogId(catalogId)));
  const undoButton = useRef<HTMLButtonElement>(null);
  const firstAdd = useRef<HTMLButtonElement>(null);
  // Closed with the pointer or focus on the notice, its Undo would wait forever (as in Shows).
  const { resume } = undo;
  useEffect(() => resume, [resume]);
  // The book on the shelves; a catalogue book added again after it was removed here is it too.
  const book = (bookId ? byId(bookId) : undefined) ?? byCatalogId(catalogId ?? removed?.catalogId);
  // Removed here, and not back: still shown, with Undo until its Undo has gone.
  const gone = removed && !book ? removed : null;
  const canUndo = !!gone && undo.pending?.id === gone.id;
  // The focused trash is gone: on to adding it again (as in Shows), or to Undo, at the top.
  useEffect(() => {
    if (removed) focusAtTop(firstAdd.current ?? undoButton.current);
  }, [removed]);
  const workId = (book ?? gone)?.catalogId ?? catalogId ?? null;
  const work = useCatalogBook(workId);
  // Not loaded (offline), the book just removed stands for the catalogue's, to be added back.
  const catalog = work.data ?? (workId ? seenCatalogBook(workId) : undefined) ?? gone ?? undefined;
  const shown = book ?? gone ?? catalog;
  // Nothing of it kept, and it waits for the connection to load.
  const offline = !work.data && work.fetchStatus === "paused";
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
        <PanelBar
          headingId={headingId}
          title={shown?.title}
          onClose={onClose}
          remove={
            book && {
              label: "Remove from shelves",
              run: () => {
                remove(book);
                setRemoved({ ...book });
              },
            }
          }
        />
        <div className={titlePageStyles.titlePage}>
          <div className={titlePageStyles.titlePoster}>
            {shown ? (
              <Cover book={shown} large className={titlePageStyles.detailPoster} />
            ) : (
              // Grey, waiting for it; still, once it isn't coming.
              <span
                aria-busy={!(work.error || offline)}
                className={`${cardStyles.poster} ${work.error || offline ? "" : cardStyles.skeleton} ${titlePageStyles.detailPoster}`}
              />
            )}
          </div>
          <div className={titlePageStyles.titleHead}>
            <TitleHeading id={headingId} title={shown?.title} waiting={!work.error && !offline} />
            {shown && <p className={titlePageStyles.author}>{shown.author || "Unknown author"}</p>}
            {facts && <p className={titlePageStyles.titleFacts}>{facts}</p>}
            {!!work.data?.subjects.length && (
              <p className={titlePageStyles.titleFacts}>{work.data.subjects.join(" · ")}</p>
            )}
          </div>
          <div className={titlePageStyles.action}>
            <BookSaid catalogId={workId} />
            {book ? (
              <>
                <p role="status" className={ui.srOnly}>
                  On your shelves
                </p>
                <ChangeError className={controlStyles.changeError} />
                <ShelfPicker shelf={book.shelf} onChange={(shelf) => change(book, { shelf })} />
                <MovedNotice book={book} />
                <YourCopy book={book} />
                {(!had || removed) && book.shelf === "finished" && (
                  <FinishedToday
                    date={book.finishedOn ?? null}
                    onChange={(finishedOn) => change(book, { finishedOn })}
                  />
                )}
              </>
            ) : !workId ? (
              // A book of one's own (not Open Library's) has no Add to your shelves to say it in.
              removedNotice
            ) : catalog ? (
              <AddToShelves book={catalog} firstRef={firstAdd} removed={removedNotice} />
            ) : (
              !work.error && !offline && <ActionSkeleton />
            )}
            {(book || catalog) && <BookTiles book={book} catalog={catalog} />}
          </div>
          <div className={titlePageStyles.main}>
            {workId &&
              (work.error ? (
                <Alert onRetry={() => void work.refetch()}>{work.error.message}</Alert>
              ) : offline ? (
                <Offline />
              ) : (
                <section className={titlePageStyles.synopsis} aria-labelledby={descriptionId}>
                  <h3 id={descriptionId}>Description</h3>
                  {work.data ? (
                    <Overview
                      key={work.data.description}
                      text={work.data.description || "No description on Open Library yet."}
                    />
                  ) : (
                    <OverviewSkeleton label="Loading the description…" />
                  )}
                </section>
              ))}
          </div>
          <div className={titlePageStyles.side}>
            {workId && <FriendsWithBook catalogId={workId} />}
            {book && (
              <Rows label="Your shelves">
                {book.shelf === "finished" && <FinishedOn book={book} />}
                <PageCount book={book} />
                <HideRow hidden={!!book.hidden} onChange={(hidden) => setForFriends(book, { hidden })} />
              </Rows>
            )}
          </div>
          <div className={titlePageStyles.more}>{workId && <OpenLibraryAttribution catalogId={workId} />}</div>
        </div>
      </div>
    </Dialog>
  );
}
