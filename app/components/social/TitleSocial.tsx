"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { HeartIcon, SendIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/common/icons";
import { IconSwap, successPulse } from "@/components/common/motion";
import { PersonName } from "@/components/common/PersonName";
import { Alert, Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useShelves } from "@/components/books/books-data";
import { useLibrary } from "@/components/shows/library";
import controlStyles from "@/components/trackers/Controls.module.css";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";
import { seenTitle } from "@/components/shows/shows-data";
import type { Book, CatalogBook, Shelf } from "@/lib/book-types";
import { memberName, type Named } from "@/lib/names";
import {
  titleKey,
  type FriendWithTitle,
  type LibraryItem,
  type LibraryStatus,
  type Thumb,
  type TitleSummary,
} from "@/lib/show-types";
import { recommendNoteMax, type FriendWithBook } from "@/lib/social-types";
import { socialRequest } from "./social-data";
import { useFriends } from "./useFriends";
import styles from "./TitleSocial.module.css";

/** What a friend's thumb says, after where they are with it: "liked it". */
export const thumbText = (thumb: Thumb | undefined) =>
  thumb === 1 ? "liked it" : thumb === -1 ? "didn’t like it" : null;

/** The title or book a recommendation is of, as POST /api/social/recommendations takes it. */
type Recommended = Pick<TitleSummary, "type" | "tmdbId"> | ({ type: "book" } & Omit<CatalogBook, "totalPages">);

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** Who to send it to, of your friends, and what to say with it if anything. Only they see it. */
function RecommendForm({ about, onDone }: { about: Recommended; onDone: (sentTo: string | null) => void }) {
  const noteId = useId();
  const { state, loadError, load } = useFriends();
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!state) return loadError ? <Alert onRetry={load}>{loadError}</Alert> : <p role="status">Loading your friends…</p>;
  if (!state.friends.length)
    return <p className={ui.muted}>You have no friends here yet. Add one in Profile, and you can send them this.</p>;
  return (
    <form
      className={styles.form}
      onSubmit={async (event) => {
        event.preventDefault();
        if (!chosen.length) return setError("Choose who to send it to.");
        setBusy(true);
        setError("");
        try {
          await socialRequest("/recommendations", {
            method: "POST",
            body: { ...about, friendIds: chosen, note: note.trim() || null },
          });
          onDone(list.format(state.friends.filter(({ id }) => chosen.includes(id)).map(memberName)));
        } catch (reason) {
          setError((reason as Error).message);
          setBusy(false);
        }
      }}
    >
      <fieldset className={styles.friends} disabled={busy}>
        <legend>Send it to</legend>
        {state.friends.map((friend) => (
          <label key={friend.id}>
            <input
              type="checkbox"
              checked={chosen.includes(friend.id)}
              onChange={(event) =>
                setChosen(event.target.checked ? [...chosen, friend.id] : chosen.filter((id) => id !== friend.id))
              }
            />
            <PersonName person={friend} className={styles.name} />
          </label>
        ))}
      </fieldset>
      <div className={ui.field}>
        <label htmlFor={noteId}>Note (optional)</label>
        <textarea
          id={noteId}
          className={`${ui.input} ${styles.note}`}
          rows={2}
          maxLength={recommendNoteMax}
          value={note}
          disabled={busy}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      {error && <Alert>{error}</Alert>}
      <div className={ui.actions}>
        <Button variant="primary" type="submit" busy={busy}>
          Send
        </Button>
        <Button disabled={busy} onClick={() => onDone(null)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Made one: said with a ring from the button, as its icon fills. */
const celebrate = (made: boolean, button: HTMLElement) => {
  if (made) successPulse(button);
};

/**
 * What is done with a title or a book besides its status, as a row of tiles
 * under it: Favourite (Shows only), your thumb up or down (once you've started
 * it), and recommending it to the friends you pick, whose form opens under them.
 */
function Tiles({
  mine,
  canThumb,
  onChange,
  favourite,
  about,
}: {
  /** Yours, when it is in your library. */
  mine?: { thumb?: Thumb };
  canThumb: boolean;
  onChange: (change: { thumb: Thumb }) => void;
  favourite?: { on: boolean; toggle: () => void };
  /** Null for a book of your own, which isn't in the catalogue your friends could open it in. */
  about: Recommended | null;
}) {
  const [recommending, setRecommending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const thumbs = !!mine && canThumb;
  if (!favourite && !thumbs && !about) return null;
  const thumb = mine?.thumb ?? null;
  const thumbButton = (value: 1 | -1, label: string, Icon: typeof ThumbUpIcon) => (
    <button
      type="button"
      aria-pressed={thumb === value}
      onClick={(event) => {
        celebrate(value === 1 && thumb !== value, event.currentTarget);
        onChange({ thumb: thumb === value ? null : value });
      }}
    >
      <Icon filled={thumb === value} />
      {label}
    </button>
  );
  return (
    <>
      <div className={controlStyles.tiles}>
        {favourite && (
          <button
            type="button"
            className={controlStyles.favourite}
            aria-pressed={favourite.on}
            onClick={(event) => {
              celebrate(!favourite.on, event.currentTarget);
              favourite.toggle();
            }}
          >
            <IconSwap swapKey={favourite.on ? "full" : "empty"}>
              <HeartIcon filled={favourite.on} />
            </IconSwap>
            Favourite
          </button>
        )}
        {thumbs && (
          <>
            {thumbButton(1, "I liked it", ThumbUpIcon)}
            {thumbButton(-1, "Not for me", ThumbDownIcon)}
          </>
        )}
        {about && (
          <button
            type="button"
            aria-expanded={recommending}
            onClick={() => {
              setRecommending(!recommending);
              setSentTo(null);
            }}
          >
            <SendIcon />
            Recommend
          </button>
        )}
      </div>
      {recommending && about && (
        <RecommendForm
          about={about}
          onDone={(to) => {
            setRecommending(false);
            setSentTo(to);
          }}
        />
      )}
      {sentTo && <Notice focus>Sent to {sentTo}.</Notice>}
    </>
  );
}

/** A title's tiles, in its panel (components/shows/TitleDialog). */
export function TitleTiles({
  title: { type, tmdbId },
  item,
}: {
  title: Pick<TitleSummary, "type" | "tmdbId">;
  item: LibraryItem | undefined;
}) {
  const library = useLibrary();
  const ref = { type, tmdbId };
  const entry = item?.library;
  return (
    <Tiles
      mine={entry}
      canThumb={entry?.status !== "planned"}
      onChange={(change) => library.change(ref, change)}
      favourite={
        entry && { on: entry.isFavourite, toggle: () => library.change(ref, { isFavourite: !entry.isFavourite }) }
      }
      about={ref}
    />
  );
}

/** A book's tiles, in its panel (components/books/BookDialog): `book` on your shelves, `catalog` as Open Library has it. */
export function BookTiles({ book, catalog }: { book: Book | undefined; catalog: CatalogBook | undefined }) {
  const { setForFriends } = useShelves();
  const shown = catalog?.catalogId ? catalog : book?.catalogId ? book : null;
  return (
    <Tiles
      mine={book}
      canThumb={book?.shelf !== "want-to-read"}
      onChange={(change) => book && setForFriends(book, change)}
      about={
        shown?.catalogId
          ? {
              type: "book",
              catalogId: shown.catalogId,
              title: shown.title,
              author: shown.author,
              coverId: shown.coverId,
            }
          : null
      }
    />
  );
}

/** What the friend who recommended it said, first thing on its page: it's why you're here. */
const Said = ({ said }: { said: string | undefined }) => (said ? <p className={titlePageStyles.said}>{said}</p> : null);
export const TitleSaid = ({ title }: { title: Pick<TitleSummary, "type" | "tmdbId"> }) => (
  <Said said={seenTitle(titleKey(title))?.message} />
);
export const BookSaid = ({ catalogId }: { catalogId: string | null }) => (
  <Said said={catalogId ? saidOf.get(catalogId) : undefined} />
);

/** Your friends who have it: each one's picture, name (a link to their profile) and how far they are. */
function Friends({
  friends,
  profiles,
}: {
  friends: readonly (Named & { id: string; avatarUrl: string | null; where: string; thumb: Thumb })[];
  profiles: string;
}) {
  const id = useId();
  if (!friends.length) return null;
  return (
    <section aria-labelledby={id}>
      <h3 id={id}>Friends</h3>
      <ul className={styles.have}>
        {friends.map((friend) => (
          <li key={friend.id}>
            <Avatar username={friend.username} name={friend.name} url={friend.avatarUrl} className={styles.avatar} />
            <span>
              <Link href={`${profiles}/${friend.id}`}>
                <PersonName person={friend} />
              </Link>
              <span className={styles.where}>{[friend.where, thumbText(friend.thumb)].filter(Boolean).join(", ")}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const statusWords: Record<LibraryStatus, string> = {
  watching: "Watching",
  completed: "Watched it",
  planned: "Wants to watch it",
  stopped: "Stopped watching",
};
export const FriendsWithTitle = ({ friends }: { friends: readonly FriendWithTitle[] }) => (
  <Friends friends={friends.map((f) => ({ ...f, where: statusWords[f.status] }))} profiles="/shows/profile" />
);

const shelfWords: Record<Shelf, string> = {
  "want-to-read": "Wants to read it",
  "currently-reading": "Reading it",
  finished: "Finished it",
  stopped: "Stopped reading it",
};
/** The same for a book of the catalogue. Nothing while it loads, or can't. */
export function FriendsWithBook({ catalogId }: { catalogId: string }) {
  const { data } = useQuery({
    queryKey: ["social", `/books/${catalogId}`],
    queryFn: ({ signal }) => socialRequest<FriendWithBook[]>(`/books/${catalogId}`, { signal }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  if (!data) return null;
  return <Friends friends={data.map((f) => ({ ...f, where: shelfWords[f.shelf] }))} profiles="/books/profile" />;
}

// What was said of the books recommended, as Discover showed them.
const saidOf = new Map<string, string>();
export const rememberSaid = (catalogId: string, message: string | undefined) => {
  if (message) saidOf.set(catalogId, message);
};
