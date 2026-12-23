"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { Sheet } from "@/components/common/Sheet";
import { CalendarIcon, ClockIcon, CloseIcon, UsersIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  allDayInstants,
  datePlus,
  eventDates,
  followedCalendar,
  localInstants,
  localParts,
  type CalendarEvent,
} from "@/lib/calendar";
import { memberName } from "@/lib/names";
import { parseQuickAdd, type QuickAdd } from "@/lib/quick-add";
import type { Space } from "@/lib/space-types";
import { rangeQuery } from "./CalendarSide";
import { shortDate } from "./EventDialog";
import { eventRequest } from "./shared-data";
import styles from "./Calendar.module.css";

// Quick add (a phone's +): an event written as it would be said, "Dinner with
// Ana fri 8pm", read as it is typed (lib/quick-add.ts) into its day, its time
// and who it's for, with whether they're free then. Add event saves it; More
// options opens the whole form with it filled in.

/** A new event as quick add read it: what the form starts from (More options). */
export type EventDraft = {
  title: string;
  date: string;
  endDate: string;
  /** Without a time, it is all day. */
  time?: string;
  endTime?: string;
  allDay: boolean;
  who: string[];
};

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

/**
 * The event a line says: its day (or `day`, the one the calendar is on), its
 * time (an hour long unless it says; all day without one), and who it's for
 * (you, unless it says).
 */
export function draftOf(parsed: QuickAdd, day: string, space: Space, userId: string): EventDraft {
  const date = parsed.date ?? day;
  const members = space.members.map((member) => member.id);
  const who = parsed.people?.everyone ? members : (parsed.people?.ids.filter((id) => members.includes(id)) ?? [userId]);
  if (!parsed.time) return { title: parsed.title, date, endDate: date, allDay: true, who };
  const endTime = parsed.endTime ?? clock(Math.min(minutes(parsed.time) + 60, 23 * 60 + 59));
  // An end before its start is the next day's: "11pm-1am".
  const endDate = minutes(endTime) <= minutes(parsed.time) ? datePlus(date, 1) : date;
  return { title: parsed.title, date, endDate, time: parsed.time, endTime, allDay: false, who };
}

function instantsOf(draft: EventDraft): { startsAt?: string; endsAt?: string } {
  if (draft.allDay) return allDayInstants(draft.date, draft.endDate) ?? {};
  return {
    startsAt: localInstants(draft.date, draft.time!)[0],
    endsAt: localInstants(draft.endDate, draft.endTime!)[0],
  };
}

