"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ShareIcon } from "@/components/common/icons";
import { CopiedIcon, useBriefly } from "@/components/common/motion";
import { Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { dateTimeLabel } from "@/lib/calendar";
import type { Group, Invite } from "@/lib/group-types";
import { groupQuery, plannerRequest } from "./planner-data";
import styles from "./InviteLink.module.css";

/** The link that joins a group with an invite code (app/join/[code]). */
const inviteUrl = (code: string) => new URL(`/join/${code}`, window.location.origin).href;

const notCopied = { text: "Couldn't copy the link. Select it and copy it instead.", error: true };

/** Copy, as its icon only, on the right of a link's field; a tick for a moment once copied. */
export function CopyButton({ copied, onClick }: { copied: boolean; onClick: () => void }) {
  return (
    <Button className={styles.copy} aria-label="Copy link" title="Copy link" onClick={onClick}>
      <CopiedIcon copied={copied} />
    </Button>
  );
}

/**
 * Inviting someone: a single-use link, valid for 24 hours, sent with the phone's
 * share sheet (Messages, WhatsApp...) where there is one, and copied otherwise.
 * The code is shown too, for typing on another device. Pressed again, it is the same
 * one, while nobody has joined with it: each one left open is a way in. For a second
 * person there is Make a link for someone else; the first still works. Any member can invite.
 */
export function InviteLink({
  group,
  label = "Share invite link",
  variant = "go",
}: {
  group: { id: string; members: readonly unknown[] };
  label?: string;
  /** "go" where inviting is the page's main thing. */
  variant?: "go" | "soft";
}) {
  const client = useQueryClient();
  const [invite, setInvite] = useState<(Invite & { members: number }) | null>(null);
  const [busy, setBusy] = useState<"share" | "another" | null>(null);
  // Disabled while it's made, the button pressed loses the focus: it gets it back.
  const pressed = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (busy) return;
    if (document.activeElement === document.body) pressed.current?.focus({ preventScroll: true });
    pressed.current = null;
  }, [busy]);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [copied, showCopied] = useBriefly();
  // Someone came (with it, most likely), or left, which ends every invite: it isn't offered any more.
  const latest = useQuery({ ...groupQuery, enabled: false }).data;
  const usable = invite?.members === (latest ?? group).members.length ? invite : null;

  /** The one made before, if it still works: nobody came or left since, and it has an hour or more to go. */
  async function lastMade() {
    if (!usable || Date.parse(usable.expiresAt) - Date.now() < 3_600_000) return null;
    const now = await client.fetchQuery<Group | null>({ ...groupQuery, staleTime: 0 }).catch(() => null);
    return now?.members.length === usable.members ? usable : null;
  }
  async function share(button: HTMLElement, another = false) {
    pressed.current = button;
    setBusy(another ? "another" : "share");
    setNotice(null);
    try {
      const made =
        (another ? null : await lastMade()) ??
        (await plannerRequest<Invite>(`/spaces/${group.id}/invites`, { method: "POST" }));
      const now = client.getQueryData<Group | null>(groupQuery.queryKey) ?? group;
      setInvite({ ...made, members: now.members.length });
      const url = inviteUrl(made.code);
      const text = "Join my group on diogomota.com: our calendar, tasks and recipes";
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title: "Planner", text, url });
          setNotice({ text: "Invite sent. It’s for one person, for 24 hours." });
        } catch (error) {
          // Closing the share sheet isn't an error: the link is there to copy.
          if ((error as Error).name !== "AbortError")
            setNotice({ text: "Couldn't open sharing. The link is below to copy.", error: true });
        }
      } else {
        try {
          await navigator.clipboard.writeText(url);
          setNotice({
            text: another
              ? "Another link copied. The one before still works."
              : "Link copied. It’s for one person, for 24 hours.",
          });
        } catch {
          // The link is made, and below to copy: not the browser's own words for it.
          setNotice(notCopied);
        }
      }
    } catch (error) {
      setNotice({ text: (error as Error).message || "Could not make an invite. Try again.", error: true });
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    if (!invite) return;
    try {
      await navigator.clipboard.writeText(inviteUrl(invite.code));
      setNotice({ text: "Link copied." });
      showCopied();
    } catch {
      setNotice(notCopied);
    }
  }

  return (
    <div className={styles.invite}>
      <Button
        variant={variant}
        className={styles.share}
        busy={busy === "share"}
        disabled={!!busy}
        onClick={(event) => share(event.currentTarget)}
      >
        <ShareIcon />
        {label}
      </Button>
      {notice && <Notice error={notice.error}>{notice.text}</Notice>}
      {usable && (
        <div className={styles.made}>
          <div className={ui.field}>
            <label htmlFor="invite-url">Invite link</label>
            <div className={styles.linkRow}>
              <input
                id="invite-url"
                className={ui.input}
                readOnly
                value={inviteUrl(usable.code)}
                onFocus={(e) => e.target.select()}
              />
              <CopyButton copied={copied} onClick={copy} />
            </div>
          </div>
          <p>
            Or the code{" "}
            <strong className={styles.code}>
              <span>{usable.code.slice(0, 4)}</span>
              <span>{usable.code.slice(4)}</span>
            </strong>
          </p>
          <p>
            To type it instead: Planner&rsquo;s gear, Your groups, Join with a code. Until{" "}
            <time dateTime={usable.expiresAt}>{dateTimeLabel(usable.expiresAt)}</time>.
          </p>
          <Button
            variant="quiet"
            className={styles.another}
            busy={busy === "another"}
            disabled={!!busy}
            onClick={(event) => share(event.currentTarget, true)}
          >
            Make a link for someone else
          </Button>
        </div>
      )}
    </div>
  );
}
