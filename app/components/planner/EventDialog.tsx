"use client";
import { useState, useSyncExternalStore } from "react";
import { Dialog } from "@/components/common/Dialog";
import {
  CalendarIcon,
  ChevronDownIcon,
  ClockIcon,
  CloseIcon,
  ExternalIcon,
  NoteIcon,
  PinIcon,
  RepeatIcon,
} from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  dateLabel,
  eventDates,
  eventFor,
  followedCalendar,
  localParts,
  timesThere,
  type CalendarEvent,
} from "@/lib/calendar";
import { googleCalendarLink } from "@/lib/calendar-file";
import { repeatText, type RepeatScope } from "@/lib/event-repeats";
import { overNow, readDraft } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import { Linked, safeLink } from "@/lib/linkify";
import { memberName } from "@/lib/names";
import { fieldsOf, isFormFields, newFields, withDraft, type EventDraft } from "./event-form";
import { EventForm } from "./EventForm";
import type { SavedEvent } from "./planner-data";
import dialog from "./CalendarDialog.module.css";
import styles from "./EventDialog.module.css";

/** "12 Nov (Wed)": the date first, its weekday after it; with the year when it isn't this one ("12 Nov 2027 (Fri)"). */
export function shortDate(date: string) {
  const thisYear = date.slice(0, 4) === localParts(new Date()).date.slice(0, 4);
  return `${dateLabel(date, { day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }) })} (${dateLabel(date, { weekday: "short" })})`;
}

const noSubscription = () => () => {};

/**
 * An event's dialog: what it is (who it's for, when, where, its link and notes),
 * its exports, Edit event and Delete event; or the form (EventForm), Create a new
 * event. A date of a repeating event asks which ones are deleted. Deleting closes
 * it and leaves the Undo to the calendar (onDelete).
 */
export function EventDialog({
  event,
  gone = false,
  date,
  time,
  draft,
  group,
  userId,
  onClose,
  onSave,
  onDelete,
}: {
  /** The event as it is now, or as it last was when it is `gone`. */
  event?: CalendarEvent;
  /** Someone deleted it while it was open here. */
  gone?: boolean;
  /** A new event's day, and its start time (09:00 when not given). */
  date: string;
  time?: string;
  /** A new event as quick add read it (its More options): the form starts from it. */
  draft?: EventDraft;
  group: Group;
  userId: string;
  onClose: () => void;
  /** Resolves once it is saved, or kept here to be sent later; rejects when it is refused. */
  onSave: (change: SavedEvent) => Promise<void>;
  onDelete: (event: CalendarEvent, scope: RepeatScope) => void;
}) {
  const [editing, setEditing] = useState(!event);
  // Shown again by Start again, from nothing: not what quick add read either.
  const [attempt, setAttempt] = useState(0);
  // The server renders the form of a page loaded on it, without the draft: it comes in once hydrated.
  const inBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const empty = newFields(date, time, userId);
  return (
    <Dialog className={dialog.dialog} aria-labelledby="event-heading" onClose={onClose} keepTyped={editing}>
      <div className={dialog.dialogBody}>
        <div className={dialog.dialogHeader}>
          <h2 id="event-heading">{editing ? (event ? "Edit event" : "Create a new event") : event?.title}</h2>
          <button type="button" className={dialog.close} aria-label="Close event" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {editing ? (
          <EventForm
            key={`${inBrowser}:${attempt}`}
            event={event}
            gone={gone}
            empty={empty}
            start={draft && !attempt ? withDraft(empty, draft) : undefined}
            group={group}
            userId={userId}
            inBrowser={inBrowser}
            onRestart={() => setAttempt((n) => n + 1)}
            onCancel={() => (event && !gone ? setEditing(false) : onClose())}
            onSaved={onClose}
            onSave={onSave}
          />
        ) : (
          event && (
            <Details
              event={event}
              gone={gone}
              group={group}
              unsaved={inBrowser && hasDraft(event, group, userId)}
              onEdit={() => setEditing(true)}
              onDelete={onDelete}
            />
          )
        )}
      </div>
    </Dialog>
  );
}

/** Whether something typed in its form, and not saved, is still here. */
function hasDraft(event: CalendarEvent, group: Group, userId: string): boolean {
  const draft = readDraft(userId, "event", event.id, isFormFields);
  return !!draft && !!overNow(draft, fieldsOf(event, group));
}

/** One or two days, as text: "12 Nov (Wed) – 14 Nov (Fri)". */
function Days({ from, to }: { from: string; to: string }) {
  return (
    <span>
      <time dateTime={from}>{shortDate(from)}</time>
      {from !== to && (
        <>
          {" "}
          – <time dateTime={to}>{shortDate(to)}</time>
        </>
      )}
    </span>
  );
}