export function QuickEvent({
  space,
  userId,
  day,
  onClose,
  onSaved,
  onMore,
}: {
  space: Space;
  userId: string;
  /** The day it is on unless the words say another. */
  day: string;
  onClose: () => void;
  onSaved: (event: CalendarEvent) => void;
  /** The whole form, from what was read; from nothing when nothing was written. */
  onMore: (draft: EventDraft | null) => void;
}) {
  const [text, setText] = useState("");
  // Words the reading took that are the title's after all (a chip's ×).
  const [keep, setKeep] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const today = localParts(new Date()).date;
  const members = useMemo(
    () => space.members.map((member) => ({ id: member.id, name: memberName(member) })),
    [space.members],
  );
  const parsed = useMemo(
    () => parseQuickAdd(text, { today, userId, members, keep, repeats: false }),
    [text, today, userId, members, keep],
  );
  const draft = draftOf(parsed, day, space, userId);
  const { startsAt, endsAt } = instantsOf(draft);
  const written = text.trim().length > 0;

  // That day's events: does anyone it's for have something then, or all day? (Not a followed calendar's: a
  // game isn't a plan.)
  const dayFrom = localInstants(draft.date, "00:00")[0];
  // Past midnight ("11pm-1am"), the next day's too.
  const dayTo = localInstants(datePlus(draft.endDate, 1), "00:00")[0];
  const sameDay = useQuery(rangeQuery(dayFrom, dayTo, written && !draft.allDay));
  const theirs =
    startsAt && endsAt && !draft.allDay
      ? (sameDay.data ?? []).filter(
          (event) =>
            !followedCalendar(event) && (event.isGroup || event.assigneeIds.some((id) => draft.who.includes(id))),
        )
      : [];
  const clash = theirs.find((event) => !event.allDay && event.startsAt < endsAt! && event.endsAt > startsAt!);
  const allDay = theirs.find((event) => {
    if (!event.allDay) return false;
    const { start, end } = eventDates(event);
    return start.date <= draft.date && end.date >= draft.date;
  });
  const names = new Map(members.map((member) => [member.id, member.name]));
  // The examples are the group's own: "with Rita", or none in a group of one.
  const partner = members.find((member) => member.id !== userId)?.name.split(/\s+/)[0];
  const whoLabel =
    draft.who.length > 1 && draft.who.length === space.members.length
      ? space.members.length === 2
        ? "Both of you"
        : "Everyone"
      : new Intl.ListFormat("en-GB", { type: "conjunction" }).format(
          draft.who.map((id) => (id === userId ? "You" : (names.get(id) ?? "Someone"))),
        );
  const free =
    draft.who.length === 1
      ? draft.who[0] === userId
        ? "You're free then"
        : `${names.get(draft.who[0])} is free then`
      : draft.who.length === 2
        ? "You're both free then"
        : "Everyone's free then";
  const freeLine =
    written && !draft.allDay && sameDay.isSuccess && !sameDay.isPlaceholderData
      ? clash
        ? `Clashes with “${clash.title}”, ${localParts(clash.startsAt).time} – ${localParts(clash.endsAt).time}`
        : allDay
          ? `“${allDay.title}” is on all that day`
          : free
      : "";

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!written) return;
    if (!startsAt || !endsAt) {
      setError("That time doesn't exist that day: the clocks move forward. Choose another.");
      return;
    }
    setPending(true);
    try {
      const saved = await eventRequest<CalendarEvent>("", "POST", {
        title: draft.title,
        startsAt,
        endsAt,
        allDay: draft.allDay,
        isGroup: false,
        assigneeIds: draft.who,
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet title="New event" onClose={onClose} styles={styles} keepTyped>
      <form className={styles.quick} onSubmit={save}>
        <label className={styles.quickField}>
          <span className={ui.srOnly}>The event, in your words</span>
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              // Emptied, for another event: the words kept as the last one's title go.
              if (!e.target.value.trim()) setKeep([]);
            }}
            placeholder={partner ? `Dinner with ${partner} fri 8pm` : "Dinner fri 8pm"}
            autoComplete="off"
            enterKeyHint="done"
            maxLength={300}
            data-autofocus
          />
        </label>
        {written ? (
          <>
            <p className={styles.quickTitle}>
              <span className={ui.srOnly}>Title: </span>
              {draft.title}
            </p>
            <ul className={styles.quickChips} aria-label="When and who">
              <li>
                <CalendarIcon />
                {shortDate(draft.date)}
              </li>
              <li>
                <ClockIcon />
                {draft.allDay
                  ? "All day"
                  : `${draft.time} – ${draft.endTime}${draft.endDate !== draft.date ? " (next day)" : ""}`}
              </li>
              <li>
                <UsersIcon />
                {whoLabel}
              </li>
            </ul>
            {parsed.tokens.length > 0 && (
              <div className={styles.quickWords}>
                <p>Read from your words:</p>
                <ul>
                  {parsed.tokens.map((token) => (
                    <li key={token.start}>
                      <mark>{token.text}</mark>
                      <button
                        type="button"
                        aria-label={`Keep “${token.text}” in the title`}
                        onClick={() => setKeep((words) => [...words, token.text])}
                      >
                        <CloseIcon />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {parsed.repeatIgnored && (
              <p className={styles.quickHint}>Events don&rsquo;t repeat: this adds one, on {shortDate(draft.date)}.</p>
            )}
            {parsed.severalDays && (
              <p className={styles.quickHint}>For an event of several days, set its dates in More options.</p>
            )}
            {freeLine && (
              <p
                className={styles.quickFree}
                data-clash={clash ? "" : undefined}
                data-all-day={!clash && allDay ? "" : undefined}
                role="status"
              >
                {freeLine}
              </p>
            )}
          </>
        ) : (
          <p className={styles.quickHint}>
            Write it as you would say it: when (“tomorrow 8pm”, “sat”, “16 dec 9-11am”)
            {partner ? <>, and who (“with {partner}”, “both”)</> : null}.
          </p>
        )}
        {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
        <div className={styles.quickActions}>
          <Button onClick={() => onMore(written ? draft : null)}>More options</Button>
          <Button type="submit" variant="primary" busy={pending} disabled={!written}>
            Add event
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
