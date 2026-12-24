"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { ChevronRightIcon, UsersIcon } from "@/components/common/icons";
import { Button, Confirm, Notice as NoticeText } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast, useUndo } from "@/components/common/Undo";
import type { ActivityItem } from "@/lib/activity-types";
import { memberName } from "@/lib/names";
import { usernameOf, type Person } from "@/lib/social-types";
import Link from "next/link";
import { AddFriend, requestSentText } from "./AddFriend";
import { useSocialData, type SocialApp } from "./social-data";
import { useFriends, useSendFriends } from "./useFriends";
import { LoadError } from "../shows/TitleGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import styles from "./Friends.module.css";
import social from "./Social.module.css";

// What the last friend action did, or why it was refused, shown in the section
// it was made in. Focus moves to it when the button pressed went away with its row.
type Notice = { text: string; error?: boolean; focus?: boolean };

/** One section's friend actions: whether one is being sent, and the last one's notice. */
function useFriendActions() {
  const send = useSendFriends();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  // Runs a friend action; `job` returns what to say once it's done.
  async function run(focus: boolean, job: () => Promise<string>): Promise<boolean> {
    setBusy(true);
    setNotice(null);
    try {
      setNotice({ text: await job(), focus });
      return true;
    } catch (err) {
      setNotice({ text: (err as Error).message, error: true });
      return false;
    } finally {
      setBusy(false);
    }
  }
  const act = (path: string, method: "POST" | "DELETE", done: string, focus = true) =>
    run(focus, async () => {
      await send(path, method, method === "POST" ? {} : undefined);
      return done;
    });
  const add = (username: string) =>
    run(false, async () => requestSentText(await send("/friends", "POST", { username }), username));
  const block = (username: string) =>
    run(true, async () => {
      await send("/blocks", "POST", { username });
      return `Blocked ${username}.`;
    });
  return { notice, busy, act, add, block };
}

function NoticeLine({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <NoticeText error={notice.error} focus={notice.focus} className={styles.notice}>
      {notice.text}
    </NoticeText>
  );
}

/** Someone in a list: their picture, their name, and under it their username and `more`. */
function PersonLine({ person, more }: { person: Person; more?: string }) {
  return (
    <>
      <Avatar username={person.username} name={person.name} url={person.avatarUrl} className={styles.avatar} />
      <span className={styles.who}>
        <strong>{person.name ?? `@${person.username}`}</strong>
        {person.name && <span> @{person.username}</span>}
        {more && <span> {more}</span>}
      </span>
    </>
  );
}

/** A friend: the whole row opens their profile. While the list is edited, Remove is at its end. */
function FriendRow({
  person,
  app,
  latest,
  editing,
  onRemove,
}: {
  person: Person;
  app: SocialApp;
  latest?: string;
  editing: boolean;
  onRemove: () => void;
}) {
  return (
    <li className={styles.personRow} data-friend={person.id}>
      <Link className={styles.personLink} href={`/${app}/profile/${person.id}`}>
        <PersonLine person={person} more={latest} />
        {!editing && <ChevronRightIcon />}
      </Link>
      {editing && (
        <Button className={styles.remove} aria-label={`Remove ${person.username}`} onClick={onRemove}>
          Remove
        </Button>
      )}
    </li>
  );
}

/**
 * What each friend started last, by their id: "Started Harbor Lights". From the
 * activity the profile shows anyway (the same request), so a friend with none
 * lately has none here.
 */
function useLatest(): ReadonlyMap<string, string> {
  const { data } = useSocialData<ActivityItem[]>("/activity");
  const latest = new Map<string, string>();
  for (const { kind, person, title, data: about } of data ?? []) {
    if (kind !== "watching" && kind !== "book-reading") continue;
    const name = title?.title ?? ("title" in about ? about.title : null);
    if (name && !latest.has(person.id)) latest.set(person.id, `Started ${name}`);
  }
  return latest;
}

/**
 * The friend requests waiting for an answer, under your numbers (Profile's tab
 * counts them): nothing when there are none, but for what the last answer did.
 */
