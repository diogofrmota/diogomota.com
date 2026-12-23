"use client";
import { useId, useState } from "react";
import { CopyIcon } from "@/components/common/icons";
import { Button, Notice } from "@/components/common/ui";
import { usernameError, usernameHint } from "@/lib/account-rules";
import { friendLink, usernameOf, type FriendsState } from "@/lib/social-types";
import styles from "./Friends.module.css";

/** What to say once a friend request was sent, from the friends after it. */
export function requestSentText(next: FriendsState, username: string): string {
  const name = usernameOf(username);
  // They had already sent the user a request: now accepted.
  return next.friends.some((friend) => friend.username === name)
    ? `${name} had already sent you a request: you're now friends.`
    : `Friend request sent to ${name}.`;
}

/** Your own link, to send someone: it opens on asking you to be friends (/friends/username). */
function CopyMyLink({ username }: { username: string }) {
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  return (
    <>
      <Button
        className={styles.copyLink}
        onClick={async () => {
          const link = `${window.location.origin}${friendLink(username)}`;
          try {
            await navigator.clipboard.writeText(link);
            setNotice({ text: "Link copied. Whoever opens it can ask to be your friend." });
          } catch {
            setNotice({ text: `Couldn't copy it. Your link is ${link}`, error: true });
          }
        }}
      >
        <CopyIcon />
        Copy my link
      </Button>
      {notice && (
        <Notice error={notice.error} className={styles.notice}>
          {notice.text}
        </Notice>
      )}
    </>
  );
}

/**
 * Add a friend: by their exact username, or the link they gave, pasted. There is
 * no list to search: people are found by who knows their username. `onAdd` sends
 * the request, and says whether it went (the field empties). Under it, your own
 * link to give.
 */
export function AddFriend({
  busy,
  username,
  onAdd,
}: {
  busy: boolean;
  username: string;
  onAdd: (username: string) => Promise<boolean>;
}) {
  const inputId = useId();
  const hintId = useId();
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState("");
  return (
    <div className={styles.addFriend}>
      <form
        className={styles.addFriendForm}
        onSubmit={async (event) => {
          event.preventDefault();
          const to = usernameOf(value);
          if (!to) return setWrong("Enter a username.");
          if (usernameError(to)) return setWrong(`Usernames have ${usernameHint}`);
          if (await onAdd(to)) setValue("");
        }}
      >
        <label htmlFor={inputId} className={styles.addFriendLabel}>
          Add a friend
        </label>
        <div className={styles.addFriendRow}>
          <input
            id={inputId}
            value={value}
            placeholder="Their username or link"
            maxLength={200}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            aria-invalid={!!wrong || undefined}
            aria-describedby={hintId}
            onChange={(event) => {
              setValue(event.target.value);
              setWrong("");
            }}
          />
          <Button variant="primary" type="submit" disabled={busy}>
            Send request
          </Button>
        </div>
        <p id={hintId} role={wrong ? "alert" : undefined} className={wrong ? styles.checkMissing : styles.check}>
          {wrong || "Type it exactly, or ask them for their link."}
        </p>
      </form>
      <CopyMyLink username={username} />
    </div>
  );
}
