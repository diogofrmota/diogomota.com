"use client";
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { newId } from "@/components/common/changes";
import { typesFirst } from "@/components/common/Dialog";
import { useOnce } from "@/components/common/form-guards";
import { ClockIcon, NoteIcon, PinIcon, RepeatIcon } from "@/components/common/icons";
import { DraftNote, FormFooter, Switch } from "@/components/common/parts";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { ApiError } from "@/lib/api-request";
import {
  calendarZone,
  eventPartNames,
  eventParts,
  localParts,
  withParts,
  zoneCity,
  type CalendarEvent,
} from "@/lib/calendar";
import { occurrenceOf, repeatText } from "@/lib/event-repeats";
import { dropDraft, keepDraft, overNow, readDraft } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { ownDates, startOverText } from "./calendar-move";
import { movedTo as whereMoved } from "./calendar-open";
import { DateField } from "./DateField";
import {
  changedBoth,
  draftOn,
  eventOf,
  fieldsOf,
  instantsOf,
  isFormFields,
  movedTo,
  partOf,
  samePart,
  startingAt,
  type FormFields,
  type FormPart,
} from "./event-form";
import { dayOf, inFoot, shortDate } from "./EventParts";
import { EventRepeatField } from "./EventRepeatField";
import { Scope } from "./EventScope";
import { MaskedField } from "./MaskedField";
import { MemberPicker } from "./MemberPicker";
import { loadEvents, type SavedEvent } from "./planner-data";
import { Select } from "./RepeatField";
import styles from "./EventForm.module.css";

/** Every zone the browser knows, by its part of the world; the event's own too, if it calls it something else. */
function zonesFor(zone: string): [string, string[]][] {
  const known = Intl.supportedValuesOf("timeZone").filter((each) => each.includes("/"));
  const byRegion = new Map<string, string[]>();
  for (const each of known.includes(zone) || zone === calendarZone ? known : [zone, ...known]) {
    const region = each.split("/")[0];
    byRegion.set(region, [...(byRegion.get(region) ?? []), each]);
  }
  return [...byRegion];
}

/** What most events don't have: behind a button each, until it is asked for or filled in. */
const extras = [
  { part: "repeat", label: "Repeat", icon: <RepeatIcon /> },
  { part: "place", label: "Place", icon: <PinIcon /> },
  { part: "notes", label: "Notes", icon: <NoteIcon /> },
  { part: "timeZone", label: "Time zone", icon: <ClockIcon /> },
] as const;
type Extra = (typeof extras)[number]["part"];
const partNames: Record<FormPart, string> = {
  title: "Title",
  when: "When",
  who: "Who",
  repeat: "Repeat",
  place: "Place",
  link: "Link",
  notes: "Notes",
};

/** Grows with what is typed in it, in browsers that don't do it by themselves (field-sizing). */
function useGrowing(value: string) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const at = field.current;
    if (!at || CSS.supports("field-sizing", "content")) return;
    at.style.height = "auto";
    at.style.height = `${at.scrollHeight}px`;
  }, [value]);
  return field;
}

/**
 * The event form: what, when (on the clock of its time zone) and for whom, then what
 * else it has: how it repeats, where, and notes. A link is there only in an event that
 * came with one (imported): none is added here. What is typed is kept in this browser
 * until it is saved or started over (lib/form-draft.ts), and stays in the form whatever
 * someone else does to the event meanwhile: moved, only what was changed here is saved
 * over it; deleted (`gone`), it can be saved as a new one.
 */
