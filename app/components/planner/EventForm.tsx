"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { newId } from "@/components/common/changes";
import { typesFirst } from "@/components/common/Dialog";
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
import type { RepeatScope } from "@/lib/event-repeats";
import { dropDraft, keepDraft, overNow, readDraft } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import { DateField } from "./DateField";
import { eventOf, fieldsOf, instantsOf, isFormFields, movedTo, startingAt, type FormFields } from "./event-form";
import { EventRepeatField, Select } from "./EventRepeatField";
import { MaskedField } from "./MaskedField";
import { MemberPicker } from "./MemberPicker";
import { loadEvents, type SavedEvent } from "./planner-data";
import styles from "./EventDialog.module.css";

const scopeNames: Record<RepeatScope, string> = {
  this: "Only this one",
  following: "This one and the ones after it",
  all: "All of them",
};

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

/**
 * The event form: what, when (on the clock of its time zone), how it repeats, for
 * whom, where, a link and notes. What is typed is kept in this browser until it is
 * saved or cancelled (lib/form-draft.ts), and stays in the form whatever someone
 * else does to the event meanwhile: moved, only what was changed here is saved over
 * it; deleted (`gone`), it can be saved as a new one.
 */
export function EventForm({
  event,
  gone,
  empty,
  start,
  group,
  userId,
  inBrowser,
  onRestart,
  onCancel,
  onSaved,
  onSave,
}: {
  /** The one changed, as it is now; none for a new one. */
  event?: CalendarEvent;
  /** Someone deleted it with the form open. */
  gone: boolean;
  /** A new event's fields with nothing typed in them. */
  empty: FormFields;
  /** What quick add read: over what was kept from before. */
  start?: FormFields;
  group: Group;
  userId: string;
  /** Hydrated: a draft and the time zones are only the browser's to know. */
  inBrowser: boolean;
  onRestart: () => void;
  onCancel: () => void;
  onSaved: () => void;
  /** Resolves once it is saved, or kept here to be sent later; rejects when it is refused. */
  onSave: (change: SavedEvent) => Promise<void>;
}) {
  // The event as the form opened with it: saving sends it too, so only what was changed here is changed,
  // over what someone else may have changed meanwhile (lib/events.ts, updateEvent).
  const [opened, setOpened] = useState(event);
  const [base] = useState(() => (event ? fieldsOf(event, group) : empty));
  const draftId = event?.id ?? "new";
  const [kept] = useState(() => {
    const draft = inBrowser && !start ? readDraft(userId, "event", draftId, isFormFields) : null;
    return draft && overNow(draft, base);
  });
  const [fields, setFields] = useState<FormFields>(start ?? kept?.fields ?? base);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  // Refused because it isn't there any more, before the calendar knew.
  const [refused, setRefused] = useState(false);
  const deleted = gone || refused;
  const set = (change: Partial<FormFields>) => setFields((now) => ({ ...now, ...change }));

  const saved = useRef(false);
  useEffect(() => {
    if (inBrowser && !saved.current) keepDraft(userId, "event", draftId, fields, base);
  }, [inBrowser, userId, draftId, fields, base]);

  // Edit event shows the form in a dialog already open: its title takes the focus then (where typesFirst), as
  // it does when a new event's dialog opens (Dialog, data-autofocus). Not with autoFocus, which the server
  // would render one way and a browser with a mouse another.
  const title = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (event && typesFirst()) title.current?.focus();
    // Once, as it shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const parts = (each: CalendarEvent) =>
    eventParts(
      each,
      group.members.map(({ id }) => id),
    );
  const changedMeanwhile =
    !!event &&
    !!opened &&
    !deleted &&
    !pending &&
    eventPartNames.some((part) => parts(event)[part] !== parts(opened)[part]);
  const { starts, ends } = instantsOf(fields);
  const away = !fields.allDay && fields.timeZone !== calendarZone;
  // One of a repeating event's dates, unless it was changed on its own: then it is only itself.
  const series = !deleted && opened?.series && !opened.series.changed ? opened.series : null;
  const isGame = !!opened?.sourceId;
  // One date alone doesn't repeat. Saved as a new event, it does if the form says so.
  const canRepeat = !isGame && (deleted || !opened?.series || (!!series && fields.scope !== "this"));

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const read = eventOf(fields);
    if ("error" in read) {
      setError(read.error);
      return;
    }
    const typed = read.event;
    setPending(true);
    try {
      if (!opened || deleted) await onSave({ kind: "addEvent", id: newId(), event: typed });
      else {
        const scope = series ? fields.scope : "this";
        await onSave({
          kind: "updateEvent",
          id: opened.id,
          // What only this one says isn't how the others repeat.
          event: opened.series && scope === "this" ? { ...typed, repeat: opened.repeat } : typed,
          was: withParts(opened, opened, () => false),
          sourceId: opened.sourceId,
          ...(opened.series && { series: opened.series }),
          ...(scope !== "this" && { scope }),
          ...(scope === "following" && { newId: newId() }),
        });
      }
      saved.current = true;
      dropDraft(userId, "event", draftId);
      onSaved();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (opened && status === 404) {
        setRefused(true);
        return;
      }
      const conflict = opened && status === 409;
      setError(
        `${(err as Error).message}${conflict ? " Save again to put yours, or Cancel to see it as it is now." : ""}`,
      );
      // Someone else changed the same part meanwhile: what the form opened with is, for the parts changed
      // here, the event as it is now. Saved again, they are put over it, knowingly.
      if (conflict) {
        const now = await loadEvents<CalendarEvent>(`/${opened.id}`).catch(() => null);
        if (now) {
          const members = group.members.map((member) => member.id);
          const [mine, before] = [typed, opened].map((each) => eventParts(each, members));
          setOpened({ ...now, ...withParts(opened, now, (part) => mine[part] !== before[part]) });
        }
      }
    } finally {
      setPending(false);
    }
  }

  const inLisbon = away && starts.length > 0 && ends.length > 0;
  const lisbon = inLisbon ? [localParts(starts[0]), localParts(ends[0])] : null;
  return (
    <form onSubmit={save} className={styles.form}>
      {kept && (
        <p className={styles.draft} role="status">
          {kept.changedSince
            ? "What you typed before. The event has changed since: check it before you save."
            : "What you typed before."}{" "}
          <button
            type="button"
            className={styles.inlineLink}
            onClick={() => {
              saved.current = true;
              dropDraft(userId, "event", draftId);
              onRestart();
            }}
          >
            Start again
          </button>
        </p>
      )}
      {deleted && (
        <Alert>
          This event has been deleted. What you typed is still here: save it as a new event to put it back in the
          calendar.
        </Alert>
      )}
      {changedMeanwhile && !error && (
        <p className={styles.draft} role="status">
          This event has just been changed on another device. Save keeps that, and changes only what you changed here.
        </p>
      )}
      {error && <Alert>{error}</Alert>}
      <fieldset disabled={pending}>
        {series && (
          <fieldset className={styles.scopes}>
            <legend>Which ones to change?</legend>
            {(["this", "following", "all"] as const).map((scope) => (
              <label key={scope}>
                <input
                  type="radio"
                  name="scope"
                  checked={fields.scope === scope}
                  onChange={() => set({ scope, ...(scope === "this" && { repeat: base.repeat }) })}
                />
                <span>{scopeNames[scope]}</span>
              </label>
            ))}
          </fieldset>
        )}
        {/* Not focused on a touch screen, where the keyboard would come up over the form before it's seen. */}
        <label>
          Event title
          <input
            name="title"
            required
            maxLength={200}
            value={fields.title}
            onChange={(e) => set({ title: e.target.value })}
            ref={title}
            data-autofocus
          />
        </label>
        {/* When: All day, then the start and the end, each a date and (unless all day) a time. */}
        <div className={styles.when}>
          <label className={styles.switchRow}>
            <span>All day</span>
            <input
              type="checkbox"
              role="switch"
              className={styles.switch}
              checked={fields.allDay}
              onChange={(e) => set({ allDay: e.target.checked })}
            />
          </label>
          <div className={styles.whenRow} role="group" aria-label="Starts">
            <span className={styles.whenLabel} aria-hidden="true">
              Starts
            </span>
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
                  className={`${styles.masked} ${styles.time}`}
                />
              )}
            </span>
          </div>
          <div className={styles.whenRow} role="group" aria-label="Ends">
            <span className={styles.whenLabel} aria-hidden="true">
              Ends
            </span>
            <span className={styles.chips}>
              <DateField label="End date" value={fields.endDate} onChange={(endDate) => set({ endDate })} />
              {!fields.allDay && (
                <MaskedField
                  kind="time"
                  label="End time"
                  value={fields.endTime}
                  onChange={(endTime) => set({ endTime })}
                  className={`${styles.masked} ${styles.time}`}
                />
              )}
            </span>
          </div>
          {!fields.allDay && (
            <label className={styles.zoneRow}>
              <span>Time zone</span>
              <Select value={fields.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
                <option value={calendarZone}>Lisbon</option>
                {/* The rest once in the browser: the server's list may not be the same. */}
                {inBrowser
                  ? zonesFor(fields.timeZone).map(([region, zones]) => (
                      <optgroup key={region} label={region}>
                        {zones
                          .filter((zone) => zone !== calendarZone)
                          .map((zone) => (
                            <option key={zone} value={zone}>
                              {zoneCity(zone)}
                            </option>
                          ))}
                      </optgroup>
                    ))
                  : away && <option value={fields.timeZone}>{zoneCity(fields.timeZone)}</option>}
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
          <label>
            Start occurrence
            <Select value={fields.startAgain ? "1" : "0"} onChange={(e) => set({ startAgain: e.target.value === "1" })}>
              <option value="0">First occurrence (summer time)</option>
              <option value="1">Second occurrence (standard time)</option>
            </Select>
          </label>
        )}
        {ends.length > 1 && (
          <label>
            End occurrence
            <Select value={fields.endAgain ? "1" : "0"} onChange={(e) => set({ endAgain: e.target.value === "1" })}>
              <option value="0">First occurrence (summer time)</option>
              <option value="1">Second occurrence (standard time)</option>
            </Select>
          </label>
        )}
        {canRepeat && (
          <EventRepeatField
            value={fields.repeat}
            date={fields.startDate}
            first={!series}
            onChange={(repeat) => set({ repeat })}
          />
        )}
        {series && fields.scope !== "this" && (
          <p className={ui.muted}>If the days change, those changed or deleted on their own start over.</p>
        )}
        <MemberPicker
          legend="Who?"
          name="assignee"
          members={group.members}
          multiple
          values={fields.who}
          onChangeMany={(who) => set({ who })}
        />
        <label>
          Place
          <input
            value={fields.place}
            maxLength={200}
            autoComplete="off"
            onChange={(e) => set({ place: e.target.value })}
          />
        </label>
        <label>
          Link
          <input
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
        <label>
          Notes
          <textarea rows={3} maxLength={5000} value={fields.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>
        <div className={ui.actions}>
          <Button variant="primary" type="submit" busy={pending}>
            {pending ? "Saving…" : deleted ? "Save as a new event" : "Save"}
          </Button>
          <Button
            onClick={() => {
              saved.current = true;
              dropDraft(userId, "event", draftId);
              onCancel();
            }}
          >
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
