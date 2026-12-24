"use client";
import Link from "next/link";
import { useId } from "react";
import { EyeOffIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { Cover } from "@/components/books/BookParts";
import { useOpenBook } from "@/components/books/books-data";
import { useOpenTitle } from "@/components/shows/shows-data";
import { useAppView } from "@/hooks/useAppView";
import { pagesText, progressPercent, type CatalogBook } from "@/lib/book-types";
import {
  formatEpisode,
  shareWatched,
  titleKey,
  type FriendItem,
  type Thumb,
  type TitleSummary,
} from "@/lib/show-types";
import type { SharedBook } from "@/lib/social-types";
import { Poster, useDragScroll } from "../shows/TitleGrid";
import styles from "./Shelves.module.css";

// The rows of covers of a profile (Profile.tsx): a title's and a book's card, and the row they are in.

const showHref = (title: TitleSummary) => `${title.type === "movie" ? "/movies" : "/shows"}?p=title:${titleKey(title)}`;

/** A link to a title or a book, which opens it over the profile; with a modifier key or a middle click, in a new tab. */
function PanelLink({ href, onOpen, children }: { href: string; onOpen: () => void; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      prefetch={false}
      draggable={false}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onOpen();
      }}
    >
      {children}
    </Link>
  );
}

/** On a card's cover: the thumb given, and (only on your own profile) that friends don't see it. */
function Marks({ thumb, hidden }: { thumb?: Thumb; hidden?: boolean }) {
  if (!thumb && !hidden) return null;
  return (
    <span className={styles.marks}>
      {thumb && (
        <span className={styles.mark}>
          {thumb === 1 ? <ThumbUpIcon filled /> : <ThumbDownIcon filled />}
          <span className={ui.srOnly}>{thumb === 1 ? "Liked" : "Not liked"}</span>
        </span>
      )}
      {hidden && (
        <span className={styles.mark}>
          <EyeOffIcon />
          <span className={ui.srOnly}>Hidden from friends</span>
        </span>
      )}
    </span>
  );
}

const typeName = (title: Pick<TitleSummary, "type">) => (title.type === "tv" ? "TV show" : "Movie");

export function ShowCard({ item }: { item: FriendItem | TitleSummary }) {
  const openTitle = useOpenTitle();
  const library = "library" in item ? item.library : null;
  const episode =
    item.type === "tv" &&
    library?.status === "watching" &&
    library.currentSeason !== null &&
    library.currentEpisode !== null
      ? formatEpisode({ season: library.currentSeason, episode: library.currentEpisode })
      : null;
  // Not without an episode: how far they are isn't known, which an empty bar would say is nowhere.
  const progress = !!episode && "episodesPerSeason" in item && !!item.episodesPerSeason?.length;
  return (
    <li className={styles.card}>
      <PanelLink href={showHref(item)} onOpen={() => openTitle(item)}>
        <div className={styles.frame}>
          <Poster title={item} sizes="(min-width: 48rem) 168px, 38vw" className={styles.cover} />
          <Marks thumb={library?.thumb} hidden={library?.hidden} />
        </div>
        <strong>{item.title}</strong>
        <span>{[typeName(item), episode ?? item.year].filter(Boolean).join(" · ")}</span>
        {progress && (
          <progress
            aria-label={`Episodes watched for ${item.title}`}
            value={shareWatched(item as FriendItem)}
            max={1}
          />
        )}
      </PanelLink>
    </li>
  );
}

/** A friend's book as the catalogue's, without how far they are. */
const catalogBook = ({ catalogId, title, author, coverId, totalPages }: SharedBook): CatalogBook => ({
  catalogId,
  title,
  author,
  coverId,
  totalPages,
});

export function BookCard({ book, own }: { book: SharedBook; own: boolean }) {
  const { openPanel } = useAppView();
  const openBook = useOpenBook();
  const percent = progressPercent(book);
  const reading = book.shelf === "currently-reading";
  const pages =
    book.percentRead !== null || book.totalPages === null
      ? pagesText(book)
      : `${book.pagesRead.toLocaleString("en-GB")} / ${book.totalPages.toLocaleString("en-GB")} pages`;
  return (
    <li className={styles.card}>
      <PanelLink
        href={`${own ? "/books?p=book:" : book.catalogId ? "/books?p=work:" : "?p=friend-book:"}${own || !book.catalogId ? book.id : book.catalogId}`}
        onOpen={() => {
          if (own) openPanel(`book:${book.id}`);
          else if (book.catalogId) openBook(catalogBook(book));
          else openPanel(`friend-book:${book.id}`);
        }}
      >
        <div className={styles.frame}>
          <Cover book={book} className={styles.cover} />
          <Marks thumb={book.thumb} hidden={book.hidden} />
        </div>
        <strong>{book.title}</strong>
        <span>{["Book", reading ? pages : book.author || null].filter(Boolean).join(" · ")}</span>
        {reading && percent !== null && (
          <progress aria-label={`Reading progress for ${book.title}`} value={percent} max={100} />
        )}
      </PanelLink>
    </li>
  );
}

/**
 * A part of the profile: its heading and count, then its titles and books as
 * one row of covers that scrolls sideways, so a long list is one row tall
 * rather than a wall of posters. `large`: what they're on now, whose covers are
 * bigger, with room for how far they are. Not shown when it has nothing in it.
 */
export function Shelf({
  heading,
  count,
  large = false,
  children,
}: {
  heading: string;
  count: number;
  large?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  const drag = useDragScroll();
  if (!count) return null;
  return (
    <section className={styles.shelf} aria-labelledby={id}>
      <h2 id={id}>
        {heading}
        <span className={styles.count} aria-hidden="true">
          {count}
        </span>
      </h2>
      {/* data-scrolls-sideways: on purpose (e2e/checks.ts). */}
      <ul className={`${styles.row} ${large ? styles.large : ""}`} aria-label={heading} data-scrolls-sideways {...drag}>
        {children}
      </ul>
    </section>
  );
}

/** Titles and books in turns, so the books aren't all at the row's far end. */
export function mixed(titles: readonly React.ReactNode[], books: readonly React.ReactNode[]): React.ReactNode[] {
  return Array.from({ length: Math.max(titles.length, books.length) }, (_, i) => [titles[i], books[i]]).flat();
}