function Details({
  event,
  gone,
  group,
  unsaved,
  onEdit,
  onDelete,
}: {
  event: CalendarEvent;
  gone: boolean;
  group: Group;
  unsaved: boolean;
  onEdit: () => void;
  onDelete: (event: CalendarEvent, scope: RepeatScope) => void;
}) {
  const [asking, setAsking] = useState(false);
  const names = new Map(group.members.map((m) => [m.id, memberName(m)]));
  const days = eventDates(event);
  const [start, end] = event.allDay ? [days.start, days.end] : [localParts(event.startsAt), localParts(event.endsAt)];
  // On the clock where it is, when that isn't Lisbon's: first, as that is the one looked at there.
  const there = timesThere(event);
  const [first, last] = there ? [there.start, there.end] : [start, end];
  // Who it's for, as the calendar shows it: their color, half and half for two people or more.
  const colors = event.isGroup
    ? []
    : event.assigneeIds.flatMap((id) => group.members.find((m) => m.id === id)?.color ?? []);
  const followed = followedCalendar(event);
  const forWhom = followed ? followed.name : eventFor(event, names);
  const { series } = event;
  const link = event.link && safeLink(event.link);
  return (
    <div className={styles.details}>
      {gone && <Alert>This event has just been deleted.</Alert>}
      {unsaved && !gone && (
        <p className={styles.draft} role="status">
          You changed something here and didn&rsquo;t save it. Edit event brings it back.
        </p>
      )}
      {/* Who, when, where: each a line after its mark (the first member's color, or the icons). */}
      <div className={styles.whenDetails}>
        <p>
          <span
            className={styles.assigneeDot}
            data-split={colors.length > 1 || undefined}
            style={
              {
                "--event-color": followed?.color ?? colors[0] ?? "var(--muted)",
                "--event-color-2": colors[1] ?? colors[0],
              } as React.CSSProperties
            }
            aria-hidden="true"
          />
          <span>{forWhom}</span>
        </p>
        <p>
          <CalendarIcon />
          <Days from={first.date} to={last.date} />
        </p>
        <p>
          <ClockIcon />
          {event.allDay ? (
            <span>All day</span>
          ) : (
            <span>
              <time dateTime={event.startsAt}>{first.time}</time> –{" "}
              <time dateTime={event.endsAt}>
                {first.date !== last.date && `${shortDate(last.date)}, `}
                {last.time}
              </time>
              {there && ` in ${there.city}`}
              {there && (
                <span className={styles.inLisbon}>
                  {start.date !== there.start.date && `${shortDate(start.date)}, `}
                  {start.time} – {end.time} in Lisbon
                </span>
              )}
            </span>
          )}
        </p>
        {event.repeat && (
          <p>
            <RepeatIcon />
            <span>{repeatText(event.repeat, series?.day ?? first.date)}</span>
          </p>
        )}
        {series?.changed && (
          <p>
            <RepeatIcon />
            <span>One of an event that repeats, changed on its own.</span>
          </p>
        )}
        {event.place && (
          <p>
            <PinIcon />
            <span className={styles.written}>
              <Linked text={event.place} />
            </span>
          </p>
        )}
        {link && (
          <p>
            <ExternalIcon />
            <a className={styles.written} href={link} target="_blank" rel="noopener noreferrer nofollow">
              {link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
            </a>
          </p>
        )}
        {event.notes && (
          <p className={styles.notes}>
            <NoteIcon />
            <span className={styles.written}>
              <Linked text={event.notes} />
            </span>
          </p>
        )}
      </div>
      {/* This event only, in one button: to Google Calendar, or as a file for Apple's, Outlook or
          any other calendar. Settings has the whole calendar, as a subscription. */}
      {!gone && (
        <details className={styles.addTo}>
          <summary className={ui.button}>
            <CalendarIcon />
            Add to my calendar
            <ChevronDownIcon />
          </summary>
          <ul>
            <li>
              <a href={googleCalendarLink(event, forWhom)} target="_blank" rel="noopener noreferrer">
                Google Calendar
                <ExternalIcon />
              </a>
            </li>
            <li>
              <a href={`/api/planner/events/${event.id}/export`} download>
                Apple or Outlook (.ics)
              </a>
            </li>
          </ul>
        </details>
      )}
      {gone ? null : event.calendar ? (
        // The next check would put a change back.
        <p className={ui.muted}>
          {event.calendar.kind === "holidays"
            ? "A national holiday. Group settings can take them off the calendar."
            : "From a calendar your group follows, so it can only be changed there."}
        </p>
      ) : asking ? (
        <div className={ui.confirm} role="group" aria-labelledby="delete-which">
          <p id="delete-which">This event repeats. Which ones do you want to delete?</p>
          <div className={ui.actions}>
            <Button variant="remove" onClick={() => onDelete(event, "this")}>
              Only this one
            </Button>
            <Button variant="remove" onClick={() => onDelete(event, "following")}>
              This one and the ones after it
            </Button>
            <Button variant="remove" onClick={() => onDelete(event, "all")}>
              All of them
            </Button>
            <Button onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className={ui.actions}>
          <Button variant="primary" onClick={onEdit}>
            Edit event
          </Button>
          <Button
            variant="remove"
            // One changed on its own is only itself.
            onClick={() => (series && !series.changed ? setAsking(true) : onDelete(event, "this"))}
          >
            Delete event
          </Button>
        </div>
      )}
    </div>
  );
}
