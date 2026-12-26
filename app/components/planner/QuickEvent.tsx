"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { newId, useShown } from "@/components/common/changes";
import { useOnce } from "@/components/common/form-guards";
import { CalendarIcon, ClockIcon, CloseIcon, RepeatIcon, UsersIcon } from "@/components/common/icons";
import { DraftNote } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { allDayInstants, datePlus, eventDates, followedCalendar, localInstants, localParts } from "@/lib/calendar";
import { firstOn, repeatOn, repeatText } from "@/lib/event-repeats";
import { dropDraft, keepDraft, readDraft } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { mentionOf, parseQuickAdd, type QuickAdd, type QuickAddKind } from "@/lib/quick-add";
import { everyoneIn } from "./parts/member-color";
import { useClock } from "./calendar-data";
import { rangeQuery } from "./CalendarSide";
import { isFormFields, later, type EventDraft } from "./event-form";
import { shortDate } from "./EventParts";
import { MentionPicker } from "./MentionPicker";
import { eventChanges, plannerKeys, type SavedEvent } from "./planner-data";
import styles from "./QuickEvent.module.css";

// Quick add (a new event's first step, on every screen): an event written as it
// would be said, "Dinner with @Ana fri 8pm", read as it is typed
// (lib/quick-add.ts) into its day or days, its time and who it's for, with
// whether they're free then. Add event saves it; More
// options opens the whole form with it filled in.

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

/** What was read from the line, once: its icon and words, with a × that puts the words back in the title. */
function Chip({
  icon,
  parsed,
  kind,
  onKeep,
  children,
}: {
  icon: ReactNode;
  parsed: QuickAdd;
  kind: QuickAddKind;
  onKeep: (words: string[]) => void;
  children: ReactNode;
}) {
  const from = parsed.tokens.filter((token) => token.kind === kind);
  const words = from.map((token) => token.text);
  return (
    <li className={styles.chip} data-said={from.length ? "" : undefined}>
      {icon}
      <span>{children}</span>
      {from.length > 0 && (
        <button
          type="button"
          aria-label={
            from.every((token) => token.inTitle)
              ? `Don’t use “${words.join("” and “")}”`
              : `Keep “${words.join("” and “")}” in the title`
          }
          onClick={() => onKeep(words)}
        >
          <CloseIcon />
        </button>
      )}
    </li>
  );
}

