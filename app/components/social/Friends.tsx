"use client";
import { useId, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { TrashIcon } from "@/components/common/icons";
import { PersonName } from "@/components/common/PersonName";
import { Button, Confirm, Notice as NoticeText } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast, useUndo } from "@/components/common/Undo";
import { usernameOf, type Person } from "@/lib/social-types";
import Link from "next/link";
import { AddFriend, requestSentText } from "./AddFriend";
import type { SocialApp } from "./social-data";
import { useFriends, useSendFriends } from "./useFriends";
import { LoadError } from "../shows/TitleGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import viewStyles from "@/components/trackers/View.module.css";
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
  const act = (path: string, method: "POST" | "DELETE", done: string) =>
    run(true, async () => {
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

function FriendRow({ person, app, onRemove }: { person: Person; app: SocialApp; onRemove: () => void }) {
  return (
    <li>
      <div className={styles.personRow}>
        {/* The whole row opens their profile; "Check profile" on its right says so. */}
        <Link className={styles.personLink} href={`/${app}/profile/${person.id}`}>
          <Avatar username={person.username} name={person.name} url={person.avatarUrl} className={styles.avatar} />
          <PersonName person={person} className={styles.personName} />{" "}
          <span className={styles.checkProfile}>Check profile</span>
        </Link>
        <button type="button" className={styles.removeIcon} aria-label={`Remove ${person.username}`} onClick={onRemove}>
          <TrashIcon />
        </button>
      </div>
    </li>
  );
}

/**
 * The friend requests waiting for an answer, at the top of your profile (its
 * tab counts them): nothing when there are none, but for what the last answer did.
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
    <div className={`${viewStyles.view} ${social.requests}`}>
      <section className={viewStyles.section} aria-labelledby={requestsId}>
        <h2 id={requestsId}>Friend requests</h2>
        <NoticeLine notice={notice} />
        {incoming.length > 0 && (
          <ul className={styles.people} aria-labelledby={requestsId}>
            {incoming.map((person) => (
              <li key={person.id} className={`${styles.personRow} ${styles.request}`}>
                <Avatar
                  username={person.username}
                  name={person.name}
                  url={person.avatarUrl}
                  className={styles.avatar}
                />
                <PersonName person={person} className={styles.personName} />
                <span className={styles.personActions}>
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
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Decline ${person.username}`}
                    onClick={() =>
                      act(`/friends/${person.id}/decline`, "POST", `Declined ${person.username}'s friend request.`)
                    }
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Block ${person.username}`}
                    aria-expanded={blocking === person.id}
                    onClick={() => setBlocking(blocking === person.id ? null : person.id)}
                  >
                    Block
                  </button>
                </span>
                {blocking === person.id && (
                  <Confirm
                    className={styles.confirmBlock}
                    confirmLabel="Block"
                    busy={busy}
                    onCancel={() => setBlocking(null)}
                    onConfirm={() => void block(person.username).then(() => setBlocking(null))}
                  >
                    {blockText(person.username)}
                  </Confirm>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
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
        <Button variant="remove" onClick={() => setAsking(true)}>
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
                <Avatar
                  username={person.username}
                  name={person.name}
                  url={person.avatarUrl}
                  className={styles.avatar}
                />
                <PersonName person={person} className={styles.personName} />
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Unblock ${person.username}`}
                  onClick={() => act(`/blocks/${person.id}`, "DELETE", `Unblocked ${person.username}.`)}
                >
                  Unblock
                </button>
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
          <label htmlFor={inputId} className={styles.addFriendLabel}>
            Block someone
          </label>
          <div className={styles.addFriendRow}>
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

/** Your friends, adding one, the requests you sent and who you blocked: the same in every part of Trackers. */
export function Friends({ app, username }: { app: SocialApp; username: string }) {
  const { state, loadError, load } = useFriends();
  const { notice, busy, act, add } = useFriendActions();
  const sentId = useId();
  const [all, setAll] = useState(false);
  const friendsId = useId();
  // A friend removed, until their Undo goes (only then is it sent).
  const undo = useUndo();
  // The ones on their way out stay hidden, so they aren't back for a moment as it's sent.
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const friends = state?.friends.filter((person) => person.id !== undo.pending?.id && !removed.includes(person.id));
  return (
    <div className={`${viewStyles.view} ${styles.profile}`}>
      <section className={viewStyles.section} aria-labelledby={friendsId} aria-busy={!state && !loadError}>
        <div className={viewStyles.sectionHeader}>
          <h2 id={friendsId}>Friends</h2>
          {!!friends?.length && (
            <span className={viewStyles.count} aria-hidden="true">
              {friends.length}
            </span>
          )}
        </div>
        <AddFriend busy={busy} username={username} onAdd={add} />
        <NoticeLine notice={notice} />
        {!state || !friends ? (
          loadError ? (
            <LoadError message={loadError} onRetry={load} />
          ) : (
            <div className={styles.people}>
              <p role="status" className={ui.srOnly}>
                Loading your friends…
              </p>
              {[1, 2].map((line) => (
                <span key={line} className={`${cardStyles.skeletonLine} ${cardStyles.skeleton}`} />
              ))}
            </div>
          )
        ) : (
          <>
            {friends.length > 0 ? (
              <ul className={styles.people} aria-label="Your friends">
                {(all ? friends : friends.slice(0, friendsShown)).map((person) => (
                  <FriendRow
                    key={person.id}
                    person={person}
                    app={app}
                    onRemove={() =>
                      undo.schedule({
                        id: person.id,
                        label: `Removed ${person.name ?? person.username} from your friends`,
                        commit: () => {
                          setRemoved((ids) => [...ids, person.id]);
                          void act(
                            `/friends/${person.id}`,
                            "DELETE",
                            `Removed ${person.username} from your friends.`,
                          ).then(() => setRemoved((ids) => ids.filter((id) => id !== person.id)));
                        },
                      })
                    }
                  />
                ))}
              </ul>
            ) : (
              <p className={viewStyles.empty}>
                No friends yet. Add one by their username, or send them your link, to see each other&rsquo;s libraries.
              </p>
            )}
            {!all && friends.length > friendsShown && (
              <button type="button" className={styles.showAll} onClick={() => setAll(true)}>
                Show all {friends.length} friends
              </button>
            )}
            {state.outgoing.length > 0 && (
              <>
                <h3 id={sentId} className={styles.subheading}>
                  Sent requests
                </h3>
                <ul className={styles.people} aria-labelledby={sentId}>
                  {state.outgoing.map((person) => (
                    <li key={person.id} className={styles.personRow}>
                      <Avatar
                        username={person.username}
                        name={person.name}
                        url={person.avatarUrl}
                        className={styles.avatar}
                      />
                      <PersonName person={person} className={styles.personName} />
                      <button
                        type="button"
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
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <BlockedPeople blocked={state.blocked} />
          </>
        )}
      </section>
      <UndoToast undo={undo} />
    </div>
  );
}
