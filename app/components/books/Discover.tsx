"use client";
import { useId, useState } from "react";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { SearchField, useNearScreen } from "@/components/shows/Discover";
import shows from "@/components/shows/Shows.module.css";
import { SkeletonGrid } from "@/components/shows/TitleGrid";
import { titleFromSearch } from "@/lib/book-types";
import { bookListDetails, bookLists, type BookList } from "@/lib/book-discovery";
import { useDebounced } from "@/hooks/useDebounced";
import { CatalogGrid, CatalogRow } from "./BookCards";
import { useBookList, useBookSearch, useOpenBookForm } from "./books-data";
import { OpenLibraryAttribution } from "./BookParts";
import styles from "./Books.module.css";

// Searching starts once typing pauses for this long.
const debounceMs = 400;

// Books on Open Library by title, author or ISBN, as cards with + to put one
// on a shelf; and, for one it doesn't have, Add a book yourself.
function SearchResults({ text, debounced }: { text: string; debounced: string }) {
  const openForm = useOpenBookForm();
  const search = useBookSearch(debounced);
  const searched = debounced.length >= 2;
  // Typed, but not searched yet: the skeleton meanwhile.
  const waiting = text !== debounced || (searched && search.isPending);
  return (
    <section className={shows.results} aria-label="Search results" aria-busy={waiting}>
      {text.length < 2 ? (
        <p className={shows.hint}>Keep typing: at least 2 characters.</p>
      ) : waiting ? (
        <SkeletonGrid count={8} label="Searching…" />
      ) : search.error ? (
        <Alert onRetry={() => void search.refetch()}>{search.error.message}</Alert>
      ) : (
        search.data && (
          <>
            <p role="status" className={search.data.length ? ui.srOnly : shows.empty}>
              {search.data.length
                ? `${search.data.length} result${search.data.length === 1 ? "" : "s"} for “${debounced}”`
                : `No books found for “${debounced}”.`}
            </p>
            {search.data.length > 0 && <CatalogGrid books={search.data} label="Search results" />}
          </>
        )
      )}
      <p className={styles.addYourself}>
        Can&rsquo;t find it?{" "}
        <button type="button" className={shows.inlineLink} onClick={() => openForm(titleFromSearch(text))}>
          Add a book yourself
        </button>
      </p>
    </section>
  );
}

// A list: its heading and what it is, then a row of up to 12 books that
// scrolls sideways. It loads once it comes near the screen, as Shows' do.
function ListSection({ list }: { list: BookList }) {
  const id = useId();
  const noteId = useId();
  const [ref, near] = useNearScreen<HTMLElement>();
  const { data, error, isPending, refetch } = useBookList(list, near);
  const { title, description } = bookListDetails[list];
  const loading = !near || isPending;
  return (
    <section ref={ref} className={shows.section} aria-labelledby={id} aria-describedby={noteId} aria-busy={loading}>
      <h2 id={id}>{title}</h2>
      <p id={noteId} className={shows.sectionNote}>
        {description}
      </p>
      {error ? (
        <Alert onRetry={() => void refetch()}>{error.message}</Alert>
      ) : loading ? (
        <SkeletonGrid row count={8} label={`Loading ${title.toLowerCase()} books…`} />
      ) : !data?.length ? (
        <p className={shows.empty}>No books in this list right now.</p>
      ) : (
        <CatalogRow books={data} label={`${title} books`} />
      )}
    </section>
  );
}

/**
 * Discover: the search field, then Open Library's lists (while the field has
 * text, what it finds instead), and where they come from at the bottom.
 */
export function Discover() {
  const [query, setQuery] = useState("");
  const text = query.trim().replace(/\s+/g, " ");
  // Searched once typing pauses: from here, which is there before the first letter.
  const debounced = useDebounced(text, debounceMs);
  return (
    <div className={shows.view}>
      {/* The Discover tab shows which view this is. */}
      <h1 className={ui.srOnly}>Discover</h1>
      <div className={shows.discoverTop}>
        <SearchField
          label="Search books"
          placeholder="Search books by title, author or ISBN"
          value={query}
          onChange={setQuery}
          maxLength={200}
        />
      </div>
      {text ? (
        <SearchResults text={text} debounced={debounced} />
      ) : (
        bookLists.map((list) => <ListSection key={list} list={list} />)
      )}
      <OpenLibraryAttribution />
    </div>
  );
}
