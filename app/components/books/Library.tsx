"use client";
import { useId, useState } from "react";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { collapsedCount } from "@/components/shows/LibraryGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import { LibraryTools } from "@/components/trackers/LibraryTools";
import viewStyles from "@/components/trackers/View.module.css";
import { SkeletonGrid, useGridColumns } from "@/components/shows/TitleGrid";
import { useAppView } from "@/hooks/useAppView";
import { shelfLabels, titleFromSearch, type Book, type Shelf } from "@/lib/book-types";
import { byText, matchesSearch } from "@/lib/library-tools";
import { BookCard } from "./BookCards";
import { ChangeError, useOpenBookForm, useShelves } from "./books-data";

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
  return shelf === "currently-reading" ? (
    <>
      You&rsquo;re not reading anything yet — <DiscoverLink>explore Discover!</DiscoverLink>
    </>
  ) : shelf === "want-to-read" ? (
    <>
      Nothing on your list yet — <DiscoverLink>explore Discover!</DiscoverLink>
    </>
  ) : (
    "No finished books yet. Finished one? Move it to Finished from its page."
  );
}

/** A shelf: its heading and count, then whole rows of covers until Show all (as Shows' LibrarySection). */
function ShelfSection({ shelf, books }: { shelf: Shelf; books: readonly Book[] | null }) {
  const id = useId();
  const heading = shelfLabels[shelf];
  const [expanded, setExpanded] = useState(false);
  const { ref: gridRef, columns } = useGridColumns();
  const count = collapsedCount(columns);
  return (
    <section className={viewStyles.section} aria-labelledby={id} aria-busy={!books}>
      <div className={viewStyles.sectionHeader}>
        <h2 id={id}>{heading}</h2>
        {!!books?.length && (
          <span className={viewStyles.count} aria-hidden="true">
            {books.length}
          </span>
        )}
      </div>
      {!books ? (
        <SkeletonGrid count={6} label={`Loading your ${heading} books…`} />
      ) : !books.length ? (
        <p className={viewStyles.empty}>
          <Empty shelf={shelf} />
        </p>
      ) : (
        <>
          <ul ref={gridRef} className={cardStyles.grid} aria-label={heading}>
            {(expanded ? books : books.slice(0, count)).map((book) => (
              <li key={book.id}>
                <BookCard book={book} />
              </li>
            ))}
          </ul>
          {books.length > count && (
            <button
              type="button"
              className={viewStyles.more}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show fewer" : `Show all ${books.length}`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** No books yet: where to find some. */
function Welcome() {
  const { setView } = useAppView();
  const openForm = useOpenBookForm();
  return (
    <div className={viewStyles.welcome}>
      <h2>Start by discovering books!</h2>
      <p>
        Add books from Discover or search, then keep track of what you&rsquo;re reading, what&rsquo;s next and what
        you&rsquo;ve finished, page by page.
      </p>
      <div className={viewStyles.offerButtons}>
        <Button variant="primary" onClick={() => setView("discover")}>
          Go to Discover
        </Button>
        <Button onClick={() => openForm()}>Add a book yourself</Button>
      </div>
    </div>
  );
}

const sorts = [
  { id: "changed", label: "Last changed" },
  { id: "title", label: "Title" },
  { id: "author", label: "Author" },
  { id: "added", label: "Date added" },
] as const;
type Sort = (typeof sorts)[number]["id"];

/** As sorted: the books come last changed first. One without an author goes after those with one. */
function sortBooks(books: readonly Book[], sort: Sort): readonly Book[] {
  if (sort === "changed") return books;
  const byTitle = (a: Book, b: Book) => byText(a.title, b.title);
  return [...books].sort(
    sort === "title"
      ? byTitle
      : sort === "added"
        ? (a, b) => b.createdAt.localeCompare(a.createdAt) || byTitle(a, b)
        : (a, b) => Number(!a.author) - Number(!b.author) || byText(a.author, b.author) || byTitle(a, b),
  );
}

/** Nothing on the shelves has what was searched for: on to Add a book yourself, with it as the title. */
function NothingFound({ search }: { search: string }) {
  const openForm = useOpenBookForm();
  return (
    <p className={viewStyles.empty} role="status">
      Nothing on your shelves matches &ldquo;{search}&rdquo;. <DiscoverLink>Look in Discover</DiscoverLink> or{" "}
      <button type="button" className={viewStyles.inlineLink} onClick={() => openForm(titleFromSearch(search))}>
        add it yourself
      </button>
      .
    </p>
  );
}

/**
 * Library: a search in it, how it is sorted and Add a book yourself, then
 * Currently Reading, Want to Read and Finished, and Stopped with a book on it.
 * Searched, only the shelves with a match.
 */
export function Library() {
  const { books, loadError, reload } = useShelves();
  const openForm = useOpenBookForm();
  const [typed, setTyped] = useState("");
  const [sort, setSort] = useState<Sort>("changed");
  const search = typed.trim();
  const found =
    books &&
    sortBooks(
      books.filter((book) => matchesSearch(search, book.title, book.author)),
      sort,
    );
  return (
    <div className={viewStyles.view}>
      {/* The Library tab shows which view this is. */}
      <h1 className={ui.srOnly}>Library</h1>
      <ChangeError className={viewStyles.viewError} />
      {loadError && (
        <Alert className={viewStyles.viewError} onRetry={reload}>
          {loadError}
        </Alert>
      )}
      {books?.length === 0 ? (
        <Welcome />
      ) : (
        (!loadError || books) && (
          <>
            <LibraryTools
              label="Search your books"
              search={typed}
              onSearch={setTyped}
              sort={sort}
              sorts={sorts}
              onSort={setSort}
            >
              <Button onClick={() => openForm()}>Add a book yourself</Button>
            </LibraryTools>
            {search && found?.length === 0 ? (
              <NothingFound search={search} />
            ) : (
              shelfOrder.map((shelf) => {
                const onShelf = found && found.filter((book) => book.shelf === shelf);
                if (!onShelf?.length && (search || shelf === "stopped")) return null;
                return <ShelfSection key={shelf} shelf={shelf} books={onShelf} />;
              })
            )}
          </>
        )
      )}
    </div>
  );
}
