"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type CSSProperties, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { ActivityFeed } from "@/components/common/ActivityFeed";
import { Avatar } from "@/components/common/Avatar";
import { CalendarIcon, CheckIcon, LockIcon } from "@/components/common/icons";
import { reducedMotion, useBriefly } from "@/components/common/motion";
import { PersonName } from "@/components/common/PersonName";
import { QueryProvider } from "@/components/common/QueryProvider";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button, Confirm, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast, useUndo } from "@/components/common/Undo";
import type { ActivityItem } from "@/lib/activity-types";
import type { BenficaImport, BenficaSync } from "@/lib/football-types";
import { groupSize, type Space } from "@/lib/space-types";
import { CouplesWelcome } from "./CouplesWelcome";
import { InviteCodeField } from "./InviteCodeField";
import { CopyButton, InviteLink } from "./InviteLink";
import { setupShared, sharedKeys, sharedRequest, spaceQuery } from "./shared-data";
import styles from "./Spaces.module.css";
import { useGroup } from "./useGroup";

type Feed = { url: string; webcal: string };

/** The link with its secret (the last part) as dots, for under the blur: the page never shows it until asked. */
const hiddenLink = (url: string) => url.replace(/[^/]+$/, (secret) => "•".repeat(secret.length));

/**
 * Subscribing to the calendar from another app (Google, Apple, Outlook): its
 * own secret link, which those apps check every few hours, with the events'
 * reminders of that app. A new link stops the old one.
 */
function CalendarFeedCard() {
  const client = useQueryClient();
  const feed = useQuery({
    queryKey: sharedKeys.feed,
    queryFn: ({ signal }) => sharedRequest<Feed>("/calendar-feed", { signal }),
    staleTime: Infinity,
  });
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  // Just shown: the blurred dots, over the link, being wiped away (Spaces.module.css, .veil).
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
      client.setQueryData(sharedKeys.feed, await sharedRequest<Feed>("/calendar-feed", { method: "POST" }));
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
        Subscribe to this calendar from Google, Apple or Outlook Calendar: its events show up there next to your own,
        with that app&rsquo;s reminders. It updates every few hours.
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
    queryKey: sharedKeys.activity,
    queryFn: ({ signal }) => sharedRequest<ActivityItem[]>("/activity", { signal }),
  });
  return (
    <section className={ui.card} aria-labelledby="activity-heading">
      <h2 id="activity-heading" className={ui.cardHeading}>
        Recent activity
      </h2>
      {activity.isPending && <Spinner label="Loading activity…" />}
      {activity.isError && <Alert onRetry={() => void activity.refetch()}>{activity.error.message}</Alert>}
      {activity.data && (
        <ActivityFeed items={activity.data} limit={5} empty="Nothing yet: what you both do shows here." />
      )}
    </section>
  );
}

/**
 * Calendars that can be imported into this one: for now, just Benfica's games.
 * Pressed, the group follows them (lib/calendar-imports.ts): the games to come
 * are added now, and checked every day for new games and changed days and
 * hours. Its button is then green, with a tick. Pressed again, the games to
 * come go from the calendar, with Undo (the shared one, under the page).
 */
