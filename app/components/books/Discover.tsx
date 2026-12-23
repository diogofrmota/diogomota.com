"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { SearchField, useNearScreen } from "@/components/shows/Discover";
import { TitlesFound } from "@/components/trackers/FoundElsewhere";
import viewStyles from "@/components/trackers/View.module.css";
import { SkeletonGrid } from "@/components/shows/TitleGrid";
import { titleFromSearch } from "@/lib/book-types";
import { bookListDetails, bookLists, type BookList } from "@/lib/book-discovery";
import { useDebounced } from "@/hooks/useDebounced";
import { CatalogGrid, CatalogRow } from "./BookCards";
import { ChangeError, useBookList, useBookSearch, useOpenBookForm } from "./books-data";
import { OpenLibraryAttribution } from "./BookParts";
import { socialRequest } from "@/components/social/social-data";
import { rememberSaid } from "@/components/social/TitleSocial";
import type { RecommendedBook } from "@/lib/social-types";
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
    <section className={viewStyles.results} aria-label="Search results" aria-busy={waiting}>
      {text.length < 2 ? (
        <p className={viewStyles.hint}>Keep typing: at least 2 characters.</p>
      ) : waiting ? (
        <SkeletonGrid count={8} label="Searching…" />
      ) : search.error ? (
        <Alert onRetry={() => void search.refetch()}>{search.error.message}</Alert>
      ) : (
        search.data && (
          <>
            <p role="status" className={search.data.length ? ui.srOnly : viewStyles.empty}>
              {search.data.length
                ? `${search.data.length} result${search.data.length === 1 ? "" : "s"} for “${debounced}”`
                : `No books found for “${debounced}”.`}
            </p>
            {search.data.length > 0 && <CatalogGrid books={search.data} label="Search results" />}
          </>
        )
      )}
      {!waiting && searched && <TitlesFound key={debounced} text={debounced} />}
      <p className={styles.addYourself}>
        Can&rsquo;t find it?{" "}
        <button type="button" className={viewStyles.inlineLink} onClick={() => openForm(titleFromSearch(text))}>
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
    <section
      ref={ref}
      className={viewStyles.section}
      aria-labelledby={id}
      aria-describedby={noteId}
      aria-busy={loading}
    >
      <h2 id={id}>{title}</h2>
      <p id={noteId} className={viewStyles.sectionNote}>
        {description}
      </p>
      {error ? (
        <Alert onRetry={() => void refetch()}>{error.message}</Alert>
      ) : loading ? (
        <SkeletonGrid row count={8} label={`Loading ${title.toLowerCase()} books…`} />
      ) : !data?.length ? (
        <p className={viewStyles.empty}>No books in this list right now.</p>
      ) : (
        <CatalogRow books={data} label={`${title} books`} />
      )}
    </section>
  );
}

/**
 * Recommended by Friends, as in Shows: the books they sent you, each saying who
 * and what they said, until it is on your shelves. Only shown when there are
 * any; shown, home stops counting them (lib/badges.ts).
 */
function RecommendedSection() {
  const id = useId();
  const { data } = useQuery({
    queryKey: ["social", "/recommendations/books"],
    queryFn: ({ signal }) => socialRequest<RecommendedBook[]>("/recommendations/books", { signal }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const shown = !!data?.length;
  useEffect(() => {
    if (!data?.length) return;
    for (const { catalogId, message } of data) if (catalogId) rememberSaid(catalogId, message);
    socialRequest("/recommendations/seen", { method: "POST", body: { type: "book" } }).catch(() => {});
  }, [data]);
  if (!shown) return null;
  return (
    <section className={viewStyles.section} aria-labelledby={id}>
      <h2 id={id}>Recommended by Friends</h2>
      <p className={viewStyles.sectionNote}>What your friends sent you. Add one, and it moves to your shelves.</p>
      <CatalogRow books={data} label="Recommended by Friends books" />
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
    <div className={viewStyles.view}>
      {/* The Discover tab shows which view this is. */}
      <h1 className={ui.srOnly}>Discover</h1>
      <ChangeError className={viewStyles.viewError} />
      <div className={viewStyles.discoverTop}>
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
        <>
          <RecommendedSection />
          {bookLists.map((list) => (
            <ListSection key={list} list={list} />
          ))}
        </>
      )}
      <OpenLibraryAttribution />
    </div>
  );
}
