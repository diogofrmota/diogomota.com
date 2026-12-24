"use client";
import { useId, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { Spinner } from "@/components/common/Spinner";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { MenuHeader, placement } from "@/components/shows/QuickActions";
import controlStyles from "@/components/trackers/Controls.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import { useAppView } from "@/hooks/useAppView";
import { pagesText } from "@/lib/book-types";
import { actionsAnchor } from "./BookCards";
import { MovedNotice, ProgressForm } from "./BookProgress";
import { ChangeError, useShelves } from "./books-data";
import { Cover, ShelfPicker } from "./BookParts";

/**
 * A book's quick actions (panel "actions:<id>"), from its card's ⋯, a long
 * press or a right click, or a catalogue card's tick: its shelf, and how far
 * one being read is. Beside where it was opened on a wide screen, as
 * Shows' quick actions.
 */
export function BookActions({ id }: { id: string }) {
  const { closePanel } = useAppView();
  const { books, byId, change, loadError, reload } = useShelves();
  const headingId = useId();
  const book = byId(id);
  const [anchor] = useState(() => actionsAnchor(id));
  const [style] = useState(() => placement(anchor));
  return (
    <Dialog
      className={`${dialogStyles.dialog} ${dialogStyles.menuDialog} ${style ? dialogStyles.anchored : ""}`}
      style={style}
      kind="menu"
      origin={
        anchor && {
          left: anchor.left,
          top: anchor.top,
          width: anchor.right - anchor.left,
          height: anchor.bottom - anchor.top,
        }
      }
      aria-labelledby={headingId}
      onClose={closePanel}
    >
      <div className={dialogStyles.dialogBody}>
        <MenuHeader
          id={headingId}
          title={book?.title ?? (books ? "Not on your shelves" : "Quick actions")}
          where={book && (book.shelf === "currently-reading" ? pagesText(book) : book.author || "Unknown author")}
          poster={book && <Cover book={book} className={dialogStyles.thumb} />}
          onClose={closePanel}
        />
        <div className={controlStyles.quick}>
          <ChangeError className={controlStyles.changeError} />
          {book ? (
            <>
              <ShelfPicker shelf={book.shelf} onChange={(shelf) => change(book, { shelf })} />
              <MovedNotice book={book} />
              {book.shelf === "currently-reading" && <ProgressForm book={book} />}
            </>
          ) : books ? (
            <p className={ui.muted}>This book isn&rsquo;t on your shelves anymore.</p>
          ) : loadError ? (
            <Alert onRetry={reload}>{loadError}</Alert>
          ) : (
            <Spinner label="Loading your books…" />
          )}
        </div>
      </div>
    </Dialog>
  );
}
