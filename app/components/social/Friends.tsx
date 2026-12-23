"use client";
import { useId, useState } from "react";
import { Avatar } from "@/components/common/Avatar";
import { TrashIcon } from "@/components/common/icons";
import { PersonName } from "@/components/common/PersonName";
import { Button, Notice as NoticeText } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast, useUndo } from "@/components/common/Undo";
import type { Person } from "@/lib/social-types";
import Link from "next/link";
import { AddFriend, requestSentText } from "./AddFriend";
import type { SocialApp } from "./social-data";
import { useFriends, useSendFriends } from "./useFriends";
import { LoadError } from "../shows/TitleGrid";
import styles from "../shows/Shows.module.css";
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
  return { notice, busy, act, add };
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
  const { notice, busy, act } = useFriendActions();
  const requestsId = useId();
  const incoming = state?.incoming ?? [];
  if (!incoming.length && !notice) return null;
  return (
    <div className={`${styles.view} ${social.requests}`}>
      <section className={styles.section} aria-labelledby={requestsId}>
        <h2 id={requestsId}>Friend requests</h2>
        <NoticeLine notice={notice} />
        {incoming.length > 0 && (
          <ul className={styles.people} aria-labelledby={requestsId}>
            {incoming.map((person) => (
              <li key={person.id} className={styles.personRow}>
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
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Your friends, a search to add one, and the requests you sent: the same in every part of Trackers. */
export function Friends({ app }: { app: SocialApp }) {
  const { state, loadError, load } = useFriends();
  const { notice, busy, act, add } = useFriendActions();
  const sentId = useId();
  const friendsId = useId();
  // A friend removed, until their Undo goes (only then is it sent).
  const undo = useUndo();
  const removing = undo.pending?.id;
  return (
    <div className={`${styles.view} ${styles.profile}`}>
      <section className={styles.section} aria-labelledby={friendsId} aria-busy={!state && !loadError}>
        <div className={styles.sectionHeader}>
          <h2 id={friendsId}>Friends</h2>
          {!!state?.friends.length && (
            <span className={styles.count} aria-hidden="true">
              {state.friends.length}
            </span>
          )}
        </div>
        <AddFriend busy={busy} onAdd={add} />
        <NoticeLine notice={notice} />
        {!state ? (
          loadError ? (
            <LoadError message={loadError} onRetry={load} />
          ) : (
            <div className={styles.people}>
              <p role="status" className={ui.srOnly}>
                Loading your friends…
              </p>
              {[1, 2].map((line) => (
                <span key={line} className={`${styles.skeletonLine} ${styles.skeleton}`} />
              ))}
            </div>
          )
        ) : (
          <>
            {state.friends.some((person) => person.id !== removing) ? (
              <ul className={styles.people} aria-label="Your friends">
                {state.friends
                  .filter((person) => person.id !== removing)
                  .map((person) => (
                    <FriendRow
                      key={person.id}
                      person={person}
                      app={app}
                      onRemove={() =>
                        undo.schedule({
                          id: person.id,
                          label: `Removed ${person.name ?? person.username} from your friends`,
                          commit: () =>
                            void act(
                              `/friends/${person.id}`,
                              "DELETE",
                              `Removed ${person.username} from your friends.`,
                            ),
                        })
                      }
                    />
                  ))}
              </ul>
            ) : (
              <p className={styles.empty}>
                No friends yet. Search for one by their name or username to see each other&rsquo;s libraries.
              </p>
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
          </>
        )}
      </section>
      <UndoToast undo={undo} />
    </div>
  );
}
