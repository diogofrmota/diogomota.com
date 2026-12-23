"use client";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Cover, OpenLibraryAttribution } from "@/components/books/BookParts";
import { useBookSearch, useOpenBook } from "@/components/books/books-data";
import { useNearScreen } from "@/components/shows/Discover";
import { showsKey, showsRequest, useOpenTitle } from "@/components/shows/shows-data";
import { TmdbAttribution } from "@/components/shows/TmdbAttribution";
import { cardSizes, Poster, titleFacts, useDragScroll } from "@/components/shows/TitleGrid";
import ui from "@/components/common/ui.module.css";
import type { TitleSummary } from "@/lib/show-types";
import cardStyles from "./Cards.module.css";
import viewStyles from "./View.module.css";

// What a search in one part of Trackers also finds in the other, under its own
// results: books under Movies' and TV Shows', those under Books'. A card opens
// its panel over the search, as the part's own do (components/social/ProfilePanels.tsx
// has the other part's panels): it is added from there.

type Card = { key: string; label: string; title: string; facts: string; picture: React.ReactNode; open: () => void };

/** A row of what was found, once it has come near the screen; nothing when nothing was. */
function FoundRow({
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
  const drag = useDragScroll();
  if (cards && !cards.length) return null;
  return (
    <section ref={near} className={viewStyles.section} aria-labelledby={id} aria-busy={loading}>
      <h2 id={id}>{heading}</h2>
      {failed ? (
        <p className={ui.muted}>{failed}</p>
      ) : !cards ? (
        <p className={ui.muted}>Searching…</p>
      ) : (
        <div className={cardStyles.row}>
          <ul className={cardStyles.rowList} aria-label={`${heading} found`} data-scrolls-sideways {...drag}>
            {cards.map((card, i) => (
              <li key={card.key} className={cardStyles.cardItem} style={{ "--i": i } as React.CSSProperties}>
                <button type="button" className={cardStyles.card} aria-label={card.label} onClick={card.open}>
                  {card.picture}
                  <span className={cardStyles.cardTitle}>{card.title}</span>
                </button>
                <span className={cardStyles.cardMeta}>{card.facts}</span>
              </li>
            ))}
          </ul>
        </div>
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
  const { data, error, isPending } = useBookSearch(isNear ? text : "");
  const openBook = useOpenBook();
  if (!long) return null;
  return (
    <FoundRow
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
  const { data, error, isPending } = useQuery({
    queryKey: showsKey(path),
    queryFn: ({ signal }) => showsRequest<TitleSummary[]>(path, { signal }),
    enabled: isNear && text.length >= 2 && text.length <= 100,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const openTitle = useOpenTitle();
  if (text.length < 2 || text.length > 100) return null;
  return (
    <FoundRow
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
          picture: <Poster title={title} sizes={cardSizes} />,
          open: () => openTitle(title),
        };
      })}
    />
  );
}
