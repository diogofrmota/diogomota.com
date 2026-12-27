"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CloseIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import type { Group } from "@/lib/group-types";
import { InviteLink } from "./InviteLink";
import styles from "./InvitePrompt.module.css";

// Inviting someone, dismissed (Not now) on this device, for this group: kept
// in localStorage, and in memory where that can't be written. The server can't
// know, so the page comes without it and it shows once hydrated: one dismissed
// for days doesn't flash on every load.
const inviteKey = (groupId: string) => `shared-invite-dismissed:${groupId}`;
const dismissedHere = new Set<string>();
const inviteListeners = new Set<() => void>();
function subscribeInvite(onChange: () => void) {
  inviteListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    inviteListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function inviteDismissed(groupId: string) {
  if (dismissedHere.has(groupId)) return true;
  try {
    return localStorage.getItem(inviteKey(groupId)) === "1";
  } catch {
    return false;
  }
}
function dismissInvite(groupId: string) {
  dismissedHere.add(groupId);
  try {
    localStorage.setItem(inviteKey(groupId), "1");
  } catch {}
  for (const listener of inviteListeners) listener();
}
function useInviteDismissed(groupId: string): boolean {
  return useSyncExternalStore(
    subscribeInvite,
    () => inviteDismissed(groupId),
    () => true,
  );
}

/**
 * Planner opens on a calendar of one's own: sharing it is the next step, once there is something
 * in it (`used`). Before, only a line for someone who came with a code.
 */
export function InvitePrompt({ group, used }: { group: Group; used: boolean }) {
  const hidden = useInviteDismissed(group.id);
  if (group.members.length > 1 || hidden) return null;
  if (!used)
    return (
      <p className={styles.code}>
        Got an invite code? <Link href="/planner/settings?open=join">Join with it</Link>
      </p>
    );
  return (
    <section className={styles.invitePrompt} aria-labelledby="invite-prompt">
      <div className={styles.inviteText}>
        <h2 id="invite-prompt">Share this calendar</h2>
        <p className={ui.muted}>
          Invite your partner, family or flatmates to your calendar, tasks and recipes. Each person needs their own
          link.
        </p>
      </div>
      <div className={styles.inviteShare}>
        <InviteLink group={group} variant="soft" />
      </div>
      <button type="button" className={styles.close} aria-label="Not now" onClick={() => dismissInvite(group.id)}>
        <CloseIcon />
      </button>
    </section>
  );
}