export function FriendRequests() {
  const { state } = useFriends();
  const { notice, busy, act, block } = useFriendActions();
  const requestsId = useId();
  // Whose block is being asked about.
  const [blocking, setBlocking] = useState<string | null>(null);
  const incoming = state?.incoming ?? [];
  if (!incoming.length && !notice) return null;
  return (
    <section className={`${social.requests} ${styles.requests}`} aria-labelledby={requestsId}>
      <h2 id={requestsId}>Friend requests</h2>
      <NoticeLine notice={notice} />
      {incoming.length > 0 && (
        <ul aria-labelledby={requestsId}>
          {incoming.map((person) => (
            <li key={person.id}>
              <div className={styles.personRow}>
                <PersonLine person={person} />
              </div>
              {blocking === person.id ? (
                <Confirm
                  confirmLabel="Block"
                  busy={busy}
                  onCancel={() => setBlocking(null)}
                  onConfirm={() => void block(person.username).then(() => setBlocking(null))}
                >
                  {blockText(person.username)}
                </Confirm>
              ) : (
                <div className={styles.answers}>
                  <Button
                    variant="primary"
                    disabled={busy}
                    aria-label={`Accept ${person.username}`}
                    onClick={() =>
                      act(`/friends/${person.id}/accept`, "POST", `You and ${person.username} are now friends.`)
                    }
                  >
                    Accept
                  </Button>
                  <Button
                    disabled={busy}
                    aria-label={`Decline ${person.username}`}
                    onClick={() =>
                      act(`/friends/${person.id}/decline`, "POST", `Declined ${person.username}'s friend request.`)
                    }
                  >
                    Decline
                  </Button>
                  <Button
                    variant="quiet"
                    disabled={busy}
                    aria-label={`Block ${person.username}`}
                    onClick={() => setBlocking(person.id)}
                  >
                    Block
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** What blocking does, before it is done. */
const blockText = (username: string) =>
  `Block ${username}? You won't be friends, and neither of you can find the other or see what they watch and read. They aren't told. A Planner group you are both in stays as it is.`;

/** Under a friend's profile: blocking them, then back to your own. */
export function BlockFriend({ person, onBlocked }: { person: Person; onBlocked: () => void }) {
  const [asking, setAsking] = useState(false);
  const { notice, busy, block } = useFriendActions();
  return (
    <div className={styles.blockFriend}>
      {asking ? (
        <Confirm
          confirmLabel="Block"
          busy={busy}
          onCancel={() => setAsking(false)}
          onConfirm={() => void block(person.username).then((done) => done && onBlocked())}
        >
          {blockText(person.username)}
        </Confirm>
      ) : (
        <Button variant="quiet" className={styles.blockButton} onClick={() => setAsking(true)}>
          Block {person.username}
        </Button>
      )}
      {notice?.error && <NoticeLine notice={notice} />}
    </div>
  );
}

/** Who you blocked, with Unblock, and blocking someone by their username. */
function BlockedPeople({ blocked }: { blocked: readonly Person[] }) {
  const inputId = useId();
  const { notice, busy, act, block } = useFriendActions();
  const [value, setValue] = useState("");
  return (
    <details className={styles.blocked}>
      <summary>Blocked people{blocked.length > 0 && ` (${blocked.length})`}</summary>
      <div>
        <p className={ui.muted}>
          Someone you block can&rsquo;t find you, ask to be your friend, or see what you watch and read. They
          aren&rsquo;t told. A Planner group you are both in stays as it is.
        </p>
        <NoticeLine notice={notice} />
        {blocked.length > 0 && (
          <ul className={styles.people} aria-label="Blocked people">
            {blocked.map((person) => (
              <li key={person.id} className={styles.personRow}>
                <PersonLine person={person} />
                <Button
                  disabled={busy}
                  aria-label={`Unblock ${person.username}`}
                  onClick={() => act(`/blocks/${person.id}`, "DELETE", `Unblocked ${person.username}.`)}
                >
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (await block(usernameOf(value))) setValue("");
          }}
        >
          <label htmlFor={inputId} className={styles.label}>
            Block someone
          </label>
          <div className={styles.fieldRow}>
            <input
              id={inputId}
              value={value}
              placeholder="Their username"
              maxLength={200}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(event) => setValue(event.target.value)}
            />
            <Button type="submit" disabled={busy || !value.trim()}>
              Block
            </Button>
          </div>
        </form>
      </div>
    </details>
  );
}

/** How many friends show before Show all, so what is under them stays near. */
const friendsShown = 6;

/** The heading of Friends: where the header's button goes (ProfileHeader). */
export const friendsHeadingId = "friends-heading";

/** Your friends, adding one, the requests you sent and who you blocked: the same in every part of Trackers. */
export function Friends({ app, username }: { app: SocialApp; username: string }) {
  const { state, loadError, offline, load } = useFriends();
  const { notice, busy, act, add } = useFriendActions();
  const latest = useLatest();
  const sentId = useId();
  const [all, setAll] = useState(false);
  // Whether each row has its Remove.
  const [editing, setEditing] = useState(false);
  // A friend removed, until their Undo goes (only then is it sent).
  const undo = useUndo();
  // The ones on their way out stay hidden, so they aren't back for a moment as it's sent.
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const friends = state?.friends.filter((person) => person.id !== undo.pending?.id && !removed.includes(person.id));
  const list = useRef<HTMLUListElement>(null);
  /** The focus on a friend's row: its Remove, or its link. */
  const focusOn = (id: string) => {
    const row = list.current?.querySelector(`[data-friend="${id}"]`);
    (row?.querySelector("button") ?? row?.querySelector("a"))?.focus();
  };
  // Undone, the friend is back, and has the focus if it went with the message's Undo.
  const pending = undo.pending?.id;
  const waited = useRef<string>(undefined);
  useEffect(() => {
    const before = waited.current;
    waited.current = pending;
    if (!before || pending) return;
    const focused = document.activeElement;
    if (!focused || focused === document.body || focused.closest("[role=status]")) focusOn(before);
  }, [pending]);
  const remove = (person: Person) => {
    // The row goes, and its button with it: to the next friend, else the one before, else the heading.
    const at = friends?.indexOf(person) ?? -1;
    const next = friends?.[at + 1] ?? friends?.[at - 1];
    if (next && list.current?.querySelector(`[data-friend="${next.id}"]`)) focusOn(next.id);
    else document.getElementById(friendsHeadingId)?.focus();
    undo.schedule({
      id: person.id,
      label: `Removed ${memberName(person)} from your friends`,
      commit: () => {
        setRemoved((ids) => [...ids, person.id]);
        // Long after it was pressed: the focus stays where it is by then.
        void act(`/friends/${person.id}`, "DELETE", `Removed ${person.username} from your friends.`, false).then(() =>
          setRemoved((ids) => ids.filter((id) => id !== person.id)),
        );
      },
    });
  };
  return (
    <div>
      <section className={styles.friends} aria-labelledby={friendsHeadingId} aria-busy={!state && !loadError}>
        <div className={styles.heading}>
          <h2 id={friendsHeadingId} tabIndex={-1}>
            Friends
          </h2>
          {!!friends?.length && (
            <>
              <span className={styles.count} aria-hidden="true">
                {friends.length}
              </span>
              <Button
                variant="quiet"
                className={styles.edit}
                aria-label={editing ? "Done editing friends" : "Edit friends"}
                onClick={() => setEditing(!editing)}
              >
                {editing ? "Done" : "Edit"}
              </Button>
            </>
          )}
        </div>
        {!state || !friends ? (
          loadError ? (
            <LoadError message={loadError} onRetry={load} />
          ) : offline ? (
            <p className={ui.muted}>You&rsquo;re offline. Your friends load once you&rsquo;re connected.</p>
          ) : (
            <div className={styles.people}>
              <p role="status" className={ui.srOnly}>
                Loading your friends…
              </p>
              {[1, 2].map((line) => (
                <div key={line} className={`${styles.personRow} ${styles.loading}`} aria-hidden="true">
                  <span className={cardStyles.skeleton} />
                  <span className={cardStyles.skeleton} />
                </div>
              ))}
            </div>
          )
        ) : friends.length > 0 ? (
          <>
            <ul ref={list} className={styles.people} aria-label="Your friends">
              {(all ? friends : friends.slice(0, friendsShown)).map((person) => (
                <FriendRow
                  key={person.id}
                  person={person}
                  app={app}
                  latest={latest.get(person.id)}
                  editing={editing}
                  onRemove={() => remove(person)}
                />
              ))}
            </ul>
            {!all && friends.length > friendsShown && (
              <Button onClick={() => setAll(true)}>Show all {friends.length} friends</Button>
            )}
          </>
        ) : (
          <div className={styles.none}>
            <UsersIcon />
            <p>
              No friends yet. Send someone your link, or add them by their username, to see each other&rsquo;s
              libraries.
            </p>
          </div>
        )}
        <NoticeLine notice={notice} />
        <AddFriend busy={busy} username={username} onAdd={add} />
        {state && state.outgoing.length > 0 && (
          <div>
            <h3 id={sentId} className={styles.subheading}>
              Sent requests
            </h3>
            <ul className={styles.people} aria-labelledby={sentId}>
              {state.outgoing.map((person) => (
                <li key={person.id} className={styles.personRow}>
                  <PersonLine person={person} />
                  <Button
                    disabled={busy}
                    aria-label={`Cancel request to ${person.username}`}
                    onClick={() =>
                      act(
                        `/friends/${person.id}/cancel`,
                        "POST",
                        `Cancelled your friend request to ${person.username}.`,
                      )
                    }
                  >
                    Cancel
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {state && <BlockedPeople blocked={state.blocked} />}
      </section>
      <UndoToast undo={undo} />
    </div>
  );
}
