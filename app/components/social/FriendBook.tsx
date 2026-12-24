"use client";
import { useEffect, useId, useRef } from "react";
import { Dialog } from "@/components/common/Dialog";
import { PanelBar } from "@/components/shows/TitleDialog";
import ui from "@/components/common/ui.module.css";
import BooksPanelsHost from "@/components/books/PanelsHost";
import { ChangeError, useShelves } from "@/components/books/books-data";
import { Cover, shelfIcons, shelfStatus } from "@/components/books/BookParts";
import controlStyles from "@/components/trackers/Controls.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";
import { useAppView } from "@/hooks/useAppView";
import { firstShelves, shelfLabels, shelfShortLabels } from "@/lib/book-types";
import type { SharedBook } from "@/lib/social-types";
import type { Theme } from "@/lib/themes";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A book a friend added by hand, which Open Library's catalogue doesn't have:
 * what they wrote of it, and adding it to your own shelves.
 */
function FriendBookDialog({ book, onClose }: { book: SharedBook; onClose: () => void }) {
  const headingId = useId();
  const addId = useId();
  const { books, add } = useShelves();
  const mine = books?.find((other) => same(other.title, book.title) && same(other.author, book.author));
  // Added here, the button pressed is gone: on to where it says so.
  const said = useRef<HTMLParagraphElement>(null);
  const added = useRef(false);
  useEffect(() => {
    if (mine && added.current) said.current?.focus();
  }, [mine]);
  return (
    <Dialog
      className={`${dialogStyles.dialog} ${dialogStyles.titleDialog}`}
      aria-labelledby={headingId}
      onClose={onClose}
    >
      <div className={dialogStyles.dialogBody}>
        <PanelBar headingId={headingId} title={book.title} onClose={onClose} />
        <div className={titlePageStyles.titlePage}>
          <div className={titlePageStyles.titlePoster}>
            <Cover book={book} large className={titlePageStyles.detailPoster} />
          </div>
          <div className={titlePageStyles.titleHead}>
            <h2 id={headingId}>{book.title}</h2>
            <p className={titlePageStyles.author}>{book.author || "Unknown author"}</p>
            {book.totalPages !== null && <p className={titlePageStyles.titleFacts}>{book.totalPages} pages</p>}
          </div>
          <div className={titlePageStyles.action}>
            <ChangeError className={controlStyles.changeError} />
            {mine ? (
              <p ref={said} tabIndex={-1} role="status" className={ui.success}>
                On your shelves: {shelfLabels[mine.shelf]}
              </p>
            ) : (
              <div className={controlStyles.addGroup} role="group" aria-labelledby={addId}>
                <h3 id={addId}>Add to your shelves</h3>
                <div className={controlStyles.addButtons}>
                  {firstShelves.map((shelf) => {
                    const Icon = shelfIcons[shelf];
                    return (
                      <button
                        key={shelf}
                        type="button"
                        className={controlStyles.addOption}
                        data-status={shelfStatus[shelf]}
                        disabled={!books}
                        onClick={() => {
                          added.current = true;
                          add({
                            catalogId: null,
                            title: book.title,
                            author: book.author,
                            coverId: book.coverId,
                            totalPages: book.totalPages,
                            pagesRead: 0,
                            percentRead: null,
                            shelf,
                            finishedOn: null,
                          });
                        }}
                      >
                        <Icon />
                        {shelfShortLabels[shelf]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          <div className={titlePageStyles.main}>
            <p className={ui.muted}>Your friend added this book themselves, so there is no description of it.</p>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function FriendBookPanel({ books }: { books: readonly SharedBook[] }) {
  const { panels, closePanel } = useAppView();
  const top = panels.at(-1);
  const book = top?.startsWith("friend-book:") && books.find(({ id }) => id === top.slice(12));
  return book ? <FriendBookDialog key={top} book={book} onClose={closePanel} /> : null;
}

/** Books' panels on a profile, and that of a friend's own book ("friend-book:<id>"). */
export default function BooksHost({
  friendBooks = [],
  ...props
}: {
  userId: string;
  version: string;
  theme: Theme;
  friendBooks?: readonly SharedBook[];
}) {
  return (
    <BooksPanelsHost {...props}>
      <FriendBookPanel books={friendBooks} />
    </BooksPanelsHost>
  );
}
