"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { newId, useShown } from "@/components/common/changes";
import { Sheet } from "@/components/common/Sheet";
import { CalendarIcon, ClockIcon, CloseIcon, RepeatIcon, UsersIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { allDayInstants, datePlus, eventDates, followedCalendar, localInstants, localParts } from "@/lib/calendar";
import { firstOn, repeatOn, repeatText } from "@/lib/event-repeats";
import { dropDraft, keepDraft, readDraft } from "@/lib/form-draft";
import { memberName } from "@/lib/names";
import { mentionOf, parseQuickAdd, type QuickAdd } from "@/lib/quick-add";
import type { Group } from "@/lib/group-types";
import { rangeQuery } from "./CalendarSide";
import { isFormFields, later, type EventDraft } from "./event-form";
import { shortDate } from "./EventDialog";
import { MentionPicker } from "./MentionPicker";
import { eventChanges, plannerKeys, type SavedEvent } from "./planner-data";
import dialog from "./CalendarDialog.module.css";
import styles from "./QuickEvent.module.css";

// Quick add (a new event's first step, on every screen): an event written as it
// would be said, "Dinner with @Ana fri 8pm", read as it is typed
// (lib/quick-add.ts) into its day or days, its time and who it's for, with
// whether they're free then. Add event saves it; More
// options opens the whole form with it filled in.

const noSubscription = () => () => {};
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * The event a line says: its day or days (or `slot`'s, the one the calendar is
 * on), its time (an hour long unless it says; without one, the slot's on the
 * slot's day, else all day), and who it's for (you, unless it says).
 */
export function draftOf(
  parsed: QuickAdd,
  slot: { day: string; time?: string },
  group: Group,
  userId: string,
): EventDraft {
  const said = parsed.date ?? slot.day;
  const repeat = parsed.schedule && repeatOn({ ...parsed.schedule, monthDay: null, until: null }, said);
  // Repeating on other days than the one it is added on ("every Monday", from a Saturday): the first of them.
  const date = repeat ? firstOn(repeat, said) : said;
  const time = parsed.time ?? (parsed.date ? undefined : slot.time);
  const members = group.members.map((member) => member.id);
  const who = parsed.people?.everyone ? members : (parsed.people?.ids.filter((id) => members.includes(id)) ?? [userId]);
  if (!time) return { title: parsed.title, date, endDate: parsed.endDate ?? date, allDay: true, who, repeat };
  const endTime = parsed.endTime ?? later(time, 60);
  // An end before its start is the next day's: "11pm-1am".
  const endDate = minutes(endTime) <= minutes(time) ? datePlus(date, 1) : date;
  return { title: parsed.title, date, endDate, time, endTime, allDay: false, who, repeat };
}

function instantsOf(draft: EventDraft): { startsAt?: string; endsAt?: string } {
  if (draft.allDay) return allDayInstants(draft.date, draft.endDate) ?? {};
  return {
    startsAt: localInstants(draft.date, draft.time!)[0],
    endsAt: localInstants(draft.endDate, draft.endTime!)[0],
  };
}

/** The line as it was left (Escape, a page loaded again), and the words of it kept as the title. */
type Line = { text: string; keep: string[] };
const emptyLine: Line = { text: "", keep: [] };
const isLine = (value: unknown): value is Line => {
  const line = value as Line | null | undefined;
  return typeof line?.text === "string" && Array.isArray(line.keep) && line.keep.every((w) => typeof w === "string");
};

export function QuickEvent({
  group,
  userId,
  day,
  time,
  onClose,
  onSave,
  onMore,
}: {
  group: Group;
  userId: string;
  /** The day it is on unless the words say another. */
  day: string;
  /** The time it is at unless the words say another day or time: a half hour picked in the week. */
  time?: string;
  onClose: () => void;
  /** Resolves once it is saved, or kept here to be sent later; rejects when it is refused. */
  onSave: (change: SavedEvent) => Promise<void>;
  /** The whole form, from what was read; from nothing when nothing was written. */
  onMore: (draft: EventDraft | null) => void;
}) {
  const [id] = useState(newId);
  // Not on the server, whose page a reload with this open starts from: the dialog is there, then the line.
  const inBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [text, setText] = useState("");
  // Words the reading took that are the title's after all (a chip's ×).
  const [keep, setKeep] = useState<string[]>([]);
  // What was typed and not added, the last time.
  const [left, setLeft] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  if (inBrowser && !restored) {
    setRestored(true);
    const draft = readDraft(userId, "quick-event", "new", isLine)?.fields;
    if (draft?.text.trim() && !text) {
      setText(draft.text);
      setKeep(draft.keep);
      setLeft(draft.text);
    }
  }
  const added = useRef(false);
  useEffect(() => {
    if (restored && !added.current) keepDraft(userId, "quick-event", "new", { text, keep }, emptyLine);
  }, [restored, userId, text, keep]);
  // The whole form's, left the same way.
  const formDraft = restored ? readDraft(userId, "event", "new", isFormFields)?.fields : undefined;
  const field = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const today = localParts(new Date()).date;
  const members = useMemo(
    () => group.members.map((member) => ({ id: member.id, name: memberName(member) })),
    [group.members],
  );
  const parsed = useMemo(
    () => parseQuickAdd(text, { today, userId, members, keep, repeats: "all" }),
    [text, today, userId, members, keep],
  );
  const draft = draftOf(parsed, { day, time }, group, userId);
  const { startsAt, endsAt } = instantsOf(draft);
  const written = text.trim().length > 0;

  // That day's events: does anyone it's for have something then, or all day? (Not a followed calendar's: a
  // game isn't a plan.)
  const dayFrom = localInstants(draft.date, "00:00")[0];
  // Past midnight ("11pm-1am"), the next day's too.
  const dayTo = localInstants(datePlus(draft.endDate, 1), "00:00")[0];
  const sameDay = useQuery(rangeQuery(dayFrom, dayTo, written && !draft.allDay));
  const { shown: thatDay } = useShown(eventChanges, sameDay.data, plannerKeys.eventRange(dayFrom, dayTo));
  const theirs =
    startsAt && endsAt && !draft.allDay
      ? (thatDay ?? []).filter(
          (event) =>
            // Itself, on its way.
            event.id !== id &&
            event.series?.id !== id &&
            !followedCalendar(event) &&
            (event.isGroup || event.assigneeIds.some((id) => draft.who.includes(id))),
        )
      : [];
  const clash = theirs.find((event) => !event.allDay && event.startsAt < endsAt! && event.endsAt > startsAt!);
  const allDay = theirs.find((event) => {
    if (!event.allDay) return false;
    const { start, end } = eventDates(event);
    return start.date <= draft.date && end.date >= draft.date;
  });
  const names = new Map(members.map((member) => [member.id, member.name]));
  // The examples are the group's own: "with @Rita", or none in a group of one.
  const other = members.find((member) => member.id !== userId);
  const someone = other && mentionOf(other, members);
  const whoLabel =
    draft.who.length > 1 && draft.who.length === group.members.length
      ? group.members.length === 2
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
        ? draft.who.includes(userId)
          ? "You're both free then"
          : "They're both free then"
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
      await onSave({
        kind: "addEvent",
        id,
        event: {
          title: draft.title,
          startsAt,
          endsAt,
          allDay: draft.allDay,
          isGroup: false,
          assigneeIds: draft.who,
          repeat: draft.repeat,
        },
      });
      added.current = true;
      dropDraft(userId, "quick-event", "new");
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Sheet title="New event" onClose={onClose} styles={dialog} keepTyped>
      <form className={styles.quick} onSubmit={save}>
        <label className={styles.quickField}>
          <span className={ui.srOnly}>The event, in your words</span>
          <input
            ref={field}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              // Emptied, for another event: the words kept as the last one's title go.
              if (!e.target.value.trim()) setKeep([]);
            }}
            placeholder={someone ? `Dinner with @${someone} fri 8pm` : "Dinner fri 8pm"}
            autoComplete="off"
            enterKeyHint="done"
            maxLength={300}
            data-autofocus
          />
        </label>
        <MentionPicker
          text={text}
          parsed={parsed}
          members={members}
          className={styles.quickPeople}
          onPick={(picked) => {
            setText(picked);
            field.current?.focus();
          }}
        />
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
                {draft.allDay && draft.endDate !== draft.date && ` – ${shortDate(draft.endDate)}`}
              </li>
              <li>
                <ClockIcon />
                {draft.allDay
                  ? "All day"
                  : `${draft.time} – ${draft.endTime}${draft.endDate !== draft.date ? " (next day)" : ""}`}
              </li>
              {draft.repeat && (
                <li>
                  <RepeatIcon />
                  {repeatText(draft.repeat, draft.date)}
                </li>
              )}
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
                        aria-label={token.inTitle ? `Don’t use “${token.text}”` : `Keep “${token.text}” in the title`}
                        onClick={() => setKeep((words) => [...words, token.text])}
                      >
                        <CloseIcon />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {left !== null && left === text && (
              <p className={styles.quickHint}>
                What you typed before.{" "}
                <button
                  type="button"
                  className={styles.quickLink}
                  onClick={() => {
                    setText("");
                    setKeep([]);
                    setLeft(null);
                    field.current?.focus();
                  }}
                >
                  Start again
                </button>
              </p>
            )}
            {parsed.repeatIgnored && (
              <p className={styles.quickHint}>
                That repeat can&rsquo;t be read here: choose it in More options. This adds one, on{" "}
                {shortDate(draft.date)}.
              </p>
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
          <>
            <p className={styles.quickHint}>
              Write it as you would say it, in English or Portuguese: when (“tomorrow 8pm”, “sat”, “27-30 dec”)
              {someone ? <>, and who (“with @{someone}”, “@everyone”)</> : null}.
            </p>
            {formDraft && (
              <p className={styles.quickHint}>
                You didn&rsquo;t finish {formDraft.title.trim() ? `“${formDraft.title.trim()}”` : "an event"}.{" "}
                <button type="button" className={styles.quickLink} onClick={() => onMore(null)}>
                  Carry on with it
                </button>
              </p>
            )}
          </>
        )}
        {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
        <div className={styles.quickActions}>
          <Button
            onClick={() => {
              // The form keeps it from here on.
              if (written) {
                added.current = true;
                dropDraft(userId, "quick-event", "new");
              }
              onMore(written ? draft : null);
            }}
          >
            More options
          </Button>
          <Button type="submit" variant="primary" busy={pending} disabled={!written}>
            Add event
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
