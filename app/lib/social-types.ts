import type { Named } from "./names";
import type { BookInput, CatalogBook, Shelf } from "./book-types";
import type { FriendItem, LibraryStats, Thumb, TitleSummary } from "./show-types";

export type Person = Named & { id: string; avatarUrl: string | null };
export type FriendsState = {
  friends: Person[];
  incoming: Person[];
  outgoing: Person[];
  /** Who the user blocked. */
  blocked: Person[];
  /** Friends' cheers they haven't seen. Missing from an answer from before there were any. */
  cheers?: number;
};
/** What is waiting for the user from friends, or from who wants to be one: Profile's tab counts it. */
export type FromFriends = { requests: number; cheers: number };
export type PersonMatch = Person & { relation: "none" | "friend" | "incoming" | "outgoing" };
/** A book as friends see it: without the day it was finished. */
export type SharedBook = Omit<BookInput, "finishedOn"> & { id: string; thumb: Thumb; hidden?: boolean };
/** A friend who has a book, and where they are with it. */
export type FriendWithBook = Person & { shelf: Shelf; thumb: Thumb };
/** A book a friend recommended, with who and what they said. */
export type RecommendedBook = CatalogBook & { note: string; message?: string };

/** How long the note sent with a recommendation can be. */
export const recommendNoteMax = 280;
/** How many titles of an imported file are looked up, or added, in one request. */
export const importBatch = 20;

/** A title of an imported file, found on TMDB: `sure` when it is surely that one, `there` when it is in the library already. */
export type FoundTitle = { title: TitleSummary; sure: boolean; there: boolean };

/** The address of someone's invite to be their friend: /friends/rita. */
export const friendLink = (username: string) => `/friends/${username}`;

/**
 * The username in what was typed or pasted in Add a friend: "@Rita " and
 * "https://diogomota.com/friends/rita" are both rita.
 */
export function usernameOf(text: string): string {
  const fromLink = /\/friends\/([^/?#\s]+)/i.exec(text)?.[1] ?? text;
  return fromLink.trim().replace(/^@/, "").toLowerCase();
}
export type BookStats = { wantToRead: number; currentlyReading: number; finished: number; pagesRead: number };
export type SocialProfile = Person & {
  shows: { stats: LibraryStats; items: FriendItem[] };
  books: { stats: BookStats; items: SharedBook[] };
  /**
   * The keys of what they're watching and reading (titleKey, a book's id), the latest change
   * first: only the order, as when it was is nobody else's business.
   */
  inProgress: string[];
  bothPlanned: TitleSummary[];
  /** A friend's only: what they loved that the user doesn't have, and what both did. */
  theyLoved?: Loved;
  bothLoved?: Loved;
};
/** Titles and books someone loved: their favourites, and what got their thumbs up. */
export type Loved = { titles: TitleSummary[]; books: SharedBook[] };

export function bookStats(items: readonly Pick<BookInput, "shelf" | "pagesRead">[]): BookStats {
  const stats: BookStats = { wantToRead: 0, currentlyReading: 0, finished: 0, pagesRead: 0 };
  for (const book of items) {
    if (book.shelf === "want-to-read") stats.wantToRead++;
    else if (book.shelf === "currently-reading") stats.currentlyReading++;
    else if (book.shelf === "finished") stats.finished++;
    stats.pagesRead += book.pagesRead;
  }
  return stats;
}