export function EventForm({
  event,
  gone,
  next,
  keptAs,
  empty,
  start,
  group,
  userId,
  foot,
  onRestart,
  onSave,
}: {
  /** The one changed, as it is now; none for a new one. */
  event?: CalendarEvent;
  /** Someone deleted it with the form open. */
  gone: boolean;
  /** Its series is on other days now: its nearest date, which takes what was typed. */
  next?: CalendarEvent;
  /** What is typed is kept under: the event's id, or "new", without it. */
  keptAs?: string;
  /** A new event's fields with nothing typed in them. */
  empty: FormFields;
  /** What a new one starts from instead, and not from what was kept: what was typed in one deleted meanwhile. */
  start?: FormFields;
  group: Group;
  userId: string;
  /** The sheet's, for Save (EventParts.tsx, inFoot). */
  foot: HTMLElement | null;
  onRestart: () => void;
  /** Closes it once it is saved, or kept here to be sent later; rejects when it is refused. */
  onSave: (change: SavedEvent, isOpen: () => boolean) => Promise<void>;
}) {
  // The event as the form opened with it: saving sends it too, so only what was changed here is changed,
  // over what someone else may have changed meanwhile (lib/events.ts, updateEvent).
  const [opened, setOpened] = useState(event);
  const [base, setBase] = useState(() => (event ? fieldsOf(event, group) : empty));
  const [draftId] = useState(keptAs ?? event?.id ?? "new");
  const [kept] = useState(() => {
    const draft = start ? null : readDraft(userId, "event", draftId, isFormFields);
    const over = draft && overNow(event ? draft : draftOn(draft, base), base);
    return over && { ...over, both: event ? changedBoth(draft!, base) : [] };
  });
  const [fields, setFields] = useState<FormFields>(start ?? kept?.fields ?? base);
  // What someone else changed too: theirs is shown beside yours, until either is chosen.
  const [theirs, setTheirs] = useState<{ now: FormFields; parts: FormPart[] }>({ now: base, parts: kept?.both ?? [] });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  // Refused because it isn't there any more, before the calendar knew: gone, or on other days.
  const [refused, setRefused] = useState(false);
  const [found, setFound] = useState<CalendarEvent>();
  const moved = next ?? found;
  // What was typed, over its nearest date: that is the event from now on.
  if (moved && opened && opened.id !== moved.id) {
    const now = fieldsOf(moved, group);
    const scope = fields.scope;
    setFields({ ...(overNow({ fields, base }, now)?.fields ?? now), scope });
    setBase(now);
    setOpened(moved);
  }
  const deleted = (gone || refused) && !moved;
  const set = (change: Partial<FormFields>) => setFields((now) => ({ ...now, ...change }));
  const once = useOnce();
  const id = useId();
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const saved = useRef(false);
  const lastKept = useRef<string | null>(null);
  const readKept = useEffectEvent(() => readDraft(userId, "event", draftId, isFormFields));
  useEffect(() => {
    if (saved.current) return;
    keepDraft(userId, "event", draftId, fields, base);
    lastKept.current = JSON.stringify(readKept());
  }, [userId, draftId, fields, base]);
  // An earlier save of it was refused with this open: what was typed then was put back in what is kept
  // (eventChanges, onRefused), and is in the form again too.
  const takeBack = useEffectEvent(() => {
    const draft = event && !saved.current ? readKept() : null;
    if (!event || !draft || JSON.stringify(draft) === lastKept.current) return;
    const now = fieldsOf(event, group);
    setOpened(event);
    setBase(now);
    setFields(overNow(draft, now)?.fields ?? now);
    setTheirs({ now, parts: changedBoth(draft, now) });
  });
  useEffect(() => takeBack(), [event]);

  // Shown in a sheet already open (Edit event, Start over), its title takes the focus then (where typesFirst), as
  // it does when a new event's sheet opens (Dialog, data-autofocus); else the sheet's heading.
  const title = useGrowing(fields.title);
  useEffect(() => {
    if (document.activeElement === title.current) return;
    if (typesFirst()) title.current?.focus();
    else title.current?.closest("dialog")?.querySelector<HTMLElement>("h2")?.focus();
    // Once, as it shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parts = (each: CalendarEvent) =>
    eventParts(
      each,
      group.members.map((one) => one.id),
    );
  const changedMeanwhile =
    !!event &&
    !!opened &&
    !deleted &&
    !moved &&
    !pending &&
    eventPartNames.some((part) => parts(event)[part] !== parts(opened)[part]);
  const { starts, ends } = instantsOf(fields);
  const away = !fields.allDay && fields.timeZone !== calendarZone;
  // One of a repeating event's dates, unless it was changed on its own: then it is only itself.
  const target = moved ?? opened;
  const series = !deleted && target?.series && !target.series.changed ? target.series : null;
  const isGame = !!opened?.sourceId;
  // One date alone doesn't repeat. Saved as a new event, it does if the form says so.
  const canRepeat = !isGame && (deleted || !opened?.series || (!!series && fields.scope !== "this"));

  // What is asked for stays open, whatever is in it; the rest behind its button.
  const [asked, setAsked] = useState<readonly Extra[]>([]);
  const has: Record<Extra, boolean> = {
    repeat: !!fields.repeat,
    place: !!fields.place,
    notes: !!fields.notes,
    timeZone: fields.timeZone !== calendarZone,
  };
  const [first] = useState(has);
  const [hadLink] = useState(!!fields.link);
  const can = (part: Extra) => (part === "repeat" ? canRepeat : part !== "timeZone" || !fields.allDay);
  const shows = (part: Extra) => can(part) && (first[part] || has[part] || asked.includes(part));
  const form = useRef<HTMLFormElement>(null);
  const lastAsked = asked.at(-1);
  // Asked for, it takes the focus from the button it takes the place of.
  useEffect(() => {
    if (lastAsked)
      form.current?.querySelector<HTMLElement>(`[data-extra="${lastAsked}"] :is(input, select, textarea)`)?.focus();
  }, [lastAsked]);

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!fields.title.trim()) {
      setError("Enter a title.");
      title.current?.focus();
      return;
    }
    const read = eventOf(fields);
    if ("error" in read) {
      setError(read.error);
      return;
    }
    once(() => void send(read.event));
  }
  async function send(typed: SavedEvent["event"]) {
    setPending(true);
    // The change has it from here on, and puts it back if it is refused: opened again meanwhile, the form
    // doesn't offer what is on its way.
    saved.current = true;
    dropDraft(userId, "event", draftId);
    const draft = { userId, form: "event" as const, id: draftId, fields, base };
    try {
      if (!opened || !target || deleted)
        await onSave({ kind: "addEvent", id: newId(), event: typed, draft }, () => isOpen.current);
      else {
        const scope = series ? fields.scope : "this";
        await onSave(
          {
            kind: "updateEvent",
            id: target.id,
            // What only this one says isn't how the others repeat.
            event: target.series && scope === "this" ? { ...typed, repeat: opened.repeat } : typed,
            was: withParts(opened, opened, () => false),
            sourceId: opened.sourceId,
            ...(target.series && { series: target.series }),
            ...(scope !== "this" && { scope }),
            ...(scope === "following" && { newId: newId() }),
            draft,
          },
          () => isOpen.current,
        );
      }
    } catch (err) {
      if (!isOpen.current) return;
      saved.current = false;
      keepDraft(userId, "event", draftId, fields, base);
      lastKept.current = JSON.stringify(readDraft(userId, "event", draftId, isFormFields));
      const status = err instanceof ApiError ? err.status : 0;
      if (opened && status === 404) await notThere();
      else await refuse(err as Error, status === 409 && typed);
      setPending(false);
      once.again();
    }
  }
  async function refuse(err: Error, conflict: SavedEvent["event"] | false) {
    // Someone else changed the same part meanwhile: what the form opened with is, for the parts changed
    // here, the event as it is now. Saved again, they are put over it, knowingly.
    const now = conflict && target && (await loadEvents<CalendarEvent>(`/${target.id}`).catch(() => null));
    if (now && opened) {
      const members = group.members.map((member) => member.id);
      const [mine, before] = [conflict, opened].map((each) => eventParts(each, members));
      setOpened({ ...now, ...withParts(opened, now, (part) => mine[part] !== before[part]) });
      const their = fieldsOf(now, group);
      setTheirs({ now: their, parts: changedBoth({ fields, base }, their) });
    }
    setError(`${err.message}${conflict ? " Save again to put yours, or close this to see it as it is now." : ""}`);
  }
  /** Not there under its day: deleted, or its series is on other days now, and its nearest date takes what was typed. */
  async function notThere() {
    const date = opened && occurrenceOf(opened.id);
    try {
      const now = date && (await loadEvents<CalendarEvent>(`/${date.id}`));
      const at = now && whereMoved(now, date.day);
      if (at) setFound(at);
      else setRefused(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setRefused(true);
      else setError((err as Error).message);
    }
  }

  /** A part of the form in words. */
  function said(form: FormFields, part: FormPart): string {
    if (part === "when") {
      const [from, to] = [form.startDate, form.endDate].map((day) => shortDate(day));
      if (form.allDay) return from === to ? `${from}, all day` : `${from} – ${to}`;
      const there = form.timeZone === calendarZone ? "" : ` in ${zoneCity(form.timeZone)}`;
      return `${from}, ${form.startTime} – ${from === to ? "" : `${to}, `}${form.endTime}${there}`;
    }
    if (part === "who")
      return (
        new Intl.ListFormat("en-GB").format(group.members.filter(({ id }) => form.who.includes(id)).map(memberName)) ||
        "nobody"
      );
    if (part === "repeat") return form.repeat ? repeatText(form.repeat, form.startDate) : "doesn’t repeat";
    return form[part].trim() || "empty";
  }
  const own = target && series ? ownDates(target, fields.scope) : 0;

  const inLisbon = away && starts.length > 0 && ends.length > 0;
  const lisbon = inLisbon ? [localParts(starts[0]), localParts(ends[0])] : null;
  const buttons = extras.filter(({ part }) => can(part) && !shows(part));
  return (
    <form ref={form} id={id} onSubmit={save} className={styles.form}>
      {kept && (
        <DraftNote
          // A new one has nothing to have changed.
          changedSince={!!event && kept.changedSince}
          onStartOver={() => {
            saved.current = true;
            dropDraft(userId, "event", draftId);
            onRestart();
          }}
        />
      )}
      {deleted && (
        <Alert>
          This event has been deleted. What you typed is still here: save it as a new event to put it back in the
          calendar.
        </Alert>
      )}
      {moved && (
        <Alert>
          These events are on other days now. Save changes the nearest one, on {shortDate(dayOf(moved))}, with what you
          changed here.
        </Alert>
      )}
      {changedMeanwhile && !error && (
        <p className={styles.said} role="status">
          This event has just been changed on another device. Save keeps that, and changes only what you changed here.
        </p>
      )}
      {error && <Alert>{error}</Alert>}
      {!deleted &&
        theirs.parts
          .filter((part) => !samePart(fields, theirs.now, part))
          .map((part) => (
            <div key={part} className={styles.clash}>
              <p id={`${id}-${part}`}>
                <strong>{partNames[part]}: someone else’s is</strong> <span>{said(theirs.now, part)}</span>
              </p>
              <Button aria-describedby={`${id}-${part}`} onClick={() => set(partOf(theirs.now, part))}>
                Use that
              </Button>
            </div>
          ))}
      <fieldset disabled={pending}>
        {/* Focused on a touch screen only when it is opened to type in (the +, holdKeyboard): else the keyboard
            would come up over the form before it's seen. */}
        <textarea
          ref={title}
          className={styles.title}
          aria-label="Event title"
          placeholder="Title"
          rows={1}
          required
          maxLength={200}
          value={fields.title}
          enterKeyHint="done"
          data-autofocus
          onChange={(e) => set({ title: e.target.value.replace(/\s*\n\s*/g, " ") })}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }}
        />
        {/* When: All day, then the start and the end, each a date and (unless all day) a time. */}
        <div className={styles.when}>
          <label className={styles.switchRow}>
            <span>All day</span>
            <Switch checked={fields.allDay} onChange={(allDay) => set({ allDay })} />
          </label>
          <div className={styles.whenRow} role="group" aria-label="Starts">
            <span aria-hidden="true">Starts</span>
            <span className={styles.chips}>
              <DateField
                label="Start date"
                value={fields.startDate}
                onChange={(date) => setFields((now) => movedTo(now, date))}
              />
              {!fields.allDay && (
                <MaskedField
                  kind="time"
                  label="Start time"
                  value={fields.startTime}
                  onChange={(time) => setFields((now) => startingAt(now, time))}
                  className={styles.time}
                />
              )}
            </span>
          </div>
          <div className={styles.whenRow} role="group" aria-label="Ends">
            <span aria-hidden="true">Ends</span>
            <span className={styles.chips}>
              <DateField label="End date" value={fields.endDate} onChange={(endDate) => set({ endDate })} />
              {!fields.allDay && (
                <MaskedField
                  kind="time"
                  label="End time"
                  value={fields.endTime}
                  onChange={(endTime) => set({ endTime })}
                  className={styles.time}
                />
              )}
            </span>
          </div>
          {shows("timeZone") && (
            <label className={styles.whenRow} data-extra="timeZone">
              <span>Time zone</span>
              <Select value={fields.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
                <option value={calendarZone}>Lisbon</option>
                {zonesFor(fields.timeZone).map(([region, zones]) => (
                  <optgroup key={region} label={region}>
                    {zones
                      .filter((zone) => zone !== calendarZone)
                      .map((zone) => (
                        <option key={zone} value={zone}>
                          {zoneCity(zone)}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            </label>
          )}
        </div>
        {lisbon && (
          <p className={ui.muted} aria-live="polite">
            In Lisbon that is {lisbon[0].time} – {lisbon[1].time}
            {lisbon[0].date > fields.startDate && ", the next day"}
            {lisbon[0].date < fields.startDate && ", the day before"}.
          </p>
        )}
        {starts.length > 1 && (
          <label className={styles.field}>
            Start occurrence
            <Select value={fields.startAgain ? "1" : "0"} onChange={(e) => set({ startAgain: e.target.value === "1" })}>
              <option value="0">First occurrence (summer time)</option>
              <option value="1">Second occurrence (standard time)</option>
            </Select>
          </label>
        )}
        {ends.length > 1 && (
          <label className={styles.field}>
            End occurrence
            <Select value={fields.endAgain ? "1" : "0"} onChange={(e) => set({ endAgain: e.target.value === "1" })}>
              <option value="0">First occurrence (summer time)</option>
              <option value="1">Second occurrence (standard time)</option>
            </Select>
          </label>
        )}
        <MemberPicker
          legend="Who?"
          name="assignee"
          members={group.members}
          multiple
          values={fields.who}
          onChangeMany={(who) => set({ who })}
        />
        {shows("repeat") && (
          <div className={styles.group} data-extra="repeat">
            <EventRepeatField
              value={fields.repeat}
              date={fields.startDate}
              first={!series}
              onChange={(repeat) => set({ repeat })}
            />
          </div>
        )}
        {shows("place") && (
          <label className={styles.field} data-extra="place">
            Place
            <input
              className={ui.input}
              value={fields.place}
              maxLength={200}
              autoComplete="off"
              onChange={(e) => set({ place: e.target.value })}
            />
          </label>
        )}
        {shows("notes") && (
          <label className={styles.field} data-extra="notes">
            Notes
            <textarea
              className={`${ui.input} ${styles.notes}`}
              rows={3}
              maxLength={5000}
              value={fields.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </label>
        )}
        {(hadLink || fields.link) && (
          <label className={styles.field}>
            Link
            <input
              className={ui.input}
              value={fields.link}
              maxLength={2000}
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="https://"
              onChange={(e) => set({ link: e.target.value })}
            />
          </label>
        )}
        {buttons.length > 0 && (
          <div className={styles.extras} role="group" aria-label="Add to it">
            {buttons.map(({ part, label, icon }) => (
              <button key={part} type="button" onClick={() => setAsked((now) => [...now, part])}>
                {icon}
                {label}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      {inFoot(
        foot,
        <>
          {series && (
            <Scope
              value={fields.scope}
              onChange={(scope) => set({ scope, ...(scope === "this" && { repeat: base.repeat }) })}
              note={own ? `If the days change, ${startOverText(own)}.` : ""}
            />
          )}
          <FormFooter form={id} save={deleted ? "Save as a new event" : "Save"} busy={pending} />
        </>,
      )}
    </form>
  );
}
