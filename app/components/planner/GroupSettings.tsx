"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { ActivityFeed } from "@/components/common/ActivityFeed";
import { Avatar } from "@/components/common/Avatar";
import { CalendarIcon, LockIcon, PlusIcon } from "@/components/common/icons";
import { reducedMotion, useBriefly } from "@/components/common/motion";
import { PersonName } from "@/components/common/PersonName";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button, Confirm, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import type { ActivityItem } from "@/lib/activity-types";
import { memberName } from "@/lib/names";
import { loadPlanner } from "@/lib/planner-pages";
import {
  contentsText,
  groupLabel,
  groupNameMax,
  groupSize,
  maxGroups,
  type GroupContents,
  type GroupSummary,
  type Group,
} from "@/lib/group-types";
import { BringField } from "./BringField";
import { ImportCalendarsCard } from "./ImportCalendars";
import { InviteCodeField } from "./InviteCodeField";
import { CopyButton, InviteLink } from "./InviteLink";
import { PlannerData } from "./PlannerData";
import { plannerKeys, plannerRequest, groupQuery } from "./planner-data";
import { openGroup } from "./PlannerNav";
import styles from "./GroupSettings.module.css";
import { useGroup } from "./useGroup";

type Feed = { url: string; webcal: string };

/** The link with its secret (the last part) as dots, for under the blur: the page never shows it until asked. */
const hiddenLink = (url: string) => url.replace(/[^/]+$/, (secret) => "•".repeat(secret.length));

/**
 * Subscribing to the calendar from another app (Google, Apple, Outlook): its
 * own secret link, which those apps check every few hours, with the events of
 * all the user's groups (`several`: they are in more than one) and an alarm before
 * each, as they chose in Notifications. A new link stops the old one.
 */
function CalendarFeedCard({ several }: { several: boolean }) {
  const client = useQueryClient();
  const feed = useQuery({
    queryKey: plannerKeys.feed,
    queryFn: ({ signal }) => plannerRequest<Feed>("/calendar-feed", { signal }),
    staleTime: Infinity,
  });
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  // Just shown: the blurred dots, over the link, being wiped away (GroupSettings.module.css, .veil).
  const [unveiling, setUnveiling] = useState(false);
  const [copied, showCopied] = useBriefly();
  const field = useRef<HTMLInputElement>(null);

  async function copy() {
    if (!feed.data) return;
    try {
      await navigator.clipboard.writeText(feed.data.url);
      setNotice({ text: "Link copied. In Google Calendar: Other calendars, +, From URL." });
      showCopied();
    } catch {
      setNotice({ text: "Couldn't copy the link. Select it and copy it instead.", error: true });
    }
  }
  async function renew() {
    setBusy(true);
    try {
      client.setQueryData(plannerKeys.feed, await plannerRequest<Feed>("/calendar-feed", { method: "POST" }));
      setNotice({ text: "New link made. Calendars with the old one stop getting updates." });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
      setConfirmNew(false);
    }
  }

  return (
    <section className={ui.card} aria-labelledby="feed-heading">
      <h2 id="feed-heading" className={ui.cardHeading}>
        Calendar in your phone
      </h2>
      <p className={ui.muted}>
        Subscribe from Google, Apple or Outlook Calendar: {several ? "the events of all your groups" : "its events"}{" "}
        show up there next to your own, and it updates every few hours. Each has an alarm, as long before as you choose
        in <Link href="/planner/notifications">Notifications</Link>. Other people&rsquo;s start with their name. Google
        Calendar leaves alarms out and uses its own; on an iPhone, turn off Remove Alarms when you add it.
      </p>
      {feed.isPending && <Spinner label="Loading the link…" />}
      {feed.isError && <Alert onRetry={() => void feed.refetch()}>{feed.error.message}</Alert>}
      {feed.data && (
        <>
          {/* Secret, so hidden at first: blurred, with Show over it, which takes the blur away (and itself). */}
          <div className={ui.field}>
            <label htmlFor="feed-url">Calendar link</label>
            <div className={styles.linkRow}>
              <div className={styles.secret}>
                <input
                  ref={field}
                  id="feed-url"
                  className={`${ui.input} ${shown ? "" : styles.hidden}`}
                  readOnly
                  value={shown ? feed.data.url : hiddenLink(feed.data.url)}
                  tabIndex={shown ? undefined : -1}
                  onFocus={(e) => e.target.select()}
                />
                {unveiling && (
                  <span className={styles.veil} aria-hidden="true" onAnimationEnd={() => setUnveiling(false)}>
                    {hiddenLink(feed.data.url)}
                  </span>
                )}
                {!shown && (
                  <button
                    type="button"
                    className={styles.show}
                    aria-label="Show the link"
                    onClick={() => {
                      flushSync(() => {
                        setShown(true);
                        setUnveiling(!reducedMotion());
                      });
                      field.current?.focus();
                    }}
                  >
                    Show
                  </button>
                )}
              </div>
              <CopyButton copied={copied} onClick={copy} />
            </div>
          </div>
          <div className={ui.actions}>
            <a className={`${ui.button} ${ui.primary}`} href={feed.data.webcal}>
              <CalendarIcon />
              Add to my calendar
            </a>
          </div>
          {confirmNew ? (
            <Confirm
              confirmLabel="Make a new link"
              cancelLabel="Keep this one"
              busy={busy}
              onConfirm={renew}
              onCancel={() => setConfirmNew(false)}
            >
              Calendars subscribed with this link stop getting updates. Make a new one?
            </Confirm>
          ) : (
            <Button variant="quiet" onClick={() => setConfirmNew(true)}>
              Make a new link
            </Button>
          )}
        </>
      )}
      {notice && <Notice error={notice.error}>{notice.text}</Notice>}
    </section>
  );
}

