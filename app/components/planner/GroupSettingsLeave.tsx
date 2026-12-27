"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Card, SettingRow, SettingRows } from "@/components/common/parts";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Confirm, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { contentsText, groupLabel, type Group, type GroupContents } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { loadPlanner } from "@/lib/planner-pages";
import { focusOnce } from "./GroupSettingsPart";
import { plannerRequest } from "./planner-data";
import styles from "./GroupSettingsPage.module.css";

const nameList = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** The question, and what leaving takes away. */
function Question({ group, userId, onStay }: { group: Group; userId: string; onStay: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const contents = useQuery({
    queryKey: ["shared", "leaving", group.id],
    queryFn: ({ signal }) => plannerRequest<GroupContents>(`/spaces/${group.id}/leave`, { signal }),
    // As it is when asked, each time.
    staleTime: 0,
    gcTime: 0,
  });
  const others = group.members.filter((member) => member.id !== userId);
  const label = groupLabel(group, userId);

  async function leave() {
    setLeaving(true);
    setError("");
    try {
      await plannerRequest(`/spaces/${group.id}/leave`, { method: "POST" });
      // On another of their groups, or a new one of their own.
      await loadPlanner("/calendar");
    } catch (error) {
      setError((error as Error).message);
      setLeaving(false);
    }
  }

  if (contents.isPending) return <Spinner label="Looking at what's in the group…" />;
  if (contents.isError)
    return (
      <Alert onRetry={() => void contents.refetch()} onDismiss={onStay}>
        {contents.error.message}
      </Alert>
    );
  const what = contentsText(contents.data);
  return (
    <Card aria-labelledby="leave-heading" className={styles.leaving}>
      <h2 id="leave-heading" className={ui.cardHeading} tabIndex={-1} ref={focusOnce}>
        {others.length ? `Leave ${group.name ?? `the group with ${label}`}?` : "Delete this group?"}
      </h2>
      <Confirm
        confirmLabel={others.length ? "Leave the group" : "Delete"}
        cancelLabel="Stay"
        busy={leaving}
        onConfirm={leave}
        onCancel={onStay}
      >
        {others.length ? (
          <>
            {what
              ? `You lose access to its ${what}, what you added too. They stay with ${nameList.format(others.map(memberName))}.`
              : "There's nothing in it yet."}{" "}
            Calendars you followed by link go with you. You&rsquo;re taken off everything that was for you
            {group.ownerId === userId && `, and ${memberName(others[0])} becomes its owner`}. To come back, you&rsquo;ll
            need a new invite.
          </>
        ) : what ? (
          <>
            You&rsquo;re the only one in it, so this deletes its {what} <strong>for good</strong>. This can&rsquo;t be
            undone. To keep a copy, first get <Link href="/account">Download my data</Link>, in Account.
          </>
        ) : (
          "You're the only one in it, so it's deleted. There's nothing in it."
        )}
      </Confirm>
      {error && <Notice error>{error}</Notice>}
    </Card>
  );
}

/**
 * Leaving the group, last on the page. It always asks first, and says what it takes
 * away: how much is in it, who keeps it, and, for its last member, that it is deleted
 * for good.
 */
export function LeaveGroup({ group, userId }: { group: Group; userId: string }) {
  const alone = group.members.length === 1;
  const [asking, setAsking] = useState(false);
  const place = useRef<HTMLDivElement>(null);
  const stayed = useRef(false);
  useEffect(() => {
    if (asking || !stayed.current) return;
    stayed.current = false;
    place.current?.querySelector("button")?.focus();
  }, [asking]);
  return (
    <div ref={place}>
      {asking ? (
        <Question
          group={group}
          userId={userId}
          onStay={() => {
            stayed.current = true;
            setAsking(false);
          }}
        />
      ) : (
        <SettingRows>
          <SettingRow
            danger
            title={alone ? "Delete this group and what’s in it" : "Leave the group"}
            onClick={() => setAsking(true)}
          />
        </SettingRows>
      )}
    </div>
  );
}
