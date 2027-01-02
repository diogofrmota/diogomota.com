import type { BookInput } from "./book-types";
import type { LibraryStatus } from "./show-types";

// The order of a library in Trackers: of its titles and its books, here and on the server.

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
/** In the order of the alphabet, whatever the case and accents, with "2" before "10". */
export const byText = (a: string, b: string) => collator.compare(a, b);

/**
 * `items`, which come with the latest change first, as the user sorts them: what is in
 * progress stays in that order, as it is what one comes back to, and goes first;
 * `sorted` is for the rest.
 */
export const sortedLibrary = <Item>(
  items: readonly Item[],
  inProgress: (item: Item) => boolean,
  sorted: (rest: readonly Item[]) => readonly Item[],
): readonly Item[] => [...items.filter(inProgress), ...sorted(items.filter((item) => !inProgress(item)))];

/**
 * Whether a change to a title makes it the last one changed. Of one being watched, only
 * where the user is with it does (an episode, another status): not a thumb, a favourite,
 * or hiding it, which aren't a reason to have it first in Watching.
 */
export const movesTitle = (was: LibraryStatus, change: { status?: unknown; currentSeason?: unknown }) =>
  was !== "watching" || change.status !== undefined || change.currentSeason !== undefined;

type Place = Pick<BookInput, "shelf" | "pagesRead"> & Partial<Pick<BookInput, "percentRead">>;
/** The same of a book, from what it was: of one being read, its pages (or percentage) and its shelf, not its details. */
export const movesBook = (was: Place, is: Place) =>
  was.shelf !== "currently-reading" ||
  was.shelf !== is.shelf ||
  was.pagesRead !== is.pagesRead ||
  (was.percentRead ?? null) !== (is.percentRead ?? null);

/** `items` in the order of `keys`; one that isn't among them goes last. */
export function inOrderOf<Item>(keys: readonly string[], items: readonly Item[], keyOf: (item: Item) => string) {
  const place = new Map(keys.map((key, i) => [key, i]));
  const placeOf = (item: Item) => place.get(keyOf(item)) ?? keys.length;
  return [...items].sort((a, b) => placeOf(a) - placeOf(b));
}
