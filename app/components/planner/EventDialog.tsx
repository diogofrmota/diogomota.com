"use client";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useChanges } from "@/components/common/changes";
import { Dialog } from "@/components/common/Dialog";
import {
  CalendarIcon,
  ClockIcon,
  DownloadIcon,
  ExternalIcon,
  MoreIcon,
  NoteIcon,
  PinIcon,
  RepeatIcon,
  TrashIcon,
} from "@/components/common/icons";
import { IconButton } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { EmptyState, FailedState, Loading, OfflineState, SkeletonRows } from "@/components/common/States";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { eventDates, eventFor, followedCalendar, localParts, timesThere, type CalendarEvent } from "@/lib/calendar";
import { googleCalendarLink } from "@/lib/calendar-file";
import { daysText, daysUntil } from "@/lib/countdown";
import { occurrenceOf, repeatText, type RepeatScope } from "@/lib/event-repeats";
import { dropDraft, keepDraft, overNow, readDraft } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import { Linked, safeLink } from "@/lib/linkify";
import { memberName } from "@/lib/names";
import { everyoneIn } from "./parts/member-color";
import { canMove, type Times } from "./calendar-move";
import type { Absent } from "./calendar-open";
import { EventPeople } from "./CalendarEvent";
import { fieldsOf, isFormFields, newFields, withDraft, type EventDraft, type FormFields } from "./event-form";
import { EventForm } from "./EventForm";
import { EventMove } from "./EventMove";
import { dayOf, inFoot, Line, shortDate } from "./EventParts";
import { pinChanges, pinsQuery, type SavedEvent } from "./planner-data";
import { shownGroup } from "./shown-group";
import { useToday } from "./useToday";
import styles from "./EventDialog.module.css";

type Mode = "view" | "edit" | "move";

/**
 * An event's page: what, when, where and who, with Edit event, Move, and under ⋯ its
 * exports and Delete event; or its form (EventForm), or a new one's; or where to move it
 * (EventMove). Opened from a link, it says so while it loads, and when it isn't there.
 * Deleting closes it and leaves the Undo to the calendar (onDelete), as moving does.
 */
export function EventDialog({
  id,
  event,
  editing = false,
  absent,
  gone = false,
  next,
  date,
  time,
  draft,
  group,
  userId,
  onClose,
  onSave,
  onMove,
  onDelete,
  onOpen,
}: {
  /** The one asked for; none for a new one. */
  id: string | null;
  /** Opens on its form: what was typed in it wasn't saved. */
  editing?: boolean;
  /** The event as it is now, or as it last was when it is `gone`; none for a new one. */
  event?: CalendarEvent;
  /** One asked for that isn't here (calendar-open.ts). */
  absent: Absent | null;
  /** Someone deleted it while it was open here. */
  gone?: boolean;
  /** Its series was moved while it was open here: its nearest date. */
  next?: CalendarEvent;
  /** A new event's day, and its start time (09:00 when not given). */
  date: string;
  time?: string;
  /** A new event as quick add read it (its More options): the form starts from it. */
  draft?: EventDraft;
  group: Group;
  userId: string;
  onClose: () => void;
  /** Resolves once it is saved, or kept here to be sent later; rejects when it is refused. `isOpen`: whether the form still is. */
  onSave: (change: SavedEvent, isOpen: () => boolean) => Promise<void>;
  onMove: (event: CalendarEvent, times: Times | null, scope: RepeatScope) => void;
  onDelete: (event: CalendarEvent, scope: RepeatScope) => void;
  onOpen: (event: CalendarEvent) => void;
}) {
  const isNew = !event && !absent;
  const [mode, setMode] = useState<Mode>(isNew || editing ? "edit" : "view");
  // What was typed in one deleted meanwhile, for a new event.
  const [again, setAgain] = useState<FormFields | null>(null);
  // Shown again by Start over, from nothing: not what quick add read either.
  const [attempt, setAttempt] = useState(0);
  const [foot, setFoot] = useState<HTMLElement | null>(null);
  const empty = newFields(date, time, userId);
  const title = again
    ? "New event"
    : absent
      ? "Event"
      : mode === "edit"
        ? event
          ? "Edit event"
          : "New event"
        : mode === "move"
          ? "Move event"
          : event!.title;
  /** Its series' nearest date, with what was typed in this one. */
  function openNext(next: CalendarEvent) {
    const typed = id && readDraft(userId, "event", id, isFormFields);
    if (typed && !readDraft(userId, "event", next.id, isFormFields)) {
      keepDraft(userId, "event", next.id, typed.fields, typed.base);
      dropDraft(userId, "event", id);
    }
    onOpen(next);
  }
  return (
    <Sheet
      title={title}
      onClose={onClose}
      keepTyped={mode === "edit" || !!again}
      styles={{
        dialogHeader: isNew || again ? styles.header : absent || mode !== "view" ? styles.quietHeader : styles.header,
      }}
      // What is in it says what its buttons are (inFoot).
      foot={<div ref={setFoot} data-foot="" />}
    >
      {again ? (
        <EventForm
          key={attempt}
          gone={false}
          keptAs={id!}
          empty={empty}
          start={attempt ? undefined : again}
          group={group}
          userId={userId}
          foot={foot}
          onRestart={() => setAttempt((n) => n + 1)}
          onSave={onSave}
        />
      ) : absent ? (
        <NotHere
          absent={absent}
          typed={absent.why === "gone" && id ? readDraft(userId, "event", id, isFormFields)?.fields : undefined}
          foot={foot}
          onClose={onClose}
          onOpen={openNext}
          onAgain={(typed) =>
            // One date that was changed alone is once.
            setAgain({
              ...typed,
              scope: "this",
              repeat: occurrenceOf(id!) && typed.scope === "this" ? null : typed.repeat,
            })
          }
        />
      ) : mode === "edit" ? (
        <EventForm
          key={attempt}
          event={event}
          gone={gone}
          next={next}
          empty={empty}
          start={draft && !attempt ? withDraft(empty, draft) : undefined}
          group={group}
          userId={userId}
          foot={foot}
          onRestart={() => setAttempt((n) => n + 1)}
          onSave={onSave}
        />
      ) : mode === "move" ? (
        <EventMove event={event!} foot={foot} onMove={onMove} onClose={onClose} />
      ) : (
        <Details
          event={event!}
          gone={gone}
          next={next}
          group={group}
          userId={userId}
          foot={foot}
          onMode={setMode}
          onDelete={onDelete}
          onOpen={openNext}
          onClose={onClose}
        />
      )}
    </Sheet>
  );
}

