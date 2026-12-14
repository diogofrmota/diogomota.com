"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { BookIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { Poster, LoadError, useDragScroll } from "../shows/TitleGrid";
import {
  formatEpisode,
  shareWatched,
  formatHours,
  titleKey,
  type FriendItem,
  type TitleSummary,
} from "@/lib/show-types";
import { progressPercent } from "@/lib/book-types";
import type { SharedBook, SocialProfile } from "@/lib/social-types";
import { ActivityFeed } from "@/components/common/ActivityFeed";
import type { ActivityItem } from "@/lib/activity-types";
import { Friends } from "./Friends";
import { useSocialData, type SocialApp } from "./social-data";
import styles from "./Social.module.css";

export const showHref = (title: TitleSummary) =>
  `${title.type === "movie" ? "/movies" : "/shows"}?p=title:${titleKey(title)}`;

/** Opens a title: its panel in Shows, in place, or Shows with its panel from elsewhere. */
type OpenTitle = (title: TitleSummary) => void;

/** A link to a title, which opens it in place when Shows can. */
function TitleLink({
  title,
  onOpen,
  children,
}: {
  title: TitleSummary;
  onOpen?: OpenTitle;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={showHref(title)}
      draggable={false}
      onClick={
        onOpen
          ? (event) => {
              event.preventDefault();
              onOpen(title);
            }
          : undefined
      }
    >
      {children}
    </Link>
  );
}

const typeName = (title: Pick<TitleSummary, "type">) => (title.type === "tv" ? "TV show" : "Movie");

function ShowCard({ item, onOpen }: { item: FriendItem | TitleSummary; onOpen?: OpenTitle }) {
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
      <TitleLink title={item} onOpen={onOpen}>
        <Poster title={item} sizes="(max-width: 600px) 30vw, 130px" className={styles.cover} />
        <strong>{item.title}</strong>
        <span>{[typeName(item), episode ?? item.year].filter(Boolean).join(" · ")}</span>
        {progress && (
          <progress
            aria-label={`Episodes watched for ${item.title}`}
            value={shareWatched(item as FriendItem)}
            max={1}
          />
        )}
      </TitleLink>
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

function BookCard({ book }: { book: SharedBook }) {
  const percent = progressPercent(book);
  const reading = book.shelf === "currently-reading";
  const pages =
    book.totalPages === null
      ? `${book.pagesRead.toLocaleString("en-GB")} pages read`
      : `${book.pagesRead.toLocaleString("en-GB")} / ${book.totalPages.toLocaleString("en-GB")} pages`;
  return (
    <li className={styles.card}>
      <div>
        <BookCover book={book} />
        <strong>{book.title}</strong>
        <span>{["Book", reading ? pages : book.author || null].filter(Boolean).join(" · ")}</span>
        {reading && percent !== null && (
          <progress aria-label={`Reading progress for ${book.title}`} value={percent} max={100} />
        )}
      </div>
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
function FriendsActivity({
  app,
  username,
  onOpenTitle,
}: {
  app: SocialApp;
  username: string;
  onOpenTitle?: OpenTitle;
}) {
  const router = useRouter();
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
          viewer={username}
          social={`/${app}`}
          limit={10}
          onOpenTitle={onOpenTitle ?? ((title) => router.push(showHref(title)))}
        />
      )}
    </section>
  );
}

/**
 * A profile in Trackers (/movies/profile, /shows/profile, /books/profile, the
 * same in each, and a friend's at /shows/profile/:id or /books/profile/:id):
 * who it is, the numbers of all of it (movies, TV shows and books), then (on
 * a friend's) what you both want to watch, what they're on now, their
 * favourites, what's next and what they've finished, movies, TV shows and
 * books together, each a row of covers; for your own, friends' activity and
 * your friends.
 */
export function Profile({
  app,
  personId,
  own = false,
  username = "",
  onOpenTitle,
}: {
  /** Where its links to profiles go (/shows/profile/:id or /books/profile/:id). */
  app: SocialApp;
  personId?: string;
  own?: boolean;
  username?: string;
  /** Inside Shows: opens a title's panel there, without leaving the profile's page. */
  onOpenTitle?: OpenTitle;
}) {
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
        <h1 className={ui.heading}>{own ? "My profile" : "Profile"}</h1>
        <p role="status">Loading profile...</p>
      </div>
    );
  const titles = profile.shows.items;
  const books = profile.books.items;
  const stats = profile.shows.stats;
  const bookStats = profile.books.stats;
  const titleCards = (items: (FriendItem | TitleSummary)[]) =>
    items.map((item) => <ShowCard key={titleKey(item)} item={item} onOpen={onOpenTitle} />);
  const bookCards = (items: SharedBook[]) => items.map((book) => <BookCard key={book.id} book={book} />);
  const withStatus = (status: FriendItem["library"]["status"]) =>
    titles.filter((item) => item.library.status === status);
  const onShelf = (shelf: SharedBook["shelf"]) => books.filter((book) => book.shelf === shelf);
  const now = [withStatus("watching"), onShelf("currently-reading")] as const;
  const favourites = titles.filter((item) => item.library.isFavourite);
  const next = [withStatus("planned"), onShelf("want-to-read")] as const;
  const finished = [withStatus("completed"), onShelf("finished")] as const;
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
        <h1 className={ui.heading}>{own ? "My profile" : profile.name || `@${profile.username}`}</h1>
        {own && profile.name && <p className={styles.name}>{profile.name}</p>}
        <p className={ui.muted}>@{profile.username}</p>
        <p className={ui.muted}>Visible to accepted friends.</p>
        {own && <Link href="/account">Edit profile in Account</Link>}
      </header>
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
            {titleCards(now[0])}
            {bookCards(now[1])}
          </Shelf>
          <Shelf heading="Favourites" count={favourites.length}>
            {titleCards(favourites)}
          </Shelf>
          <Shelf heading="Up next" count={next[0].length + next[1].length}>
            {titleCards(next[0])}
            {bookCards(next[1])}
          </Shelf>
          <Shelf heading="Finished" count={finished[0].length + finished[1].length}>
            {titleCards(finished[0])}
            {bookCards(finished[1])}
          </Shelf>
        </div>
      )}
      {own && <FriendsActivity app={app} username={username} onOpenTitle={onOpenTitle} />}
      {own && <Friends app={app} />}
    </div>
  );
}
