"use client";
import { PickDialog, type PickLimit } from "@/components/trackers/PickDialog";
import type { Book } from "@/lib/book-types";
import { Cover } from "./BookParts";
import { useOpenBook, useShelves } from "./books-data";

const limits: readonly PickLimit[] = [
  { label: "Any length", most: null },
  { label: "Up to 200", most: 200, unit: "pages" },
  { label: "Up to 350", most: 350, unit: "pages" },
];

/** Pick for me, of the books on Want to Read. */
export function PickBook() {
  const { books, change, undo } = useShelves();
  const openBook = useOpenBook();
  if (!books) return null;
  const start = (book: Book) => {
    change(book, { shelf: "currently-reading" });
    undo.schedule({
      label: `Reading “${book.title}”`,
      // Done already: nothing is left for when the Undo goes.
      commit: () => {},
      onUndo: () => change(book, { shelf: "want-to-read" }),
    });
  };
  return (
    <PickDialog
      picks={books
        .filter((book) => book.shelf === "want-to-read")
        .map((book) => ({
          key: book.id,
          title: book.title,
          facts: [book.author || "Unknown author", book.totalPages && `${book.totalPages} pages`]
            .filter(Boolean)
            .join(" · "),
          picture: <Cover book={book} />,
          size: book.totalPages,
          open: () => openBook(book),
          start: () => start(book),
        }))}
      limits={limits}
      limitsLabel="How many pages"
      startLabel="Start reading"
    />
  );
}