/**
 * A new event's first step, on every screen: a line to type it in, what was read from it
 * under that (its place kept from the start, so nothing jumps), and whether those it is
 * for are free then.
 */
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
  /** Closes it once it is saved, or kept here to be sent later; rejects when it is refused. */
  onSave: (change: SavedEvent, isOpen: () => boolean) => Promise<void>;
  /** The whole form, from what was read; from nothing when nothing was written. */
  onMore: (draft: EventDraft | null) => void;
}) {
  const [id] = useState(newId);
  const formId = useId();
  // What was typed and not added, the last time.
  const [left, setLeft] = useState(() => {
    const line = readDraft(userId, "quick-event", "new", isLine)?.fields;
    return line?.text.trim() ? line : null;
  });
  const [text, setText] = useState(left?.text ?? "");
  // Words the reading took that are the title's after all (a chip's ×).
  const [keep, setKeep] = useState<string[]>(left?.keep ?? []);
  // The whole form's, left the same way.
  const [formDraft] = useState(() => readDraft(userId, "event", "new", isFormFields)?.fields);
  // In place of the day it is on, once its time there is over.
  const [instead, setInstead] = useState<string | null>(null);
  const added = useRef(false);
  useEffect(() => {
    if (!added.current) keepDraft(userId, "quick-event", "new", { text, keep }, emptyLine);
  }, [userId, text, keep]);
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  const once = useOnce();
  const field = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const clock = useClock();
  const today = localParts(new Date(clock)).date;
  const members = useMemo(
    () => group.members.map((member) => ({ id: member.id, name: memberName(member) })),
    [group.members],
  );
  const parsed = useMemo(
    () => parseQuickAdd(text, { today, userId, members, keep, repeats: "all" }),
    [text, today, userId, members, keep],
  );
  const draft = draftOf(parsed, { day: instead ?? day, time }, group, userId);
  const { startsAt, endsAt } = instantsOf(draft);
  const written = text.trim().length > 0;
  const isPast = draft.allDay ? draft.endDate < today : !!endsAt && Date.parse(endsAt) <= clock;
  // Its day is only the one the calendar is on: tomorrow is what was meant.
  const canBeTomorrow = isPast && !parsed.date && !draft.repeat && draft.date === today;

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
      ? everyoneIn(group)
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
  /** One line about when it is: that it is over, or else whether they are free. */
  const about: { text: string; kind: "past" | "clash" | "busy" | "free" } | null = !written
    ? null
    : isPast
      ? { text: draft.date === today ? "That time is past today." : "That day is past.", kind: "past" }
      : draft.allDay || !sameDay.isSuccess || sameDay.isPlaceholderData
        ? null
        : clash
          ? {
              text: `Clashes with “${clash.title}”, ${localParts(clash.startsAt).time} – ${localParts(clash.endsAt).time}`,
              kind: "clash",
            }
          : allDay
            ? { text: `“${allDay.title}” is on all that day`, kind: "busy" }
            : { text: free, kind: "free" };
  const note = parsed.repeatIgnored
    ? `That repeat can’t be read here: choose it in More options. This adds one, on ${shortDate(draft.date)}.`
    : parsed.severalDays
      ? "For an event of several days, set its dates in More options."
      : null;

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!written) return;
    if (!startsAt || !endsAt) {
      setError("That time doesn't exist that day: the clocks move forward. Choose another.");
      return;
    }
    const event = {
      title: draft.title,
      startsAt,
      endsAt,
      allDay: draft.allDay,
      isGroup: false,
      assigneeIds: draft.who,
      repeat: draft.repeat,
    };
    once(() => void send({ kind: "addEvent", id, event }));
  }
  async function send(change: SavedEvent) {
    setPending(true);
    // On its way, it isn't what quick add opens with again; the change has it, and puts it back if it is
    // refused (eventChanges, onRefused).
    added.current = true;
    dropDraft(userId, "quick-event", "new");
    const line = { text, keep };
    try {
      await onSave(
        { ...change, draft: { userId, form: "quick-event", id: "new", fields: line, base: emptyLine } },
        () => isOpen.current,
      );
    } catch (err) {
      if (!isOpen.current) return;
      added.current = false;
      keepDraft(userId, "quick-event", "new", line, emptyLine);
      setError((err as Error).message);
      setPending(false);
      once.again();
    }
  }
  const keepWords = (words: string[]) => {
    setKeep((now) => [...now, ...words]);
    field.current?.focus();
  };
  const startOver = () => {
    setText("");
    setKeep([]);
    setLeft(null);
    field.current?.focus();
  };

  return (
    <Sheet
      title="New event"
      onClose={onClose}
      keepTyped
      styles={{ dialogHeader: styles.header }}
      foot={
        <div className={styles.buttons}>
          <Button
            variant="soft"
            className={styles.more}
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
          <Button type="submit" form={formId} variant="go" className={styles.add} busy={pending} disabled={!written}>
            Add event
          </Button>
        </div>
      }
    >
      <form id={formId} className={styles.quick} onSubmit={save}>
        <input
          ref={field}
          className={styles.line}
          aria-label="The event, in your words"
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
        <div className={styles.read}>
          {/* While an @ is being typed, who it could be; in the place of what was read, so nothing moves. */}
          <MentionPicker
            text={text}
            parsed={parsed}
            members={members}
            className={styles.people}
            onPick={(picked) => {
              setText(picked);
              field.current?.focus();
            }}
          />
          {written ? (
            <>
              <p className={styles.title}>
                <span className={ui.srOnly}>Title: </span>
                {draft.title}
              </p>
              <ul className={styles.chips} aria-label="When and who">
                <Chip icon={<CalendarIcon />} parsed={parsed} kind="date" onKeep={keepWords}>
                  {shortDate(draft.date)}
                  {draft.allDay && draft.endDate !== draft.date && ` – ${shortDate(draft.endDate)}`}
                </Chip>
                <Chip icon={<ClockIcon />} parsed={parsed} kind="time" onKeep={keepWords}>
                  {draft.allDay
                    ? "All day"
                    : `${draft.time} – ${draft.endTime}${draft.endDate !== draft.date ? " (next day)" : ""}`}
                </Chip>
                {draft.repeat && (
                  <Chip icon={<RepeatIcon />} parsed={parsed} kind="repeat" onKeep={keepWords}>
                    {repeatText(draft.repeat, draft.date)}
                  </Chip>
                )}
                <Chip icon={<UsersIcon />} parsed={parsed} kind="people" onKeep={keepWords}>
                  {whoLabel}
                </Chip>
              </ul>
              {note && <p className={styles.hint}>{note}</p>}
            </>
          ) : (
            <>
              <p className={styles.hint}>
                Write it as you would say it, in English or Portuguese: when (“tomorrow 8pm”, “sat”, “27-30 dec”)
                {someone ? <>, and who (“with @{someone}”, “@everyone”)</> : null}.
              </p>
              {formDraft && (
                <p className={styles.hint}>
                  You didn&rsquo;t finish {formDraft.title.trim() ? `“${formDraft.title.trim()}”` : "an event"}.{" "}
                  <button type="button" className={styles.link} onClick={() => onMore(null)}>
                    Carry on with it
                  </button>
                </p>
              )}
            </>
          )}
          <div className={styles.about}>
            <p role="status" data-kind={about?.kind}>
              {about?.text}
            </p>
            {canBeTomorrow && (
              <button type="button" className={styles.link} onClick={() => setInstead(datePlus(today, 1))}>
                Make it tomorrow
              </button>
            )}
          </div>
        </div>
        {left !== null && left.text === text && <DraftNote changedSince={false} onStartOver={startOver} />}
        {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
      </form>
    </Sheet>
  );
}
