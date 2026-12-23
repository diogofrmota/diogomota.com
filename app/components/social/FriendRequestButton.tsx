"use client";
import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import type { FriendsState } from "@/lib/social-types";
import { requestSentText } from "./AddFriend";
import { socialRequest } from "./social-data";

/** On someone's link (/friends/username): asks them to be friends, or accepts what they asked. */
export function FriendRequestButton({ username, incoming }: { username: string; incoming: boolean }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  if (done)
    return (
      <>
        <Notice focus>{done}</Notice>
        <Link href="/shows/profile" className={ui.button}>
          Open your profile
        </Link>
      </>
    );
  return (
    <>
      <Button
        variant="primary"
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const next = await socialRequest<FriendsState>("/friends", { method: "POST", body: { username } });
            setDone(incoming ? `You and ${username} are now friends.` : requestSentText(next, username));
          } catch (reason) {
            setError((reason as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {incoming ? "Accept friend request" : "Send friend request"}
      </Button>
      {error && <Alert>{error}</Alert>}
    </>
  );
}
