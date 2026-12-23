"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { EyeOffIcon, SendIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/common/icons";
import { PersonName } from "@/components/common/PersonName";
import { Alert, Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useShelves } from "@/components/books/books-data";
import { useLibrary } from "@/components/shows/library";
import { seenTitle } from "@/components/shows/shows-data";
import type { Book, CatalogBook, Shelf } from "@/lib/book-types";
import { memberName } from "@/lib/names";
import { titleKey, type LibraryItem, type Thumb, type TitleSummary } from "@/lib/show-types";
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

/**
 * You and your friends, about a title or a book: what the one who recommended it
 * said, your thumb up or down (once you've started it), hiding it from them, and
 * recommending it to the ones you pick.
 */
function Social({
  mine,
  canThumb,
  onChange,
  about,
  said,
}: {
  /** Yours, when it is in your library. */
  mine?: { thumb?: Thumb; hidden?: boolean };
  canThumb: boolean;
  onChange: (change: { thumb?: Thumb; hidden?: boolean }) => void;
  /** Null for a book of your own, which isn't in the catalogue your friends could open it in. */
  about: Recommended | null;
  said?: string;
}) {
  const headingId = useId();
  const [recommending, setRecommending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  if (!mine && !about) return null;
  const thumb = mine?.thumb ?? null;
  const thumbButton = (value: 1 | -1, label: string, Icon: typeof ThumbUpIcon) => (
    <button
      type="button"
      aria-pressed={thumb === value}
      onClick={() => onChange({ thumb: thumb === value ? null : value })}
    >
      <Icon filled={thumb === value} />
      {label}
    </button>
  );
  return (
    <section className={styles.social} aria-labelledby={headingId}>
      <h3 id={headingId}>Sharing</h3>
      {said && <p className={styles.said}>{said}</p>}
      <div className={styles.actions}>
        {mine && canThumb && (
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
        {mine && (
          <button type="button" aria-pressed={!!mine.hidden} onClick={() => onChange({ hidden: !mine.hidden })}>
            <EyeOffIcon />
            Hide from friends
          </button>
        )}
      </div>
      {mine?.hidden && (
        <p className={ui.muted}>
          Friends don&rsquo;t see that you have it: not on your profile, in its numbers, or in their activity.
        </p>
      )}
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
    </section>
  );
}

/** Social's part of a title's panel (components/shows/TitleDialog). */
export function TitleSocial({
  title: { type, tmdbId },
  item,
}: {
  title: Pick<TitleSummary, "type" | "tmdbId">;
  item: LibraryItem | undefined;
}) {
  const library = useLibrary();
  const ref = { type, tmdbId };
  return (
    <Social
      mine={item?.library}
      canThumb={item?.library.status !== "planned"}
      onChange={(change) => library.change(ref, change)}
      about={ref}
      said={seenTitle(titleKey(ref))?.message}
    />
  );
}

const shelfWords: Record<Shelf, string> = {
  "want-to-read": "Wants to read it",
  "currently-reading": "Reading it",
  finished: "Finished it",
  stopped: "Stopped reading it",
};

/** Your friends who have a book of the catalogue, and how far they are. Nothing while it loads, or can't. */
function FriendsWithBook({ catalogId }: { catalogId: string }) {
  const id = useId();
  const { data } = useQuery({
    queryKey: ["social", `/books/${catalogId}`],
    queryFn: ({ signal }) => socialRequest<FriendWithBook[]>(`/books/${catalogId}`, { signal }),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  if (!data?.length) return null;
  return (
    <section className={styles.social} aria-labelledby={id}>
      <h3 id={id}>Friends</h3>
      <ul className={styles.have}>
        {data.map((friend) => (
          <li key={friend.id}>
            <Avatar username={friend.username} name={friend.name} url={friend.avatarUrl} className={styles.avatar} />
            <span>
              <Link href={`/books/profile/${friend.id}`}>
                <PersonName person={friend} />
              </Link>
              <span className={styles.where}>
                {[shelfWords[friend.shelf], thumbText(friend.thumb)].filter(Boolean).join(", ")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Social's part of a book's panel (components/books/BookDialog): `book` on your shelves, `catalog` as Open Library has it. */
export function BookSocial({ book, catalog }: { book: Book | undefined; catalog: CatalogBook | undefined }) {
  const { setForFriends } = useShelves();
  const shown = catalog?.catalogId ? catalog : book?.catalogId ? book : null;
  const catalogId = shown?.catalogId ?? null;
  return (
    <>
      {catalogId && <FriendsWithBook catalogId={catalogId} />}
      <Social
        mine={book}
        canThumb={book?.shelf !== "want-to-read"}
        onChange={(change) => book && setForFriends(book, change)}
        about={
          shown && catalogId
            ? { type: "book", catalogId, title: shown.title, author: shown.author, coverId: shown.coverId }
            : null
        }
        said={catalogId ? saidOf.get(catalogId) : undefined}
      />
    </>
  );
}

// What was said of the books recommended, as Discover showed them.
const saidOf = new Map<string, string>();
export const rememberSaid = (catalogId: string, message: string | undefined) => {
  if (message) saidOf.set(catalogId, message);
};
