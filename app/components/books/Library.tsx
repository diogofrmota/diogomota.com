"use client";
import { BookIcon, LibraryIcon, PencilIcon, PlusIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useLongPress } from "@/components/shows/LibraryGrid";
import { useKeptSort, useSteadyOrder } from "@/components/trackers/library-order";
import { EmptyNote, LoadFailed, Welcome } from "@/components/trackers/Empty";
import { LibrarySection, LibrarySkeleton } from "@/components/trackers/LibrarySection";
import { LibraryTools } from "@/components/trackers/LibraryTools";
import { ProgressCard } from "@/components/trackers/ProgressCard";
import viewStyles from "@/components/trackers/View.module.css";
import { useAppView } from "@/hooks/useAppView";
import { isByPercent, pagesText, shareRead, shelfLabels, type Book, type Shelf } from "@/lib/book-types";
import { byText, sortedLibrary } from "@/lib/library-tools";
import { BookCard, useOpenBookActions } from "./BookCards";
import { Cover, shelfIcons } from "./BookParts";
import { ChangeError, useOpenBook, useOpenBookForm, useShelves } from "./books-data";

// The shelves, in this order: what is being read first.
const shelfOrder: readonly Shelf[] = ["currently-reading", "want-to-read", "finished", "stopped"];

function DiscoverLink({ children }: { children: React.ReactNode }) {
  const { setView } = useAppView();
  return (
    <button type="button" className={viewStyles.inlineLink} onClick={() => setView("discover")}>
      {children}
    </button>
  );
}

function Empty({ shelf }: { shelf: Shelf }) {
  const Icon = shelfIcons[shelf];
  return (
    <EmptyNote icon={<Icon />}>
      {shelf === "finished" ? (
        "No finished books yet. Finished one? Move it to Finished from its page."
      ) : (
        <>
          {shelf === "currently-reading" ? <>You&rsquo;re not reading anything yet</> : "Nothing on your list yet"} —{" "}
          <DiscoverLink>explore Discover!</DiscoverLink>
        </>
      )}
    </EmptyNote>
  );
}

/** A book being read: how far, and Update, which opens its quick actions, where its page is typed in. */
function ReadingCard({ book }: { book: Book }) {
  const openBook = useOpenBook();
  const openActions = useOpenBookActions();
  const longPress = useLongPress((x, y) => openActions(book, { left: x, right: x, top: y, bottom: y }));
  const author = book.author || "Unknown author";
  return (
    <ProgressCard
      title={book.title}
      label={[book.title, author, shelfLabels[book.shelf], pagesText(book)].join(", ")}
      poster={<Cover book={book} />}
      facts={[author]}
      // Without its number of pages, how far that is can't be said.
      share={book.totalPages || isByPercent(book) ? shareRead(book) : undefined}
      note={pagesText(book)}
      action={{
        icon: <PencilIcon />,
        caption: "Update",
        label: `Update your place in ${book.title}`,
        onClick: (anchor) => openActions(book, anchor),
        opens: true,
      }}
      onOpen={() => openBook(book)}
      longPress={longPress}
      onActions={(anchor) => openActions(book, anchor)}
    />
  );
}

/** No books yet: where to find some. */
function NoBooks() {
  const { setView } = useAppView();
  const openForm = useOpenBookForm();
  return (
    <Welcome
      icon={<BookIcon />}
      heading="Start by discovering books!"
      actions={
        <>
          <Button variant="primary" onClick={() => setView("discover")}>
            Go to Discover
          </Button>
          <Button onClick={() => openForm()}>Add a book yourself</Button>
        </>
      }
    >
      Add books from Discover or search, then keep track of what you&rsquo;re reading, what&rsquo;s next and what
      you&rsquo;ve finished, page by page.
    </Welcome>
  );
}

const sorts = [
  { id: "changed", label: "Last changed" },
  { id: "title", label: "Title" },
  { id: "author", label: "Author" },
  { id: "added", label: "Date added" },
] as const;
type Sort = (typeof sorts)[number]["id"];

/** A book on its shelf, for its place there (useSteadyOrder). */
const placeOf = (book: Book) => `${book.shelf}/${book.id}`;

/** As sorted, other than last changed first, as they come. One without an author goes after those with one. */
function sortBooks(books: readonly Book[], sort: Exclude<Sort, "changed">): readonly Book[] {
  const byTitle = (a: Book, b: Book) => byText(a.title, b.title);
  return [...books].sort(
    sort === "title"
      ? byTitle
      : sort === "added"
        ? (a, b) => b.createdAt.localeCompare(a.createdAt) || byTitle(a, b)
        : (a, b) => Number(!a.author) - Number(!b.author) || byText(a.author, b.author) || byTitle(a, b),
  );
}

/**
 * Library: how it is sorted and Add a book yourself, then Currently Reading,
 * Want to Read and Finished, and Stopped with a book on it. Currently Reading
 * always has the last one changed first (pages read, or just put there), however
 * the others are sorted. The order stands still while it is being used.
 */
export function Library() {
  const { books, loadError, reload } = useShelves();
  const openForm = useOpenBookForm();
  const [sort, setSort] = useKeptSort<Sort>("books", sorts);
  const { ordered, hold } = useSteadyOrder(books, placeOf, sort);
  const shelved =
    ordered && sort !== "changed"
      ? sortedLibrary(
          ordered,
          (book) => book.shelf === "currently-reading",
          (rest) => sortBooks(rest, sort),
        )
      : ordered;
  return (
    <div className={viewStyles.view} {...hold}>
      {/* The Library tab shows which view this is. */}
      <h1 className={ui.srOnly}>Library</h1>
      <ChangeError className={viewStyles.viewError} />
      {loadError && <LoadFailed icon={<LibraryIcon />} message={loadError} onRetry={reload} />}
      {books?.length === 0 ? (
        <NoBooks />
      ) : (
        (!loadError || books) && (
          <>
            <LibraryTools
              sort={sort}
              sorts={sorts}
              onSort={setSort}
              action={{ label: "Add a book", rest: "yourself", icon: <PlusIcon />, onClick: () => openForm() }}
            />
            {!shelved ? (
              <LibrarySkeleton label="Loading your books…" wide />
            ) : (
              shelfOrder.map((shelf) => {
                const onShelf = shelved.filter((book) => book.shelf === shelf);
                if (!onShelf.length && shelf === "stopped") return null;
                const reading = shelf === "currently-reading";
                return (
                  <LibrarySection
                    key={shelf}
                    heading={shelfLabels[shelf]}
                    label={shelfLabels[shelf]}
                    items={onShelf}
                    keyOf={(book) => book.id}
                    renderItem={(book) => (reading ? <ReadingCard book={book} /> : <BookCard book={book} />)}
                    empty={<Empty shelf={shelf} />}
                    wide={reading}
                  />
                );
              })
            )}
          </>
        )
      )}
    </div>
  );
}
