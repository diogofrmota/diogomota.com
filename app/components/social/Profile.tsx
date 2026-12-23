"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { BookIcon, EyeOffIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { Poster, LoadError, useDragScroll } from "../shows/TitleGrid";
import {
  formatEpisode,
  shareWatched,
  formatHours,
  titleKey,
  type FriendItem,
  type Thumb,
  type TitleSummary,
} from "@/lib/show-types";
import { pagesText, progressPercent, type CatalogBook } from "@/lib/book-types";
import { useAppView } from "@/hooks/useAppView";
import { useOpenBook } from "@/components/books/books-data";
import { useOpenTitle } from "@/components/shows/shows-data";
import type { SharedBook, SocialProfile } from "@/lib/social-types";
import { ActivityFeed } from "@/components/common/ActivityFeed";
import type { ActivityItem } from "@/lib/activity-types";
import { BlockFriend, FriendRequests, Friends } from "./Friends";
import { useSocialData, type SocialApp } from "./social-data";
import styles from "./Social.module.css";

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

function ShowCard({ item }: { item: FriendItem | TitleSummary }) {
  const openTitle = useOpenTitle();
  const library = "library" in item ? item.library : null;
  const episode =
    item.type === "tv" &&
    library?.status === "watching" &&
    library.currentSeason !== null &&
    library.currentEpisode !== null
      ? formatEpisode({ season: library.currentSeason, episode: library.currentEpisode })
      : null;
  const progress =
    item.type === "tv" &&
    library?.status === "watching" &&
    "episodesPerSeason" in item &&
    !!item.episodesPerSeason?.length;
  return (
    <li className={styles.card}>
      <PanelLink href={showHref(item)} onOpen={() => openTitle(item)}>
        <div className={styles.frame}>
          <Poster title={item} sizes="(max-width: 600px) 30vw, 130px" className={styles.cover} />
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

function BookCover({ book }: { book: SharedBook }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={styles.cover} aria-hidden="true">
      {book.coverId && !failed ? (
        // Remote catalogue covers use the same direct image loading as Books.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`https://covers.openlibrary.org/b/id/${book.coverId}-M.jpg?default=false`}
          alt=""
          loading="lazy"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <BookIcon />
      )}
    </div>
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

function BookCard({ book, own }: { book: SharedBook; own: boolean }) {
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
          <BookCover book={book} />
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
 * rather than a wall of posters. Not shown when it has nothing in it.
 */
function Shelf({ heading, count, children }: { heading: string; count: number; children: React.ReactNode }) {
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
      <ul className={styles.row} aria-label={heading} data-scrolls-sideways {...drag}>
        {children}
      </ul>
    </section>
  );
}

/** What friends did lately, in Trackers: what they watched and what they read. */
function FriendsActivity({ app }: { app: SocialApp }) {
  const openTitle = useOpenTitle();
  const openBook = useOpenBook();
  const { data, error, loading, retry } = useSocialData<ActivityItem[]>("/activity");
  return (
    <section className={styles.section} aria-labelledby="activity-heading">
      <h2 id="activity-heading">Friends&rsquo; activity</h2>
      {error ? (
        <LoadError message={error.message} onRetry={retry} />
      ) : loading ? (
        <p role="status">Loading activity...</p>
      ) : (
        <ActivityFeed
          items={data ?? []}
          empty="Nothing yet. Add friends to keep up with what they watch and read."
          social={`/${app}`}
          limit={6}
          onOpenTitle={openTitle}
          onOpenBook={({ catalogId, title }) =>
            openBook({ catalogId, title, author: "", coverId: null, totalPages: null })
          }
        />
      )}
    </section>
  );
}

/** Titles and books in turns, so the books aren't all at the row's far end. */
function mixed(titles: readonly React.ReactNode[], books: readonly React.ReactNode[]): React.ReactNode[] {
  return Array.from({ length: Math.max(titles.length, books.length) }, (_, i) => [titles[i], books[i]]).flat();
}

/**
 * A profile in Trackers (/movies/profile, /shows/profile, /books/profile, the
 * same in each, and a friend's at /shows/profile/:id or /books/profile/:id):
 * who it is, (on your own) the friend requests waiting for you, your friends and
 * what they did lately, then the numbers of all of it (movies, TV shows and
 * books), (on a friend's) what you both want to watch, what they're on now, their
 * favourites, what's next, what they've finished and what was stopped (a friend's
 * only when they gave it a thumb or made it a favourite: lib/social.ts), movies,
 * TV shows and books together, each a row of covers. Any of them opens its panel
 * over the profile (ProfilePanels).
 */
export function Profile({
  app,
  personId,
  own = false,
  username = "",
}: {
  /** Where its links to profiles go (/shows/profile/:id or /books/profile/:id). */
  app: SocialApp;
  personId?: string;
  own?: boolean;
  username?: string;
}) {
  const router = useRouter();
  const {
    data: profile,
    error,
    loading,
    retry,
  } = useSocialData<SocialProfile>(personId ? `/profiles/${personId}` : "/profile");
  if (error)
    return (
      <div className={styles.view}>
        <h1 className={ui.heading}>Profile</h1>
        <LoadError message={error.message} onRetry={retry} />
      </div>
    );
  if (loading || !profile)
    return (
      <div className={styles.view}>
        <h1 className={ui.heading}>Profile</h1>
        <p role="status">Loading profile...</p>
      </div>
    );
  const titles = profile.shows.items;
  const books = profile.books.items;
  const stats = profile.shows.stats;
  const bookStats = profile.books.stats;
  const titleCards = (items: (FriendItem | TitleSummary)[]) =>
    items.map((item) => <ShowCard key={titleKey(item)} item={item} />);
  const bookCards = (items: SharedBook[]) => items.map((book) => <BookCard key={book.id} book={book} own={own} />);
  const withStatus = (status: FriendItem["library"]["status"]) =>
    titles.filter((item) => item.library.status === status);
  const onShelf = (shelf: SharedBook["shelf"]) => books.filter((book) => book.shelf === shelf);
  const now = [withStatus("watching"), onShelf("currently-reading")] as const;
  const favourites = titles.filter((item) => item.library.isFavourite);
  const next = [withStatus("planned"), onShelf("want-to-read")] as const;
  const finished = [withStatus("completed"), onShelf("finished")] as const;
  const stopped = [withStatus("stopped"), onShelf("stopped")] as const;
  const numbers: [string, string][] = [
    ["Movies watched", stats.moviesCompleted.toLocaleString("en-GB")],
    ["TV shows completed", stats.tvCompleted.toLocaleString("en-GB")],
    ["Episodes watched", stats.episodesWatched.toLocaleString("en-GB")],
    ["Hours watched", formatHours(stats.minutesWatched)],
    ["Books finished", bookStats.finished.toLocaleString("en-GB")],
    ["Pages read", bookStats.pagesRead.toLocaleString("en-GB")],
  ];
  const empty = !titles.length && !books.length;
  return (
    <div className={styles.view}>
      <header className={styles.profileHeader}>
        <Avatar username={profile.username} name={profile.name} url={profile.avatarUrl} className={styles.avatar} />
        {/* Yours as a friend's: the name, then the username (the heading, without a name). */}
        <h1 className={ui.heading}>{profile.name || `@${profile.username}`}</h1>
        {profile.name && <p className={ui.muted}>@{profile.username}</p>}
      </header>
      {own && <FriendRequests />}
      {own && (
        <div className={styles.people}>
          <Friends app={app} username={username} />
          <FriendsActivity app={app} />
        </div>
      )}
      <dl className={styles.stats} aria-label="Statistics">
        {numbers.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {empty ? (
        <p className={styles.nothing}>
          {own
            ? "Nothing here yet. Movies, TV shows and books you add show up here."
            : "Nothing here yet: no movies, TV shows or books."}
        </p>
      ) : (
        <div className={styles.shelves}>
          <Shelf heading="You both want to watch" count={profile.bothPlanned.length}>
            {titleCards(profile.bothPlanned)}
          </Shelf>
          <Shelf heading="Watching & reading" count={now[0].length + now[1].length}>
            {mixed(titleCards(now[0]), bookCards(now[1]))}
          </Shelf>
          <Shelf heading="Favourites" count={favourites.length}>
            {titleCards(favourites)}
          </Shelf>
          <Shelf heading="Up next" count={next[0].length + next[1].length}>
            {mixed(titleCards(next[0]), bookCards(next[1]))}
          </Shelf>
          <Shelf heading="Finished" count={finished[0].length + finished[1].length}>
            {mixed(titleCards(finished[0]), bookCards(finished[1]))}
          </Shelf>
          <Shelf heading="Stopped" count={stopped[0].length + stopped[1].length}>
            {mixed(titleCards(stopped[0]), bookCards(stopped[1]))}
          </Shelf>
        </div>
      )}
      {own ? (
        <p className={styles.import}>
          <Link href="/shows/import">Bring your movies and shows from Letterboxd or TV Time</Link>
        </p>
      ) : (
        <BlockFriend person={profile} onBlocked={() => router.replace(`/${app}/profile`)} />
      )}
    </div>
  );
}
