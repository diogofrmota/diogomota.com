"use client";
import { useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { ChevronRightIcon, UsersIcon } from "@/components/common/icons";
import { reducedMotion } from "@/components/common/motion";
import ui from "@/components/common/ui.module.css";
import { coverUrl } from "@/lib/book-types";
import { formatHours, tmdbImageUrl } from "@/lib/show-types";
import type { Person, SocialProfile } from "@/lib/social-types";
import { friendsHeadingId } from "./Friends";
import styles from "./Social.module.css";
import { useFriends } from "./useFriends";

/** How many covers the band behind the header is made of. */
const bandCovers = 5;

/**
 * The covers for the band over a profile: of what they're on now, then of the
 * rest, titles and books in turns.
 */
export function coversOf({ shows, books }: SocialProfile): string[] {
  const now = <T,>(items: readonly T[], on: (item: T) => boolean) => [
    ...items.filter(on),
    ...items.filter((item) => !on(item)),
  ];
  const titles = now(shows.items, (item) => item.library.status === "watching").flatMap((item) =>
    item.posterPath ? [tmdbImageUrl(item.posterPath, 154)] : [],
  );
  const read = now(books.items, (book) => book.shelf === "currently-reading").flatMap((book) =>
    book.coverId ? [coverUrl(book.coverId, "M")] : [],
  );
  const all = Array.from({ length: Math.max(titles.length, read.length) }, (_, i) => [titles[i], read[i]]).flat();
  return [...new Set(all.filter(Boolean))].slice(0, bandCovers);
}

/** One cover of the band: not there if it doesn't load. */
function BandCover({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  // Decorative, and blurred past recognising: the small file is enough.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" decoding="async" draggable={false} onError={() => setFailed(true)} />;
}

/** On your own profile: your friends' pictures and how many, which goes down to them (Friends). */
function FriendsPill() {
  const { state } = useFriends();
  if (!state) return null;
  const { friends } = state;
  return (
    <button
      type="button"
      className={styles.friendsPill}
      onClick={() => {
        const heading = document.getElementById(friendsHeadingId);
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
      }}
    >
      {friends.length ? (
        <span className={styles.faces}>
          {friends.slice(0, 3).map((friend) => (
            <Avatar
              key={friend.id}
              username={friend.username}
              name={friend.name}
              url={friend.avatarUrl}
              className={styles.face}
            />
          ))}
        </span>
      ) : (
        <UsersIcon />
      )}
      {friends.length ? `${friends.length} ${friends.length === 1 ? "friend" : "friends"}` : "Add friends"}
      <ChevronRightIcon />
    </button>
  );
}

/**
 * Who it is: their picture over a soft band of the covers of what they're on,
 * their name, then their username (the heading, without a name).
 */
export function ProfileHeader({ person, covers, own }: { person: Person; covers: readonly string[]; own: boolean }) {
  return (
    <header className={styles.header}>
      <div className={styles.band} aria-hidden="true">
        {covers.map((src) => (
          <BandCover key={src} src={src} />
        ))}
      </div>
      {own && <FriendsPill />}
      <div className={styles.who}>
        <Avatar username={person.username} name={person.name} url={person.avatarUrl} className={styles.avatar} />
        <div className={styles.names}>
          <h1>{person.name || `@${person.username}`}</h1>
          {person.name && <p className={ui.muted}>@{person.username}</p>}
        </div>
      </div>
    </header>
  );
}

const count = (value: number) => value.toLocaleString("en-GB");

/**
 * The numbers of all of Trackers in one panel: what they've finished, large, a
 * column each for movies, TV shows and books; under each, what it took.
 */
export function ProfileStats({ shows, books }: Pick<SocialProfile, "shows" | "books">) {
  const finished = [
    ["Movies", "watched", shows.stats.moviesCompleted],
    ["TV shows", "completed", shows.stats.tvCompleted],
    ["Books", "finished", books.stats.finished],
  ] as const;
  const took = [
    ["Hours", "watched", formatHours(shows.stats.minutesWatched)],
    ["Episodes", "watched", count(shows.stats.episodesWatched)],
    ["Pages", "read", count(books.stats.pagesRead)],
  ] as const;
  return (
    <dl className={styles.stats} aria-label="Statistics">
      {finished.map(([what, done, value]) => (
        <div key={what} className={styles.finished}>
          <dt>
            {what} <span>{done}</span>
          </dt>
          <dd>{count(value)}</dd>
        </div>
      ))}
      {took.map(([what, done, value]) => (
        <div key={what} className={styles.took}>
          <dt>
            {what}
            <span className={ui.srOnly}> {done}</span>
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