function ImportCalendarsCard({ undo }: { undo: ReturnType<typeof useUndo> }) {
  const client = useQueryClient();
  const benfica = useQuery({
    queryKey: sharedKeys.imports,
    queryFn: ({ signal }) => sharedRequest<BenficaImport>("/import/benfica", { signal }),
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  // Stopping waits for its Undo: meanwhile, the button shows it stopped.
  const following = !!benfica.data?.following && undo.pending?.id !== "benfica";

  async function follow() {
    setNotice(null);
    // Pressed again while stopping waits for its Undo: that is the Undo.
    if (undo.pending?.id === "benfica") return undo.undo();
    setBusy(true);
    try {
      const { added, ...state } = await sharedRequest<BenficaSync & BenficaImport>("/import/benfica", {
        method: "POST",
      });
      client.setQueryData<BenficaImport>(sharedKeys.imports, { following: state.following, syncedAt: state.syncedAt });
      void client.invalidateQueries({ queryKey: sharedKeys.events });
      setNotice({
        text: added
          ? `Added ${added} Benfica ${added === 1 ? "game" : "games"} to your calendar. They're checked for changes every day.`
          : "Your calendar has all of Benfica's upcoming games. They're checked for changes every day.",
      });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }
  async function unfollow() {
    try {
      await sharedRequest("/import/benfica", { method: "DELETE", keepalive: true });
      client.setQueryData<BenficaImport>(sharedKeys.imports, { following: false, syncedAt: null });
      void client.invalidateQueries({ queryKey: sharedKeys.events });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
      void benfica.refetch();
    }
  }
  function stop() {
    setNotice(null);
    undo.schedule({ label: "Removed Benfica games", id: "benfica", commit: () => void unfollow() });
  }

  return (
    <section className={ui.card} aria-labelledby="import-heading">
      <h2 id="import-heading" className={ui.cardHeading}>
        Import calendars
      </h2>
      <p className={ui.muted}>Add events from another calendar.</p>
      {benfica.isError && <Alert onRetry={() => void benfica.refetch()}>{benfica.error.message}</Alert>}
      <div className={`${ui.actions} ${styles.imports}`}>
        <Button
          className={styles.follow}
          aria-pressed={following}
          busy={busy || benfica.isPending}
          onClick={following ? stop : follow}
        >
          {following ? <CheckIcon /> : <CalendarIcon />}
          Benfica games
        </Button>
      </div>
      {notice && <Notice error={notice.error}>{notice.text}</Notice>}
    </section>
  );
}

/**
 * Alone in the group: joining the partner's instead, when they made one too.
 * What is in this one comes along (lib/spaces.ts, joinSpace).
 */
function JoinCard({ onJoined }: { onJoined: (space: Space) => void }) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = new FormData(event.currentTarget).get("code");
    setBusy(true);
    setError("");
    try {
      const joined = await sharedRequest<Space>("/spaces/join", { method: "POST", body: { code } });
      client.setQueryData(spaceQuery.queryKey, joined);
      void client.invalidateQueries();
      onJoined(joined);
    } catch (error) {
      setError((error as Error).message);
      setBusy(false);
    }
  }
  return (
    <section className={ui.card} aria-labelledby="join-heading">
      <h2 id="join-heading" className={ui.cardHeading}>
        Join your partner&rsquo;s group
      </h2>
      <p className={ui.muted}>
        Did your partner make a group too? Join it with the code from their invite: your events, tasks and recipes come
        with you, and this group closes.
      </p>
      <form onSubmit={join}>
        <InviteCodeField disabled={busy} />
        <Button type="submit" busy={busy}>
          Join group
        </Button>
      </form>
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}

function SpaceCards({
  space,
  userId,
  onChange,
}: {
  space: Space;
  userId: string;
  onChange: (space: Space | null) => void;
}) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const [leaving, setLeaving] = useState(false);
  const undo = useUndo();
  const client = useQueryClient();
  const last = space.members.length === 1;

  async function leave() {
    setLeaving(true);
    setLeaveError("");
    try {
      await sharedRequest(`/spaces/${space.id}/leave`, { method: "POST", keepalive: true });
      client.setQueryData(spaceQuery.queryKey, null);
      onChange(null);
    } catch (error) {
      setLeaveError((error as Error).message);
    } finally {
      setLeaving(false);
    }
  }

  return (
    <>
      <section className={ui.card} aria-labelledby="members-heading">
        <h2 id="members-heading" className={ui.cardHeading}>
          Members
        </h2>
        {/* Each with their picture (or initial) in a ring of their color, as in
            the calendar, then their name and @username; only the owner is marked. */}
        <ul className={styles.members}>
          {space.members.map((member) => (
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
        {/* Under the last member, the way to invite the next. A group is two
            people: once both are in, there is no one else to invite. */}
        {space.members.length < groupSize && <InviteLink space={space} />}
      </section>
      {last && <JoinCard onJoined={onChange} />}
      <ImportCalendarsCard undo={undo} />
      <CalendarFeedCard />
      <ActivityCard />
      {/* Leaving: a button of its own, in the middle under the cards. It can be
          undone for a few seconds; as the last member it deletes the group, so
          it asks first instead. */}
      <div className={styles.leave}>
        {confirmLeave ? (
          <Confirm
            confirmLabel="Leave and delete"
            busy={leaving}
            onConfirm={leave}
            onCancel={() => setConfirmLeave(false)}
          >
            You&rsquo;re the last member: leaving deletes this group, its calendar, its tasks and its recipes. Leave it?
          </Confirm>
        ) : (
          <Button
            className={styles.leaveButton}
            busy={leaving || undo.pending?.id === "leave"}
            onClick={() => {
              if (last) setConfirmLeave(true);
              else undo.schedule({ label: "Leaving the group…", id: "leave", commit: () => void leave() });
            }}
          >
            Leave the group
          </Button>
        )}
        {leaveError && <Notice error>{leaveError}</Notice>}
      </div>
      <UndoToast undo={undo} />
    </>
  );
}

function Settings({ userId, initialSpace }: { userId: string; initialSpace: Space | null }) {
  const { space, showSpace, onJoined, checked } = useGroup(initialSpace);
  if (!space) return <CouplesWelcome onJoined={onJoined} />;
  return (
    <div className={ui.view}>
      <h1 className={ui.heading}>Group settings</h1>
      {/* Who sees Planner: its two people only. */}
      <p className={styles.privateNote}>
        <LockIcon />
        Private group: only its two members see what&rsquo;s in it.
      </p>
      <div className={ui.stack}>
        {checked.isError && <Alert onRetry={() => void checked.refetch()}>{checked.error.message}</Alert>}
        <SpaceCards space={space} userId={userId} onChange={showSpace} />
      </div>
    </div>
  );
}

/**
 * Planner's settings (/planner/settings, from the gear on Planner): the group's members
 * (and under them, inviting your partner while you're alone in it), importing
 * calendars, the calendar subscription, recent activity and leaving. The group
 * is checked as the page is shown (useGroup), so members who came or went
 * show; leaving shows creating or joining a group again. Its data is
 * Planner's (QueryProvider app "shared", as Calendar's and Tasks').
 */
export function CouplesSettingsPage({
  userId,
  initialSpace,
  version,
}: {
  userId: string;
  initialSpace: Space | null;
  version: string;
}) {
  return (
    <QueryProvider app="shared" userId={userId} version={version} setup={setupShared}>
      <Settings userId={userId} initialSpace={initialSpace} />
    </QueryProvider>
  );
}