/** What the members did lately: events added, tasks ticked off, who joined. */
function ActivityCard() {
  const activity = useQuery({
    queryKey: plannerKeys.activity,
    queryFn: ({ signal }) => plannerRequest<ActivityItem[]>("/activity", { signal }),
  });
  return (
    <section className={ui.card} aria-labelledby="activity-heading">
      <h2 id="activity-heading" className={ui.cardHeading}>
        Recent activity
      </h2>
      {activity.isPending && <Spinner label="Loading activity…" />}
      {activity.isError && <Alert onRetry={() => void activity.refetch()}>{activity.error.message}</Alert>}
      {activity.data && (
        <ActivityFeed items={activity.data} limit={5} empty="Nothing yet: what the group does shows here." />
      )}
    </section>
  );
}

/** What the group is called, for someone in several: its name, which anyone in it can change. */
function NameCard({ group, userId }: { group: Group; userId: string }) {
  const [name, setName] = useState(group.name ?? "");
  // Follows a new name from elsewhere, unless something is typed over the old one.
  const [saved, setSaved] = useState(group.name);
  if (saved !== group.name) {
    if (name === (saved ?? "")) setName(group.name ?? "");
    setSaved(group.name);
  }
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const client = useQueryClient();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const renamed = await plannerRequest<Group>(`/spaces/${group.id}`, { method: "PATCH", body: { name } });
      client.setQueryData(groupQuery.queryKey, renamed);
      setName(renamed.name ?? "");
      setNotice({ text: renamed.name ? "Name saved." : "Name removed." });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={ui.card} aria-labelledby="name-heading">
      <h2 id="name-heading" className={ui.cardHeading}>
        Name
      </h2>
      <form className={styles.stack} onSubmit={save}>
        <div className={ui.field}>
          <label htmlFor="group-name">Group name</label>
          <input
            id="group-name"
            className={ui.input}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={groupNameMax}
            placeholder={groupLabel({ ...group, name: null }, userId)}
            autoComplete="off"
            aria-describedby="group-name-hint"
          />
          <p id="group-name-hint" className={ui.muted}>
            Everyone in it sees it. Left empty, it&rsquo;s called by the names of the others.
          </p>
        </div>
        <Button type="submit" busy={busy} disabled={name.trim() === (group.name ?? "")}>
          Save name
        </Button>
      </form>
      {notice && <Notice error={notice.error}>{notice.text}</Notice>}
    </section>
  );
}

/**
 * All of the user's groups: opening another, making one more, and joining one with
 * a code. What is in a group of their own stays in it, unless they say to bring it
 * (`bring`: what the one shown has, when they are alone in it: lib/groups.ts, joinGroup).
 */
