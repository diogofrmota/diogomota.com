"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { BookIcon } from "@/components/common/icons";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { Held, SearchField, useNearScreen } from "@/components/shows/Discover";
import styles from "@/components/trackers/Discover.module.css";
import { EmptyState } from "@/components/trackers/Empty";
import { ResultsHead, TitlesFound } from "@/components/trackers/FoundElsewhere";
import viewStyles from "@/components/trackers/View.module.css";
import { FailedState, OfflineState, useHeld, useListState, ViewStates } from "@/components/trackers/ViewStates";
import { SkeletonGrid } from "@/components/shows/TitleGrid";
import { titleFromSearch } from "@/lib/book-types";
import { bookListDetails, bookLists, type BookList } from "@/lib/book-discovery";
import { useDebounced } from "@/hooks/useDebounced";
import { CatalogLines, CatalogRow } from "./BookCards";
import { ChangeError, useBookList, useBookSearch, useOpenBookForm } from "./books-data";
import { OpenLibraryAttribution } from "./BookParts";
import { socialRequest } from "@/components/social/social-data";
import { rememberSaid } from "@/components/social/TitleSocial";
import type { RecommendedBook } from "@/lib/social-types";

// Searching starts once typing pauses for this long.
const debounceMs = 400;

// Books on Open Library by title, author or ISBN, a line each with + to put one
// on a shelf; and, for one it doesn't have, Add a book yourself.
function SearchResults({ text, debounced }: { text: string; debounced: string }) {
  const openForm = useOpenBookForm();
  const search = useBookSearch(debounced);
  const searched = debounced.length >= 2;
  // Typed, but not searched yet: the skeleton meanwhile.
  const offline = searched && search.isPending && search.fetchStatus === "paused";
  const waiting = text !== debounced || (searched && search.isPending && !offline);
  const found = !waiting && !search.error ? search.data : undefined;
  return (
    <section className={styles.results} aria-label="Search results" aria-busy={waiting}>
      {text.length < 2 ? (
        <p className={styles.typing}>Keep typing: at least 2 characters.</p>
      ) : waiting ? (
        <SkeletonGrid lines count={8} label="Searching…" />
      ) : offline ? (
        <OfflineState what="Your search goes on" />
      ) : search.error ? (
        <FailedState message={search.error.message} onRetry={() => void search.refetch()} />
      ) : found?.length ? (
        <>
          <p role="status" className={ui.srOnly}>
            {`${found.length} result${found.length === 1 ? "" : "s"} for “${debounced}”`}
          </p>
          <ResultsHead heading="Books" count={found.length} />
          <CatalogLines books={found} label="Search results" />
        </>
      ) : (
        found && (
          <EmptyState
            status
            icon={<BookIcon />}
            text={`No books found for “${debounced}”.`}
            hint="Check the spelling, or search by its author or ISBN."
          />
        )
      )}
      {!waiting && searched && <TitlesFound key={debounced} text={debounced} />}
      <p className={styles.yourself}>
        Can&rsquo;t find it?{" "}
        <button type="button" className={viewStyles.inlineLink} onClick={() => openForm(titleFromSearch(text))}>
          Add a book yourself
        </button>
      </p>
    </section>
  );
}

/** The list that opens Discover, its first books as wide cards. */
const leadList: BookList = "trending";

// A list: its heading and what it is, then a row of up to 12 books that
// scrolls sideways. It loads once it comes near the screen, as Shows' do.
function ListSection({ list }: { list: BookList }) {
  const id = useId();
  const noteId = useId();
  const [ref, near] = useNearScreen<HTMLElement>();
  const { data, error, isPending, fetchStatus, refetch } = useBookList(list, near);
  const { title, description } = bookListDetails[list];
  const loading = !near || isPending;
  const saidByView = useListState({
    shown: !!data?.length,
    offline: near && isPending && fetchStatus === "paused",
    error: data ? undefined : error?.message,
    retry: () => void refetch(),
  });
  if (saidByView) return null;
  return (
    <section ref={ref} className={styles.section} aria-labelledby={id} aria-describedby={noteId} aria-busy={loading}>
      <h2 id={id}>{title}</h2>
      <p id={noteId} className={styles.note}>
        {description}
      </p>
      {error && !data ? (
        <Alert onRetry={() => void refetch()}>{error.message}</Alert>
      ) : loading ? (
        <SkeletonGrid row lead={list === leadList} count={8} label={`Loading ${title.toLowerCase()} books…`} />
      ) : !data?.length ? (
        <p className={viewStyles.empty}>No books in this list right now.</p>
      ) : (
        <CatalogRow books={data} label={`${title} books`} look={list === leadList ? "lead" : "poster"} />
      )}
    </section>
  );
}

/**
 * Recommended by Friends, as in Shows: the books they sent you, each saying who
 * and what they said, until it is on your shelves. Only shown when there are
 * any; shown, home stops counting them (lib/badges.ts).
 */
function RecommendedSection({ data }: { data: RecommendedBook[] | undefined }) {
  const id = useId();
  const shown = !!data?.length;
  useEffect(() => {
    if (!data?.length) return;
    for (const { catalogId, message } of data) if (catalogId) rememberSaid(catalogId, message);
    socialRequest("/recommendations/seen", { method: "POST", body: { type: "book" } }).catch(() => {});
  }, [data]);
  if (!shown) return null;
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id}>Recommended by Friends</h2>
      <p className={styles.note}>Add one, and it moves to your shelves.</p>
      <CatalogRow books={data} label="Recommended by Friends books" look="message" />
    </section>
  );
}

/** Discover's lists, in their order: what is trending, what friends sent, the others. */
function Lists() {
  const recommended = useQuery({
    queryKey: ["social", "/recommendations/books"],
    queryFn: ({ signal }) => socialRequest<RecommendedBook[]>("/recommendations/books", { signal }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  // The lists under it wait to know whether it is there, as in Shows.
  const held = useHeld(!recommended.isPending || recommended.fetchStatus === "paused");
  return (
    <>
      <ListSection list={leadList} />
      {held ? (
        <Held />
      ) : (
        <>
          <RecommendedSection data={recommended.data} />
          {bookLists
            .filter((list) => list !== leadList)
            .map((list) => (
              <ListSection key={list} list={list} />
            ))}
          <OpenLibraryAttribution />
        </>
      )}
    </>
  );
}

/**
 * Discover: the search field, then Open Library's lists, the first led by wide
 * cards, with what friends recommended after it (while the field has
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
        <>
          <SearchResults text={text} debounced={debounced} />
          <OpenLibraryAttribution />
        </>
      ) : (
        <ViewStates>
          <Lists />
        </ViewStates>
      )}
    </div>
  );
}
