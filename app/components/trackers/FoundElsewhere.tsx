"use client";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Cover, OpenLibraryAttribution } from "@/components/books/BookParts";
import { useBookSearch, useOpenBook } from "@/components/books/books-data";
import { useNearScreen } from "@/components/shows/Discover";
import { showsKey, showsRequest, useOpenTitle } from "@/components/shows/shows-data";
import { TmdbAttribution } from "@/components/shows/TmdbAttribution";
import { Poster, titleFacts } from "@/components/shows/TitleGrid";
import ui from "@/components/common/ui.module.css";
import type { TitleSummary } from "@/lib/show-types";
import styles from "./Discover.module.css";
import { MediaCard } from "./MediaCard";

// What a search in one part of Trackers also finds in the other, under its own
// results and drawn as they are, a line each: books under Movies' and TV Shows',
// those under Books'. A line opens its panel over the search, as the part's own
// do (components/social/ProfilePanels.tsx has the other part's panels): it is
// added from there.

type Card = { key: string; label: string; title: string; facts: string; picture: React.ReactNode; open: () => void };

/** What a list of results is of, and how many. */
export function ResultsHead({ id, heading, count }: { id?: string; heading: string; count?: number }) {
  return (
    <div className={styles.resultsHead}>
      <h2 id={id}>{heading}</h2>
      {count !== undefined && <span className={styles.count}>{count}</span>}
    </div>
  );
}

/** What was found, once it has come near the screen; nothing when nothing was. */
function FoundSection({
  heading,
  cards,
  failed,
  loading,
  near,
  source,
}: {
  heading: string;
  cards: readonly Card[] | undefined;
  failed: string | false;
  loading: boolean;
  near: React.RefObject<HTMLElement | null>;
  /** Where they are from, said under them. */
  source: React.ReactNode;
}) {
  const id = useId();
  if (cards && !cards.length) return null;
  return (
    <section ref={near} className={styles.section} aria-labelledby={id} aria-busy={loading}>
      <ResultsHead id={id} heading={heading} count={cards?.length} />
      {failed ? (
        <p className={ui.muted}>{failed}</p>
      ) : !cards ? (
        <p className={ui.muted}>Searching…</p>
      ) : (
        <ul className={styles.lines} aria-label={`${heading} found`}>
          {cards.map(({ key, open, ...card }, i) => (
            <MediaCard key={key} look="line" index={i} {...card} onOpen={open} />
          ))}
        </ul>
      )}
      {!!cards && source}
    </section>
  );
}

/** How many of the other part's are shown. */
const most = 12;

/** Open Library's books for a search in Movies or TV Shows. */
export function BooksFound({ text }: { text: string }) {
  const [near, isNear] = useNearScreen<HTMLElement>();
  // As Books' own search: from two letters.
  const long = text.length >= 2;
  const { data, error, isPending, fetchStatus } = useBookSearch(isNear ? text : "");
  const openBook = useOpenBook();
  // Offline: nothing of its own; what is over it says so.
  if (!long || (isPending && fetchStatus === "paused")) return null;
  return (
    <FoundSection
      heading="Books"
      source={<OpenLibraryAttribution />}
      near={near}
      loading={isPending}
      failed={!!error && "Books couldn’t be searched right now."}
      cards={data?.slice(0, most).map((book) => {
        const author = book.author || "Unknown author";
        return {
          key: book.catalogId ?? book.title,
          label: `${book.title}, ${author}`,
          title: book.title,
          facts: author,
          picture: <Cover book={book} />,
          open: () => openBook(book),
        };
      })}
    />
  );
}

/** TMDB's movies and TV shows for a search in Books. */
export function TitlesFound({ text }: { text: string }) {
  const [near, isNear] = useNearScreen<HTMLElement>();
  const path = `/discover/search?q=${encodeURIComponent(text)}`;
  const { data, error, isPending, fetchStatus } = useQuery({
    queryKey: showsKey(path),
    queryFn: ({ signal }) => showsRequest<TitleSummary[]>(path, { signal }),
    enabled: isNear && text.length >= 2 && text.length <= 100,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const openTitle = useOpenTitle();
  if (text.length < 2 || text.length > 100 || (isPending && fetchStatus === "paused")) return null;
  return (
    <FoundSection
      heading="Movies and TV shows"
      source={<TmdbAttribution />}
      near={near}
      loading={isPending}
      failed={!!error && "Movies and TV shows couldn’t be searched right now."}
      cards={data?.slice(0, most).map((title) => {
        const facts = titleFacts(title, true);
        return {
          key: `${title.type}:${title.tmdbId}`,
          label: facts.label,
          title: title.title,
          facts: facts.text,
          picture: <Poster title={title} sizes="56px" />,
          open: () => openTitle(title),
        };
      })}
    />
  );
}