function GroupsCard({
  group,
  groups,
  userId,
  bring,
}: {
  group: Group;
  groups: readonly GroupSummary[];
  userId: string;
  bring: GroupContents | null;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Each ends with the page loading again, on the group open by then: busy until it has.
  async function run(what: string, action: () => Promise<void>) {
    setBusy(what);
    setError("");
    try {
      await action();
    } catch (error) {
      setError((error as Error).message);
      setBusy(null);
    }
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name"));
    void run("create", async () => {
      await plannerRequest("/spaces", { method: "POST", body: { name } });
      await loadPlanner("/planner/settings");
    });
  }
  function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run("join", async () => {
      await plannerRequest("/spaces/join", {
        method: "POST",
        body: { code: form.get("code"), bring: form.get("bring") === "on" },
      });
      await loadPlanner("/planner/settings");
    });
  }
  const full = groups.length >= maxGroups;
  return (
    <section className={ui.card} aria-labelledby="groups-heading">
      <h2 id="groups-heading" className={ui.cardHeading}>
        Your groups
      </h2>
      <p className={ui.muted}>
        Each has its own calendar, tasks and recipes: one with your partner, one for the family, one for the flat. You
        can be in up to {maxGroups}.
      </p>
      <ul className={styles.groups}>
        {groups.map((each) => {
          // The one shown, as it is now: renamed, or with someone new.
          const label = groupLabel(each.id === group.id ? group : each, userId);
          return (
            <li key={each.id}>
              <span className={styles.memberName}>{label}</span>
              {each.id === group.id ? (
                <span className={styles.role}>Open now</span>
              ) : (
                <Button
                  aria-label={`Open ${label}`}
                  busy={busy === each.id}
                  disabled={!!busy}
                  onClick={() => void run(each.id, () => openGroup(each.id, "/calendar"))}
                >
                  Open
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {!full && (
        <>
          <details className={styles.more}>
            <summary className={ui.button}>
              <PlusIcon />
              New group
            </summary>
            <form className={styles.stack} onSubmit={create}>
              <div className={ui.field}>
                <label htmlFor="new-group-name">Name of the new group</label>
                <input
                  id="new-group-name"
                  name="name"
                  className={ui.input}
                  required
                  maxLength={groupNameMax}
                  placeholder="Family"
                  autoComplete="off"
                />
              </div>
              <Button type="submit" variant="primary" busy={busy === "create"} disabled={!!busy}>
                Create group
              </Button>
            </form>
          </details>
          <details className={styles.more}>
            <summary className={ui.button}>Join with a code</summary>
            <form className={styles.stack} onSubmit={join}>
              <InviteCodeField disabled={!!busy} />
              {bring && <BringField contents={bring} disabled={!!busy} />}
              <Button type="submit" variant="primary" busy={busy === "join"} disabled={!!busy}>
                Join group
              </Button>
            </form>
          </details>
        </>
      )}
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}

const nameList = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * Leaving the group. It always asks first, and says what it takes away: how much
 * is in it, who keeps it, and, for its last member, that it is deleted for good.
 */
function LeaveGroup({ group, userId }: { group: Group; userId: string }) {
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState("");
  const contents = useQuery({
    queryKey: ["shared", "leaving", group.id],
    queryFn: ({ signal }) => plannerRequest<GroupContents>(`/spaces/${group.id}/leave`, { signal }),
    enabled: asking,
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

  const what = contents.data && contentsText(contents.data);
  return (
    <div className={styles.leave}>
      {!asking && (
        <Button className={styles.leaveButton} onClick={() => setAsking(true)}>
          Leave the group
        </Button>
      )}
      {asking && contents.isPending && <Spinner label="Looking at what's in the group…" />}
      {asking && contents.isError && (
        <Alert onRetry={() => void contents.refetch()} onDismiss={() => setAsking(false)}>
          {contents.error.message}
        </Alert>
      )}
      {asking && contents.data && (
        <section aria-labelledby="leave-heading" className={styles.leaving}>
          <h2 id="leave-heading" className={ui.cardHeading} tabIndex={-1} ref={focusOnce}>
            {others.length ? `Leave ${group.name ?? `the group with ${label}`}?` : "Leave and delete this group?"}
          </h2>
          <Confirm
            confirmLabel={others.length ? "Leave the group" : "Leave and delete"}
            cancelLabel="Stay"
            busy={leaving}
            onConfirm={leave}
            onCancel={() => setAsking(false)}
          >
            {others.length ? (
              <>
                {what
                  ? `You lose access to its ${what}, what you added too. They stay with ${nameList.format(others.map(memberName))}.`
                  : "There's nothing in it yet."}{" "}
                Calendars you followed by link go with you. You&rsquo;re taken off everything that was for you
                {group.ownerId === userId && `, and ${memberName(others[0])} becomes its owner`}. To come back,
                you&rsquo;ll need a new invite.
              </>
            ) : what ? (
              <>
                You&rsquo;re the only one in it, so leaving deletes its {what} <strong>for good</strong>. This
                can&rsquo;t be undone. To keep a copy, first get <Link href="/account">Download my data</Link>, in
                Account.
              </>
            ) : (
              "You're the only one in it, so it's deleted. There's nothing in it."
            )}
          </Confirm>
        </section>
      )}
      {error && <Notice error>{error}</Notice>}
    </div>
  );
}
/** The question takes the focus as it shows: the button that asked it has gone. */
const focusOnce = (element: HTMLElement | null) => element?.focus();

function GroupCards({
  group,
  groups,
  bring,
  userId,
}: {
  group: Group;
  groups: readonly GroupSummary[];
  bring: GroupContents | null;
  userId: string;
}) {
  return (
    <>
      <section className={ui.card} aria-labelledby="members-heading">
        <h2 id="members-heading" className={ui.cardHeading}>
          Members
        </h2>
        {/* Each with their picture (or initial) in a ring of their color, as in
            the calendar, then their name and @username; only the owner is marked. */}
        <ul className={styles.members}>
          {group.members.map((member) => (
            <li key={member.id}>
              <Avatar
                username={member.username}
                name={member.name}
                url={member.avatarUrl}
                className={styles.memberAvatar}
                style={{ "--member-color": member.color } as CSSProperties}
              />
              <span className={styles.memberName}>
                <PersonName person={member} />
                {member.id === userId ? " (you)" : ""}
              </span>
              {member.role === "owner" && <span className={styles.role}>Owner</span>}
            </li>
          ))}
        </ul>
        {/* Under the last member, the way to invite the next, while there is room. */}
        {group.members.length < groupSize ? (
          <InviteLink group={group} />
        ) : (
          <p className={ui.muted}>The group is full: it has {groupSize} people.</p>
        )}
      </section>
      <NameCard group={group} userId={userId} />
      <GroupsCard group={group} groups={groups} userId={userId} bring={bring} />
      <ImportCalendarsCard />
      <CalendarFeedCard several={groups.length > 1} />
      <ActivityCard />
      <LeaveGroup group={group} userId={userId} />
    </>
  );
}

type SettingsProps = {
  userId: string;
  /** The group shown, and all of the user's (lib/groups.ts, openPlanner). */
  initialGroup: Group;
  groups: readonly GroupSummary[];
  /** What is in the group shown, when the user is alone in it: they can bring it into one they join. */
  bring: GroupContents | null;
};

function Settings({ userId, initialGroup, groups, bring }: SettingsProps) {
  const { group, checked } = useGroup(initialGroup);
  return (
    <div className={ui.view}>
      <h1 className={ui.heading}>Group settings</h1>
      {/* Who sees what is in this group: its members only. */}
      <p className={styles.privateNote}>
        <LockIcon />
        {groups.length > 1 && <strong>{groupLabel(group, userId)}:</strong>}
        Private group: only its members see what&rsquo;s in it.
      </p>
      <div className={ui.stack}>
        {checked.isError && <Alert onRetry={() => void checked.refetch()}>{checked.error.message}</Alert>}
        <GroupCards group={group} groups={groups} bring={group.members.length === 1 ? bring : null} userId={userId} />
      </div>
    </div>
  );
}

/**
 * Planner's settings (/planner/settings, from the gear on Planner), of the group
 * shown: its members (and under them, inviting more), its name, the user's groups
 * (opening another, making one, joining one), importing calendars, the calendar
 * subscription, recent activity and leaving. The group is checked as the page is
 * shown (useGroup), so members who came or went show. Its data is Planner's
 * (PlannerData, as Calendar's and Tasks').
 */
export function GroupSettingsPage({ version, ...props }: SettingsProps & { version: string }) {
  return (
    <PlannerData key={props.initialGroup.id} groupId={props.initialGroup.id} userId={props.userId} version={version}>
      <Settings {...props} />
    </PlannerData>
  );
}