/** An event asked for that isn't here: on its way, or why not. */
function NotHere({
  absent,
  typed,
  foot,
  onClose,
  onOpen,
  onAgain,
}: {
  absent: Absent;
  /** What was typed in it and not saved. */
  typed?: FormFields;
  foot: HTMLElement | null;
  onClose: () => void;
  onOpen: (event: CalendarEvent) => void;
  onAgain: (typed: FormFields) => void;
}) {
  const close = inFoot(
    foot,
    <Button variant="soft" className={styles.wide} onClick={onClose}>
      Back to the calendar
    </Button>,
  );
  switch (absent.why) {
    case "loading":
      return (
        <>
          <Loading label="Loading the event…">
            <SkeletonRows rows={3} />
          </Loading>
          {close}
        </>
      );
    case "offline":
      return (
        <>
          <OfflineState what="This event loads" />
          {close}
        </>
      );
    case "failed":
      return (
        <>
          <FailedState message={absent.message} onRetry={absent.retry} />
          {close}
        </>
      );
    case "gone":
      return (
        <>
          <EmptyState
            status
            icon={<CalendarIcon />}
            text="That event isn’t there any more."
            hint={
              typed
                ? `What you typed in “${typed.title}” is still here: save it as a new event to put it back in the calendar.`
                : "It was deleted, or it belongs to another group."
            }
          />
          {typed
            ? inFoot(
                foot,
                <Button variant="go" className={styles.wide} onClick={() => onAgain(typed)}>
                  Put it in a new event
                </Button>,
              )
            : close}
        </>
      );
    case "moved":
      return (
        <>
          <EmptyState
            status
            icon={<CalendarIcon />}
            text={`“${absent.next.title}” is on other days now.`}
            hint={`The nearest one is on ${shortDate(dayOf(absent.next))}.`}
          />
          {inFoot(
            foot,
            <Button variant="go" className={styles.wide} onClick={() => onOpen(absent.next)}>
              Open that one
            </Button>,
          )}
        </>
      );
  }
}
/** Whether something typed in its form, and not saved, is still here. */
function hasDraft(event: CalendarEvent, group: Group, userId: string): boolean {
  const draft = readDraft(userId, "event", event.id, isFormFields);
  return !!draft && !!overNow(draft, fieldsOf(event, group));
}

/** One or two days, as text: "12 Nov (Wed) – 14 Nov (Fri)". */
function Days({ from, to }: { from: string; to: string }) {
  return (
    <>
      <time dateTime={from}>{shortDate(from)}</time>
      {from !== to && (
        <>
          {" "}
          – <time dateTime={to}>{shortDate(to)}</time>
        </>
      )}
    </>
  );
}

function Details({
  event,
  gone,
  next,
  group,
  userId,
  foot,
  onMode,
  onDelete,
  onOpen,
  onClose,
}: {
  event: CalendarEvent;
  gone: boolean;
  next?: CalendarEvent;
  group: Group;
  userId: string;
  foot: HTMLElement | null;
  onMode: (mode: Mode) => void;
  onDelete: (event: CalendarEvent, scope: RepeatScope) => void;
  onOpen: (event: CalendarEvent) => void;
  onClose: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const names = new Map(group.members.map((m) => [m.id, memberName(m)]));
  const days = eventDates(event);
  const [start, end] = event.allDay ? [days.start, days.end] : [localParts(event.startsAt), localParts(event.endsAt)];
  // On the clock where it is, when that isn't Lisbon's: first, as that is the one looked at there.
  const there = timesThere(event);
  const [first, last] = there ? [there.start, there.end] : [start, end];
  const followed = followedCalendar(event);
  const forWhom = followed ? followed.name : eventFor(event, names);
  const { series } = event;
  const link = event.link && safeLink(event.link);
  const unsaved = !gone && !event.calendar && hasDraft(event, group, userId);
  // The questions about it, once it isn't as it was: only the way out, or on.
  const lost = gone || !!next;
  return (
    <div className={styles.details}>
      {gone && <Alert>This event has just been deleted.</Alert>}
      {next && <Alert>This event has just been moved: the nearest one is on {shortDate(dayOf(next))}.</Alert>}
      {unsaved && !lost && (
        <p className={styles.said} role="status">
          You changed something here and didn&rsquo;t save it. Edit event brings it back.
        </p>
      )}
      <Line icon={<CalendarIcon />}>
        <p className={styles.date}>
          <Days from={first.date} to={last.date} />
        </p>
        {event.allDay ? (
          <p>All day</p>
        ) : (
          <p className={styles.time}>
            <time dateTime={event.startsAt}>{first.time}</time> –{" "}
            <time dateTime={event.endsAt}>
              {first.date !== last.date && `${shortDate(last.date)}, `}
              {last.time}
            </time>
            {there && ` in ${there.city}`}
          </p>
        )}
        {there && (
          <p className={styles.quiet}>
            {start.date !== there.start.date && `${shortDate(start.date)}, `}
            {start.time} – {end.time} in Lisbon
          </p>
        )}
      </Line>
      {event.place && (
        <Line icon={<PinIcon />}>
          {/* One with a link of its own keeps that; else it is looked for on a map. */}
          {/https?:\/\//i.test(event.place) ? (
            <p className={styles.written}>
              <Linked text={event.place} />
            </p>
          ) : (
            <a
              className={styles.written}
              href={`https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query: event.place })}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {event.place}
              <span className={ui.srOnly}> (on a map)</span>
            </a>
          )}
        </Line>
      )}
      {link && (
        <Line icon={<ExternalIcon />}>
          <a className={styles.written} href={link} target="_blank" rel="noopener noreferrer nofollow">
            {link.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
          </a>
        </Line>
      )}
      <Line icon={<EventPeople event={event} group={group} />}>
        <p>{event.isGroup && !followed ? everyoneIn(group) : forWhom}</p>
      </Line>
      {event.notes && (
        <Line icon={<NoteIcon />}>
          <p className={styles.written}>
            <Linked text={event.notes} />
          </p>
        </Line>
      )}
      {!lost && <PinLine event={event} />}
      {(event.repeat || series?.changed) && (
        <Line icon={<RepeatIcon />}>
          <p>
            {event.repeat
              ? repeatText(event.repeat, series?.day ?? first.date)
              : "One of an event that repeats, changed on its own."}
          </p>
        </Line>
      )}
      {event.calendar && !gone && (
        // The next check would put a change back.
        <p className={styles.said}>
          {event.calendar.kind === "holidays"
            ? "A national holiday. Group settings can take them off the calendar."
            : "From a calendar your group follows, so it can only be changed there."}
        </p>
      )}
      {inFoot(
        foot,
        lost ? (
          <Button variant="soft" className={styles.wide} onClick={() => (next ? onOpen(next) : onClose())}>
            {next ? "Open that one" : "Back to the calendar"}
          </Button>
        ) : asking ? (
          <WhichToDelete onPick={(scope) => onDelete(event, scope)} onCancel={() => setAsking(false)} />
        ) : (
          <div className={styles.buttons}>
            {event.calendar ? (
              <Button variant="soft" className={styles.wide} onClick={onClose}>
                Done
              </Button>
            ) : (
              <>
                <Button variant="go" className={styles.edit} onClick={() => onMode("edit")}>
                  Edit event
                </Button>
                {canMove(event) && (
                  <Button variant="soft" className={styles.move} onClick={() => onMode("move")}>
                    Move
                  </Button>
                )}
              </>
            )}
            <More
              event={event}
              forWhom={forWhom}
              group={group}
              onDelete={
                event.calendar
                  ? undefined
                  : // One changed on its own is only itself.
                    () => (series && !series.changed ? setAsking(true) : onDelete(event, "this"))
              }
            />
          </div>
        ),
      )}
    </div>
  );
}

/**
 * How many days until it, and its pin: home counts down to a pinned event, for this user
 * alone; to a repeating one's next date. Nothing for one that is over, pinned or not.
 */
function PinLine({ event }: { event: CalendarEvent }) {
  const router = useRouter();
  const { data } = useQuery(pinsQuery);
  const { shown: pins, save, error } = useChanges(pinChanges, data);
  const today = useToday();
  const days = daysUntil(event, today);
  const { series } = event;
  if (days === null && !series) return null;
  const id = series?.id ?? event.id;
  const pinned = pins?.includes(id) ?? false;
  return (
    <Line icon={<ClockIcon />}>
      <div className={styles.pin}>
        <p>{days === null ? "Over" : daysText(days)}</p>
        {pins && (
          <Button
            variant="quiet"
            onClick={() =>
              void save({ kind: pinned ? "unpin" : "pin", id, group: shownGroup() }).then(
                // Home, loaded ahead, has it as it was.
                () => router.refresh(),
                () => {},
              )
            }
          >
            {pinned ? "Unpin from home" : "Pin to home"}
          </Button>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
    </Line>
  );
}

/** Which of a repeating event's dates go, asked where Delete event was pressed. */
function WhichToDelete({ onPick, onCancel }: { onPick: (scope: RepeatScope) => void; onCancel: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div className={styles.which} role="group" aria-labelledby="delete-which">
      <p id="delete-which">This event repeats. Which ones do you want to delete?</p>
      <Button ref={first} variant="remove" onClick={() => onPick("this")}>
        Only this one
      </Button>
      <Button variant="remove" onClick={() => onPick("following")}>
        This one and the ones after it
      </Button>
      <Button variant="remove" onClick={() => onPick("all")}>
        All of them
      </Button>
      <Button variant="quiet" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

/** ⋯: this event alone in another calendar (Settings has the whole one, as a subscription), and Delete event. */
function More({
  event,
  forWhom,
  group,
  onDelete,
}: {
  event: CalendarEvent;
  forWhom: string;
  group: Group;
  onDelete?: () => void;
}) {
  const [at, setAt] = useState<DOMRect | null>(null);
  return (
    <>
      <IconButton
        label="More"
        raised
        aria-haspopup="dialog"
        onClick={(e) => setAt(e.currentTarget.getBoundingClientRect())}
      >
        <MoreIcon />
      </IconButton>
      {at && (
        <Dialog
          kind="menu"
          className={styles.menu}
          aria-label="More"
          // Over its button, in line with its end.
          style={{ inset: `auto ${innerWidth - at.right}px ${innerHeight - at.top + 8}px auto` }}
          onClose={() => setAt(null)}
        >
          <div className={styles.menuItems}>
            <p id="add-to">Add to my calendar</p>
            <ul aria-labelledby="add-to">
              <li>
                <a
                  href={googleCalendarLink(event, forWhom)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setAt(null)}
                >
                  <ExternalIcon />
                  Google Calendar
                </a>
              </li>
              <li>
                <a
                  href={`/api/planner/events/${event.id}/export?${new URLSearchParams({ group: group.id })}`}
                  download
                  onClick={() => setTimeout(() => setAt(null))}
                >
                  <DownloadIcon />
                  Apple or Outlook (.ics)
                </a>
              </li>
            </ul>
            {onDelete && (
              <button
                type="button"
                className={styles.delete}
                onClick={() => {
                  setAt(null);
                  onDelete();
                }}
              >
                <TrashIcon />
                Delete event
              </button>
            )}
          </div>
        </Dialog>
      )}
    </>
  );
}
