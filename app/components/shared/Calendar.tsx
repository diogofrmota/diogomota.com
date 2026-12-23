"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { Avatar } from "@/components/common/Avatar";
import { reducedMotion, SegmentThumb, stagger, useSettled } from "@/components/common/motion";
import {
  BallIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  PlusIcon,
  UserIcon,
  UsersIcon,
} from "@/components/common/icons";
import { Sheet } from "@/components/common/Sheet";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast, useUndo } from "@/components/common/Undo";
import { useAppView } from "@/hooks/useAppView";
import { useMedia } from "@/hooks/useMedia";
import { ApiError } from "@/lib/api-request";
import {
  dateLabel,
  datePlus,
  dayOfEvent,
  eventDates,
  eventFor,
  followedCalendar,
  inAllDayRow,
  layoutDay,
  layoutWeek,
  localInstants,
  localParts,
  type CalendarEvent,
  type DayEvent,
} from "@/lib/calendar";
import { memberName } from "@/lib/names";
import type { Space } from "@/lib/space-types";
import {
  layerColor,
  Layers,
  layersByDay,
  MiniMonth,
  monday,
  monthRange,
  rangeQuery,
  shownIn,
  useFollowed,
  useHiddenLayers,
} from "./CalendarSide";
import { EventDialog } from "./EventDialog";
import { InviteLink } from "./InviteLink";
import { QuickEvent, type EventDraft } from "./QuickEvent";
import { eventRequest, forgetEvent, sharedKeys, storeEvent } from "./shared-data";
import { useToday } from "./useToday";
import styles from "./Calendar.module.css";

type Mode = "agenda" | "week" | "month";
const modes: readonly { id: Mode; label: string }[] = [
  { id: "month", label: "Month" },
  { id: "week", label: "Week" },
  { id: "agenda", label: "Agenda" },
];
/** A phone has no week: its seven days of hours are too narrow there. */
const phoneModes = modes.filter((option) => option.id !== "week");

// The view last picked with the switch, on this device: the calendar opens on
// it. Kept in localStorage (in memory where that can't be written); the server
// can't know, so the page comes with the month and switches once hydrated.
const viewKey = "shared-calendar-view";
let viewHere: Mode | null = null;
const viewListeners = new Set<() => void>();
function subscribeView(onChange: () => void) {
  viewListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    viewListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function storedView(): Mode | null {
  try {
    const value = localStorage.getItem(viewKey);
    return modes.find((option) => option.id === value)?.id ?? viewHere;
  } catch {
    return viewHere;
  }
}
function storeView(mode: Mode) {
  viewHere = mode;
  try {
    localStorage.setItem(viewKey, mode);
  } catch {}
  for (const listener of viewListeners) listener();
}

/** A week's days, as its heading says them: "14 – 20 December 2026", "28 Dec 2026 – 3 Jan 2027". */
function weekHeading(first: string, month: "long" | "short") {
  const last = datePlus(first, 6);
  const end = dateLabel(last, { day: "numeric", month, year: "numeric" });
  if (first.slice(0, 7) === last.slice(0, 7)) return `${Number(first.slice(8))} – ${end}`;
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${dateLabel(first, { day: "numeric", month, ...(!sameYear && { year: "numeric" }) })} – ${end}`;
}
const clockMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clockTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
/** The events a day of the month shows; past them, "+1 more" (and so on). */
const monthEvents = 2;
/** The agenda shows this many events at first, and Show more adds as many. */
const agendaPage = 20;
/** The most days the agenda lists an event of several days under (a long one's first year). */
const agendaSpan = 366;

/**
 * The grid showing now, about to be replaced (another period or view): a copy
 * of it stays over the new one and slides out the other way (or fades), 20%
 * quicker than the new one comes in, so the old state and the new overlap
 * (Calendar.module.css, [data-leaving]). Hidden from screen readers, no taps.
 */
function leaveGrid(scroller: HTMLElement | null, slide: "forward" | "back" | "fade") {
  const grid = scroller?.querySelector<HTMLElement>(":scope > [data-slide]:not([data-leaving])");
  if (!scroller || !grid || reducedMotion()) return;
  const copy = grid.cloneNode(true) as HTMLElement;
  copy.dataset.leaving = slide;
  copy.removeAttribute("data-compact-targets");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  for (const element of copy.querySelectorAll("[id]")) element.removeAttribute("id");
  Object.assign(copy.style, {
    top: `${grid.offsetTop}px`,
    left: `${grid.offsetLeft}px`,
    width: `${grid.offsetWidth}px`,
    height: `${grid.offsetHeight}px`,
  });
  scroller.append(copy);
  copy.addEventListener("animationend", (event) => event.target === copy && copy.remove());
  // In case it never ends (hidden meanwhile).
  setTimeout(() => copy.remove(), 1000);
}

// A phone's month is laid out differently from a larger screen's.
const usePhone = () => useMedia("(max-width: 47.99rem)");
// A computer's screen has room for the small month and the calendars beside the calendar.
const useWide = () => useMedia("(min-width: 64rem)");

// A new event's panel can include a date and time, including older saved links.
function parseNewEvent(panel: string | undefined) {
  if (!panel?.startsWith("new-event:")) return null;
  const [date, time] = panel.slice(10).split("T");
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date, time: /^\d{2}:\d{2}$/.test(time ?? "") ? time : undefined } : null;
}

/** "Today", "Tomorrow" or "Sat 14 Nov", for a day of the agenda. */
function agendaDay(day: string, now: string) {
  if (day === now) return "Today";
  if (day === datePlus(now, 1)) return "Tomorrow";
  return dateLabel(day, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(day.slice(0, 4) !== now.slice(0, 4) && { year: "numeric" }),
  });
}

/**
 * The agenda's days, from `first` on, each with its events: an event of
 * several days under each of them. While there are more events to load, it
 * stops at the day the last one shown starts, so a long event doesn't list
 * days past events that aren't loaded yet.
 */
function agendaByDay(events: CalendarEvent[], first: string, more: boolean) {
  const until = more && events.length ? eventDates(events[events.length - 1]).start.date : null;
  const days = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const { start, end } = eventDates(event);
    const last = until && end.date > until ? until : end.date;
    let day = start.date < first ? first : start.date;
    for (let i = 0; day <= last && i < agendaSpan; i++, day = datePlus(day, 1)) {
      const list = days.get(day);
      if (list) list.push(event);
      else days.set(day, [event]);
    }
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

/** The events a phone's day of the month shows, each its title; past them, "+1" (and so on). */
const phoneEvents = 2;

// Invite your partner, dismissed (Not now) on this device, for this space: kept
// in localStorage, and in memory where that can't be written. The server can't
// know, so the page comes without it and it shows once hydrated: one dismissed
// for days doesn't flash on every load.
const inviteKey = (spaceId: string) => `shared-invite-dismissed:${spaceId}`;
const dismissedHere = new Set<string>();
const inviteListeners = new Set<() => void>();
function subscribeInvite(onChange: () => void) {
  inviteListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    inviteListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function inviteDismissed(spaceId: string) {
  if (dismissedHere.has(spaceId)) return true;
  try {
    return localStorage.getItem(inviteKey(spaceId)) === "1";
  } catch {
    return false;
  }
}
function dismissInvite(spaceId: string) {
  dismissedHere.add(spaceId);
  try {
    localStorage.setItem(inviteKey(spaceId), "1");
  } catch {}
  for (const listener of inviteListeners) listener();
}
function useInviteDismissed(spaceId: string): boolean {
  return useSyncExternalStore(
    subscribeInvite,
    () => inviteDismissed(spaceId),
    () => true,
  );
}

export function Calendar({ space, userId }: { space: Space; userId: string }) {
  const client = useQueryClient();
  const phone = usePhone();
  const wide = useWide();
  const now = useToday();
  // The month shown, by one of its days; the agenda starts on it (today at first).
  const [date, setDate] = useState(now);
  // Null: the view last picked on this device, or the month. A phone shows the month for the week.
  const [mode, setMode] = useState<Mode | null>(null);
  const savedView = useSyncExternalStore(subscribeView, storedView, () => null);
  const wanted: Mode = mode ?? savedView ?? "month";
  const view: Mode = phone && wanted === "week" ? "month" : wanted;
  const [agendaCount, setAgendaCount] = useState(agendaPage);
  // The day picked in a phone's month: its events are listed under the month.
  const [picked, setPicked] = useState<string | null>(null);
  // Left open overnight, a calendar that was on today is on the new one: what is added goes on it.
  const [lastDay, setLastDay] = useState(now);
  if (lastDay !== now) {
    setLastDay(now);
    if (date === lastDay) setDate(now);
    if (picked === lastDay) setPicked(null);
  }
  // Which way the grid last moved: it comes in from that side.
  const [slide, setSlide] = useState<"forward" | "back" | "fade">("fade");
  const [error, setError] = useState("");
  const { panels, openPanel, closePanel, replacePanel } = useAppView();
  // What quick add read, for the form its More options opens (the panel it is for).
  const [draft, setDraft] = useState<(EventDraft & { panel: string }) | null>(null);
  const undo = useUndo();
  const scroller = useRef<HTMLDivElement>(null);
  const inviteHidden = useInviteDismissed(space.id);
  const swipe = useRef<{ x: number; y: number; done: boolean } | null>(null);

  // The month: its six weeks, from the Monday of its first.
  const month = useMemo(() => monthRange(date.slice(0, 7)), [date]);
  const { days } = month;
  const first = days[0];

  // Only the events of the days shown are loaded (and kept while the next ones
  // load); each period's stay in memory, and in this browser for offline use.
  const monthQuery = useQuery(rangeQuery(month.from, month.to, view === "month"));
  // The week: its seven days, from the Monday of the day it is shown by.
  const weekStart = monday(date);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => datePlus(weekStart, i)), [weekStart]);
  const weekFrom = localInstants(weekStart, "00:00")[0];
  const weekTo = localInstants(datePlus(weekStart, 7), "00:00")[0];
  // The week, or a phone's agenda: its strip of the week's days, with a dot of each calendar with events that day.
  const weekQuery = useQuery(rangeQuery(weekFrom, weekTo, view === "week" || (phone && view === "agenda")));
  // The agenda: every event from the start of its first day on, agendaCount at
  // a time, and one more, which says whether there are more to show.
  const agendaFrom = localInstants(date, "00:00")[0];
  const agendaQuery = useQuery({
    queryKey: sharedKeys.upcomingFrom(agendaFrom, agendaCount),
    queryFn: ({ signal }) =>
      eventRequest<CalendarEvent[]>(
        `?${new URLSearchParams({ from: agendaFrom, limit: String(agendaCount + 1) })}`,
        "GET",
        undefined,
        signal,
      ),
    // Showing more: the ones shown stay while the next ones load. Not for another first day.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[3] === agendaFrom ? previous : undefined),
    enabled: view === "agenda",
    meta: { persist: true },
  });
  const query = view === "month" ? monthQuery : view === "week" ? weekQuery : agendaQuery;
  // The days showing aren't here yet: what is on screen is the period before's (rangeQuery), so an empty day
  // isn't a free one. Offline, they won't come until the connection is back.
  const loading = query.isPending || (view !== "agenda" && query.isPlaceholderData);
  const missing = loading && query.fetchStatus === "paused";
  const deletingId = undo.pending?.id;
  // The calendars hidden on this device (CalendarSide): their events don't show, in any view.
  const [hidden, toggleLayer] = useHiddenLayers(space.id);
  const shown = useMemo(() => shownIn(hidden, space), [hidden, space]);
  const followed = useFollowed(true);
  const loadedEvents = useMemo(
    () => (query.data ?? []).filter((event) => event.id !== deletingId),
    [query.data, deletingId],
  );
  const events = useMemo(() => loadedEvents.filter(shown), [loadedEvents, shown]);
  const loadingMore = view === "agenda" && agendaQuery.isPlaceholderData;
  // The agenda loads agendaCount at a time, hidden ones too: whether there are more counts them all.
  const moreEvents = view === "agenda" && (loadingMore || loadedEvents.length > agendaCount);
  const agenda = useMemo(
    () => (view === "agenda" ? agendaByDay(loadedEvents.slice(0, agendaCount).filter(shown), date, moreEvents) : []),
    [view, loadedEvents, agendaCount, date, moreEvents, shown],
  );

  const names = useMemo(() => new Map(space.members.map((m) => [m.id, memberName(m)])), [space.members]);
  const eventsOn = (day: string) =>
    events
      .filter((event) => {
        const { start, end } = eventDates(event);
        return start.date <= day && end.date >= day;
      })
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt));
  // The month's six weeks, and each week's events in their lanes.
  const weeks = useMemo(() => Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7)), [days]);
  const weekEvents = useMemo(() => weeks.map((week) => layoutWeek(week, events)), [weeks, events]);
  // The week's: its events of a day or more in lanes over its days (as a month's week), the others among each day's hours.
  const weekAllDay = useMemo(
    () => (view === "week" ? layoutWeek(weekDays, events.filter(inAllDayRow)) : []),
    [view, weekDays, events],
  );
  const weekTimed = useMemo(
    () => (view === "week" ? weekDays.map((day) => layoutDay(day, events)) : []),
    [view, weekDays, events],
  );
  // Now, on the week's clock and in the agenda: its line moves (and "in 2h" counts down) every minute.
  const [clockNow, setClockNow] = useState(() => Date.now());
  useEffect(() => {
    if (view === "month") return;
    const timer = setInterval(() => setClockNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [view]);
  const nowParts = localParts(new Date(clockNow));
  const nowMinutes = clockMinutes(nowParts.time);
  const nowInstant = new Date(clockNow).toISOString();
  const stripLayers = useMemo(
    () =>
      phone && view === "agenda" ? layersByDay(weekQuery.data ?? [], shown, space) : new Map<string, Set<string>>(),
    [phone, view, weekQuery.data, shown, space],
  );
  const stripSwipe = useRef<{ x: number; y: number } | null>(null);
  // A week opens at 07:00, or with now a third of the way down where that is later in the day: once its
  // events are in, as its row of whole days' events (over the hours) is as tall as they need.
  const scrolledWeek = useRef<string | null>(null);
  const weekLoaded = !!weekQuery.data && !weekQuery.isPlaceholderData;
  useLayoutEffect(() => {
    const box = scroller.current;
    const column = box?.querySelector<HTMLElement>(`.${styles.dayColumn}`);
    const key = `${view}:${weekStart}`;
    if (view !== "week") scrolledWeek.current = null;
    if (view !== "week" || !weekLoaded || !box || !column || scrolledWeek.current === key) return;
    scrolledWeek.current = key;
    const hour = column.offsetHeight / 24;
    const head = box.querySelector<HTMLElement>(`.${styles.weekHead}`)?.offsetHeight ?? 0;
    const visible = box.clientHeight - head;
    // 07:00's label is half above its line: a little before, so it shows whole.
    let top = 7 * hour - 10;
    const nowAt = (nowMinutes / 60) * hour;
    if (weekDays.includes(nowParts.date) && nowAt > top + visible - hour) top = nowAt - visible / 3;
    box.scrollTop = Math.max(0, top);
  }, [view, weekStart, weekDays, nowMinutes, nowParts.date, weekLoaded]);

  // A phone's picked day: the one tapped, else the day the month is shown by (today, or its first).
  const pickedDay = picked && days.includes(picked) ? picked : date;
  const pickedEvents = view === "month" && phone ? eventsOn(pickedDay) : [];

  const panel = panels.at(-1);
  const selectedId = panel?.startsWith("event:") ? panel.slice(6) : null;
  const loaded = selectedId ? loadedEvents.find((e) => e.id === selectedId) : undefined;
  // An event opened from a link may be in another period: it loads on its own.
  const single = useQuery({
    queryKey: sharedKeys.event(selectedId),
    queryFn: ({ signal }) => eventRequest<CalendarEvent>(`/${selectedId}`, "GET", undefined, signal),
    enabled: !!selectedId && !loaded && !query.isPlaceholderData && query.isSuccess,
  });
  const selected = loaded ?? (selectedId ? single.data : undefined);
  const newEvent = parseNewEvent(panel);

  // Moving to another period or view: the grid, keyed by what it shows, is a
  // new one, which slides in from the side of its dates (later from the right,
  // earlier from the left) or fades in (Calendar.module.css). Nothing waits on it.
  function move(next: string, nextView: Mode = view) {
    const direction = next < date ? "back" : next > date ? "forward" : "fade";
    if (next !== date || nextView !== view) leaveGrid(scroller.current, nextView === view ? direction : "fade");
    setSlide(direction);
    // Another view starts at its top (the week scrolls itself to the morning).
    if (nextView !== view && scroller.current) scroller.current.scrollTop = 0;
    setDate(next);
    setMode(nextView);
    setPicked(null);
    if (next !== date || nextView !== view) setAgendaCount(agendaPage);
  }
  // A month on: its first day, or today for this month (where the agenda starts).
  // A week on in the week: its Monday, or today for this week.
  function navigate(direction: number) {
    if (view === "week") {
      const next = datePlus(weekStart, direction * 7);
      move(next === monday(now) ? now : next);
      return;
    }
    const next = new Date(`${date.slice(0, 7)}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + direction);
    const day = next.toISOString().slice(0, 10);
    move(day.slice(0, 7) === now.slice(0, 7) ? now : day);
  }
  const addOn = (day: string, time?: string) => openPanel(`new-event:${day}${time ? `T${time}` : ""}`);
  // A new or changed event (the form, quick add): in every period loaded at once. The month and the week go
  // to its day; the agenda stays, unless the event is over before it starts.
  function saved(event: CalendarEvent) {
    storeEvent(client, event);
    void client.invalidateQueries({ queryKey: sharedKeys.activity });
    if (view !== "agenda" || event.endsAt <= agendaFrom) {
      setDate(localParts(event.startsAt).date);
      // On a phone, its events are the ones listed: not those of the day tapped before.
      setPicked(null);
    }
  }
  // Quick add's day: the one the agenda starts on, or a phone's day picked in the month.
  const quickPanel = panel?.startsWith("quick-event:") ? panel.slice(12) : null;
  const quickDay = quickPanel && /^\d{4}-\d{2}-\d{2}$/.test(quickPanel) ? quickPanel : null;
  // A swipe along a phone's strip of days goes to the week before or after (its Monday, or today in this week).
  function stripSwipeEnd(e: PointerEvent<HTMLDivElement>) {
    const start = stripSwipe.current;
    stripSwipe.current = null;
    if (!start) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const next = datePlus(weekStart, dx < 0 ? 7 : -7);
    move(next === monday(now) ? now : next, "agenda");
  }
  // A click among a day's hours adds an event there, at the half hour above it.
  function addAt(e: MouseEvent<HTMLDivElement>, day: string) {
    const box = e.currentTarget.getBoundingClientRect();
    const halfHours = Math.floor(((e.clientY - box.top) / box.height) * 48);
    addOn(day, clockTime(Math.min(Math.max(halfHours, 0), 47) * 30));
  }

  // A swipe left or right on a touch screen moves to the next or previous period
  // (the grid has touch-action: pan-y, so up and down still scroll it).
  function swipeStart(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" || view === "agenda") return;
    swipe.current = { x: e.clientX, y: e.clientY, done: false };
  }
  function swipeEnd(e: PointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    if (!start || e.pointerType === "mouse") return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      start.done = true;
      navigate(dx < 0 ? 1 : -1);
    } else swipe.current = null;
  }

  /** The people an event is for, who are still members (the group's events: none). */
  const membersOf = (event: CalendarEvent) =>
    event.isGroup
      ? []
      : event.assigneeIds
          .map((id) => space.members.find((m) => m.id === id))
          .filter((m): m is Space["members"][number] => !!m);

  /** An event's color, and a second one for an event of two people or more: its bar is half of each. */
  function eventColors(event: CalendarEvent): CSSProperties {
    const followed = followedCalendar(event);
    if (followed) return { "--event-color": followed.color } as CSSProperties;
    const [first, second] = membersOf(event);
    return {
      "--event-color": first?.color ?? "var(--muted)",
      ...(second && { "--event-color-2": second.color }),
    } as CSSProperties;
  }

  /**
   * An event, as a button that opens it: who it's for (their pictures, or the
   * group's icon) and its title. In a wide month, `span` days wide (a bar
   * across an event's days) and its start time before the title; `note` is
   * which of its days this is ("day 1 of 2", the agenda).
   */
  function eventButton(
    event: CalendarEvent,
    options: { span?: number; time?: boolean; note?: string | null; timed?: DayEvent } = {},
  ) {
    const members = membersOf(event);
    const followed = followedCalendar(event);
    const who = followed ? followed.name : event.isGroup ? "Group" : eventFor(event, names);
    const when = event.allDay ? "All day" : localParts(event.startsAt).time;
    const { timed } = options;
    // Among the week's hours: as tall as it is long, its times under its title; a short one, its time before it.
    const short = !!timed && timed.end - timed.start < 45;
    const times = timed && `${timed.start ? when : "…"} – ${timed.end < 1440 ? localParts(event.endsAt).time : "…"}`;
    const startsHere = !event.allDay && (options.time || (short && timed.start > 0));
    return (
      <button
        key={event.id}
        className={`${styles.event} ${timed ? styles.timed : ""}`}
        data-split={members.length > 1 || undefined}
        data-span={options.span && options.span > 1 ? options.span : undefined}
        data-followed={followed ? followed.id : undefined}
        data-short={short || undefined}
        style={{
          ...eventColors(event),
          ...(options.span && ({ "--span": options.span } as CSSProperties)),
          ...(timed &&
            ({
              "--start": timed.start,
              "--length": timed.end - timed.start,
              "--column": timed.column,
              "--columns": timed.columns,
            } as CSSProperties)),
        }}
        onClick={(e) => {
          e.stopPropagation();
          openPanel(`event:${event.id}`);
        }}
      >
        {followed || event.isGroup || !members.length ? (
          <span className={styles.eventAvatar} aria-hidden="true">
            {followed ? <BallIcon /> : event.isGroup ? <UsersIcon /> : <UserIcon />}
          </span>
        ) : (
          <span className={styles.eventAvatars} aria-hidden="true">
            {members.slice(0, 2).map((member) => (
              <Avatar
                key={member.id}
                username={member.username}
                name={member.name}
                url={member.avatarUrl}
                className={styles.eventAvatar}
              />
            ))}
          </span>
        )}
        <span className={styles.eventTitle} aria-hidden="true">
          {startsHere && <span className={styles.eventTime}>{when}</span>}
          {event.title}
        </span>
        {options.note && (
          <span className={styles.eventNote} aria-hidden="true">
            {options.note}
          </span>
        )}
        {times && !short && (
          <span className={styles.eventTimes} aria-hidden="true">
            {times}
          </span>
        )}
        <span className={ui.srOnly}>
          {`${event.title}, ${times ?? when}, ${who}${options.note ? `, ${options.note}` : ""}`}
        </span>
      </button>
    );
  }

  const heading =
    view === "week" ? weekHeading(weekStart, "long") : dateLabel(date, { month: "long", year: "numeric" });
  const shortHeading =
    view === "week" ? weekHeading(weekStart, "short") : dateLabel(date, { month: "short", year: "numeric" });
  const period = view === "week" ? "week" : "month";
  const periodName = (
    <>
      <span className={styles.longPeriod}>{heading}</span>
      <span className={styles.shortPeriod} aria-hidden="true">
        {shortHeading}
      </span>
    </>
  );
  // The days showing, marked in the small month: the week's, or the agenda's first.
  const marked =
    view === "week"
      ? { from: weekStart, to: datePlus(weekStart, 6) }
      : view === "agenda"
        ? { from: date, to: date }
        : null;
  // The agenda's rows come in one after another the first time they show.
  const settled = useSettled(agenda.length > 0);
  let row = 0;

  // One toolbar over the grid, so the grid gets the rest of the screen, all of
  // it together in the middle: the month with ‹ and › on either side of it,
  // then Month | Agenda and, but on a phone, Add event.
  // The top bar's Calendar names the view; the h1 is for screen readers.
  return (
    <section
      className={`${styles.calendar} ${view === "agenda" ? styles.agendaView : ""}`}
      aria-label="Shared calendar"
    >
      <h1 className={ui.srOnly}>Calendar</h1>
      {wide && (
        // A computer's: the small month, then the calendars, beside the toolbar and the grid.
        <aside className={styles.side} aria-label="Days and calendars">
          <MiniMonth
            space={space}
            date={date}
            marked={marked}
            now={now}
            shown={shown}
            onPick={(day) => move(day)}
            compact
          />
          <Layers space={space} hidden={hidden} onToggle={toggleLayer} followed={followed} />
        </aside>
      )}
      <div className={styles.main}>
        {space.members.length === 1 && !inviteHidden && (
          // A group is two people: right after creating one, the next step is asking the other person in.
          <section className={styles.invitePrompt} aria-labelledby="invite-prompt">
            <div className={styles.inviteText}>
              <h2 id="invite-prompt">Invite your partner</h2>
              <p className={ui.muted}>Send them a link to join your group: the calendar, tasks and recipes.</p>
            </div>
            <div className={styles.inviteShare}>
              <InviteLink space={space} />
            </div>
            <button type="button" className={styles.close} aria-label="Not now" onClick={() => dismissInvite(space.id)}>
              <CloseIcon />
            </button>
          </section>
        )}
        <div className={styles.toolbar}>
          <div className={styles.period}>
            <button
              type="button"
              className={styles.arrow}
              aria-label={`Previous ${period}`}
              onClick={() => navigate(-1)}
            >
              <ChevronLeftIcon />
            </button>
            {/* "November 2026", or "Nov 2026" where the toolbar is narrow (the long one is still its name).
              Without the sidebar, it opens the small month and the calendars, in a sheet. */}
            <h2 aria-live="polite">
              {wide ? (
                periodName
              ) : (
                <button
                  type="button"
                  className={styles.periodButton}
                  aria-haspopup="dialog"
                  onClick={() => openPanel("calendars")}
                >
                  {periodName}
                  <ChevronDownIcon />
                </button>
              )}
            </h2>
            <button type="button" className={styles.arrow} aria-label={`Next ${period}`} onClick={() => navigate(1)}>
              <ChevronRightIcon />
            </button>
          </div>
          {view === "week" && (
            <button type="button" className={styles.todayButton} onClick={() => move(now)}>
              Today
            </button>
          )}
          <div className={styles.toolbarEnd}>
            <div className={styles.viewSwitch} role="group" aria-label="Calendar view">
              {(phone ? phoneModes : modes).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={view === option.id}
                  onClick={() => {
                    storeView(option.id);
                    if (view !== option.id) move(date, option.id);
                  }}
                >
                  <span className={styles.switchLabel}>
                    <span>{option.label}</span>
                    <span aria-hidden="true">{option.label}</span>
                  </span>
                  {view === option.id && <SegmentThumb layoutId="calendar-view" className={styles.thumb} />}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`${ui.button} ${ui.primary} ${styles.add}`}
              aria-label="Add event"
              onClick={() => addOn(date)}
            >
              <PlusIcon />
            </button>
          </div>
        </div>
        {phone && view === "agenda" && (
          // A phone's agenda: the week's days over it, the day it starts on picked, each with a dot of each
          // calendar with events that day; a tap starts the agenda on that day, a swipe goes a week on or back.
          <div
            className={styles.strip}
            role="group"
            aria-label="Days of the week"
            onPointerDown={(e) => (stripSwipe.current = { x: e.clientX, y: e.clientY })}
            onPointerUp={stripSwipeEnd}
            onPointerCancel={() => (stripSwipe.current = null)}
          >
            {weekDays.map((day) => {
              const layers = [...(stripLayers.get(day) ?? [])];
              return (
                <button
                  key={day}
                  type="button"
                  className={styles.stripDay}
                  aria-pressed={day === date}
                  data-today={day === now || undefined}
                  aria-label={`${dateLabel(day, { weekday: "long", day: "numeric", month: "long" })}${layers.length ? ", has events" : ""}`}
                  onClick={() => move(day, "agenda")}
                >
                  <span aria-hidden="true">{dateLabel(day, { weekday: "narrow" })}</span>
                  <span className={styles.stripNumber} aria-hidden="true">
                    {Number(day.slice(-2))}
                  </span>
                  <span className={styles.miniDots} aria-hidden="true">
                    {layers.slice(0, 3).map((layer) => (
                      <i key={layer} style={{ background: layerColor(layer, space) }} />
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {query.isPending && !missing && <Spinner label="Loading calendar…" />}
        {missing && (
          <p role="status" className={styles.missing}>
            You&rsquo;re offline, and {view === "agenda" ? "these days aren’t" : `this ${view} isn’t`} on this device
            yet.
          </p>
        )}
        {/* Also over events kept from before: they may be out of date. */}
        {query.isError && <Alert onRetry={() => void query.refetch()}>{query.error.message}</Alert>}
        {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
        {loading && !query.isPending && !missing && (
          // Another period on its way: over the grid, and only once it takes a moment.
          <div className={styles.loadingPeriod}>
            <Spinner label={`Loading the ${view}…`} />
          </div>
        )}
        <div
          ref={scroller}
          className={`${styles.scroller} ${view === "agenda" ? styles.agendaScroller : ""}`}
          // The month and the week scroll in their box, so it takes the focus for the keyboard; the agenda scrolls with the page.
          tabIndex={view === "agenda" ? undefined : 0}
          role="region"
          aria-label={`${view} calendar`}
          onPointerDown={swipeStart}
          onPointerUp={swipeEnd}
          onPointerCancel={() => (swipe.current = null)}
          onClickCapture={(e) => {
            // A swipe that ends on a day isn't a tap on it.
            if (swipe.current?.done) {
              swipe.current = null;
              e.preventDefault();
              e.stopPropagation();
            }
          }}
        >
          {view === "agenda" ? (
            // Every event from its first day (today, at first) on, by day; Show more adds the next ones under them.
            <div key={`agenda:${date}`} className={styles.agenda} data-slide={slide}>
              {agenda.map(([day, onDay]) => (
                <section key={day} className={styles.agendaDay} aria-labelledby={`agenda-${day}`}>
                  <h3 id={`agenda-${day}`} className={day === now ? styles.today : undefined}>
                    <time dateTime={day}>{agendaDay(day, now)}</time>
                  </h3>
                  <ul>
                    {onDay.map((event, i) => {
                      const { start, end } = eventDates(event);
                      const time = event.allDay
                        ? "All day"
                        : `${start.date === day ? localParts(event.startsAt).time : "…"} – ${end.date === day ? localParts(event.endsAt).time : "…"}`;
                      // Today: a line where now is, between what has started and what hasn't; on what is on now,
                      // "Now", and on the next to start within 12 hours, how soon ("in 2h", "in 15 min").
                      const today = day === nowParts.date;
                      const next = today ? onDay.findIndex((each) => !each.allDay && each.startsAt > nowInstant) : -1;
                      const timed = today && onDay.some((each) => !each.allDay);
                      const lineHere = timed && (next === -1 ? i === onDay.length - 1 : i === next);
                      const lineAfter = next === -1;
                      const soon = (Date.parse(event.startsAt) - clockNow) / 60_000;
                      const badge =
                        !today || event.allDay
                          ? null
                          : event.startsAt <= nowInstant && event.endsAt > nowInstant
                            ? "Now"
                            : i === next && soon < 12 * 60
                              ? soon >= 60
                                ? `in ${Math.round(soon / 60)}h`
                                : `in ${Math.max(1, Math.round(soon))} min`
                              : null;
                      const line = <li key="now" className={styles.nowRow} aria-hidden="true" />;
                      return (
                        <Fragment key={event.id}>
                          {lineHere && !lineAfter && line}
                          <li style={stagger(row++, settled)}>
                            <span className={styles.agendaTime}>
                              {time}
                              {badge && (
                                <span className={styles.soon} data-now={badge === "Now" || undefined}>
                                  {badge}
                                </span>
                              )}
                            </span>
                            {eventButton(event, { note: dayOfEvent(event, day) })}
                          </li>
                          {lineHere && lineAfter && line}
                        </Fragment>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {query.data && !agenda.length && (
                <p className={ui.muted}>
                  {date === now
                    ? "Nothing planned from today on."
                    : `Nothing planned from ${dateLabel(date, { day: "numeric", month: "long", year: "numeric" })} on.`}
                </p>
              )}
              {moreEvents && (
                <Button
                  className={styles.showMore}
                  busy={loadingMore}
                  onClick={() => setAgendaCount((n) => n + agendaPage)}
                >
                  Show more
                </Button>
              )}
            </div>
          ) : view === "week" ? (
            // The week: its seven days side by side under their names, its events of a day or more in a row over
            // them, the others among the day's hours, as tall as they are long (layoutDay), with now's line on today.
            // A day's name adds an event on it; a click among its hours, at that time.
            <div key={`week:${weekStart}`} className={styles.week} data-slide={slide} data-compact-targets>
              <div className={styles.weekHead}>
                <span aria-hidden="true" />
                {weekDays.map((day) => (
                  <button
                    key={day}
                    type="button"
                    className={styles.weekDay}
                    data-today={day === now || undefined}
                    onClick={() => addOn(day)}
                  >
                    <span>{dateLabel(day, { weekday: "short" })}</span>
                    <span className={styles.weekDayNumber}>{Number(day.slice(-2))}</span>
                    <span className={ui.srOnly}>
                      , add event on {dateLabel(day, { weekday: "long", day: "numeric", month: "long" })}
                    </span>
                  </button>
                ))}
                <span className={styles.allDayLabel} aria-hidden="true">
                  All day
                </span>
                <div className={styles.allDayRow}>
                  {weekAllDay.map((item) => (
                    <div
                      key={item.event.id}
                      style={{ gridColumn: `${item.col + 1} / span ${item.span}`, gridRow: item.lane + 1 }}
                    >
                      {eventButton(item.event)}
                    </div>
                  ))}
                </div>
              </div>
              <div className={styles.hours} aria-hidden="true">
                {Array.from({ length: 24 }, (_, hour) => (
                  <span key={hour}>{hour ? clockTime(hour * 60) : ""}</span>
                ))}
              </div>
              {weekDays.map((day, i) => (
                <div
                  key={day}
                  className={styles.dayColumn}
                  data-today={day === now || undefined}
                  onClick={(e) => addAt(e, day)}
                >
                  {weekTimed[i]?.map((item) => eventButton(item.event, { timed: item }))}
                  {day === nowParts.date && (
                    <span
                      className={styles.nowLine}
                      style={{ "--at": nowMinutes } as CSSProperties}
                      aria-hidden="true"
                    />
                  )}
                </div>
              ))}
            </div>
          ) : phone ? (
            // A phone's month: each day its number and its first two events, each a short bar of its color with
            // its title in it (fading out where a seventh of a phone is too narrow for it), then "+1" (and so
            // on). A tap on a day picks it: its events are listed under the month, in full.
            <div
              key={`month:${first}`}
              className={`${styles.month} ${styles.phoneMonth}`}
              data-slide={slide}
              data-compact-targets
            >
              {days.slice(0, 7).map((day) => (
                <div className={styles.weekday} key={day}>
                  {dateLabel(day, { weekday: "narrow" })}
                </div>
              ))}
              {days.map((day) => {
                const onDay = eventsOn(day);
                const label = dateLabel(day, { weekday: "long", day: "numeric", month: "long" });
                const isPicked = day === pickedDay;
                const count = onDay.length
                  ? `, ${onDay.length} event${onDay.length === 1 ? "" : "s"}`
                  : loading
                    ? ""
                    : ", nothing planned";
                return (
                  <div
                    key={day}
                    className={`${styles.cell} ${day.slice(0, 7) !== date.slice(0, 7) ? styles.outside : ""}`}
                    data-picked={isPicked || undefined}
                    onClick={() => setPicked(day)}
                  >
                    <button
                      className={`${styles.dayNumber} ${day === now ? styles.today : ""}`}
                      aria-label={`${label}${count}`}
                      aria-pressed={isPicked}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPicked(day);
                      }}
                    >
                      {Number(day.slice(-2))}
                    </button>
                    <span className={styles.bars} aria-hidden="true">
                      {onDay.slice(0, phoneEvents).map((event) => (
                        <span
                          key={event.id}
                          className={styles.bar}
                          data-split={membersOf(event).length > 1 || undefined}
                          style={eventColors(event)}
                        >
                          <span className={styles.barTitle}>{event.title}</span>
                        </span>
                      ))}
                      {onDay.length > phoneEvents && (
                        <span className={styles.barsMore}>+{onDay.length - phoneEvents}</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            // data-compact-targets: a day's number, events and "+N more" are smaller than a finger (e2e/checks.ts).
            // Week by week: each event in its lane (layoutWeek), one of several days a bar across them.
            <div key={`month:${first}`} className={styles.month} data-slide={slide} data-compact-targets>
              {days.slice(0, 7).map((day) => (
                <div className={styles.weekday} key={day}>
                  {dateLabel(day, { weekday: "short" })}
                </div>
              ))}
              {/* A tap anywhere on a day, but on an event, adds an event that day; its number is the button for keyboards and screen readers.
                Its first two lanes, then "+1 more" (and so on), which opens the day in the agenda with all of them. */}
              {weeks.map((week, w) =>
                week.map((day, col) => {
                  const covering = weekEvents[w].filter((item) => item.col <= col && col < item.col + item.span);
                  const hidden = covering.filter((item) => item.lane >= monthEvents).length;
                  const lanes = Math.min(monthEvents, Math.max(0, ...covering.map((item) => item.lane + 1)));
                  const label = dateLabel(day, { weekday: "long", day: "numeric", month: "long" });
                  return (
                    <div
                      key={day}
                      className={`${styles.cell} ${day.slice(0, 7) !== date.slice(0, 7) ? styles.outside : ""}`}
                      onClick={() => addOn(day)}
                    >
                      <button
                        className={`${styles.dayNumber} ${day === now ? styles.today : ""}`}
                        aria-label={`${label}, add event`}
                        onClick={(e) => {
                          e.stopPropagation();
                          addOn(day);
                        }}
                      >
                        {Number(day.slice(-2))}
                      </button>
                      {Array.from({ length: lanes }, (_, lane) => {
                        const item = covering.find((each) => each.lane === lane);
                        // An event's bar starts on its first day in the week; the days after it keep its lane free.
                        if (item?.col === col) {
                          const startDay = eventDates(item.event).start.date;
                          return eventButton(item.event, { span: item.span, time: startDay === day });
                        }
                        return <span key={`lane-${lane}`} className={styles.lane} aria-hidden="true" />;
                      })}
                      {hidden > 0 && (
                        <button
                          className={styles.more}
                          onClick={(e) => {
                            e.stopPropagation();
                            move(day, "agenda");
                          }}
                        >
                          +{hidden} more<span className={ui.srOnly}> on {label}</span>
                        </button>
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          )}
        </div>
        {view === "month" && phone && (
          // The day picked in a phone's month (today, or the month's first): its events.
          <section className={styles.dayList} aria-labelledby="picked-day">
            <h3 id="picked-day">
              <time dateTime={pickedDay}>{agendaDay(pickedDay, now)}</time>
            </h3>
            {pickedEvents.length ? (
              <ul>
                {pickedEvents.map((event) => {
                  const { start, end } = eventDates(event);
                  const from = start.date === pickedDay ? localParts(event.startsAt).time : "…";
                  const until = end.date === pickedDay ? localParts(event.endsAt).time : "…";
                  return (
                    <li key={event.id}>
                      <span className={styles.agendaTime}>{event.allDay ? "All day" : `${from} – ${until}`}</span>
                      {eventButton(event, { note: dayOfEvent(event, pickedDay) })}
                    </li>
                  );
                })}
              </ul>
            ) : (
              !loading && <p className={ui.muted}>Nothing planned.</p>
            )}
          </section>
        )}
        {phone && (
          // A phone's one way to add an event, within reach of a thumb, on the day picked: quick add, written as it
          // would be said, with the whole form in its More options. Over the Undo message, it moves up out of its way.
          <button
            type="button"
            className={styles.fab}
            aria-label="Add event"
            data-lifted={undo.pending ? "" : undefined}
            onClick={() => openPanel(`quick-event:${view === "month" ? pickedDay : date}`)}
          >
            <PlusIcon />
          </button>
        )}
      </div>
      {panel === "calendars" && (
        <Sheet title="Calendars" onClose={closePanel} styles={styles}>
          <div className={styles.sideSheet}>
            <MiniMonth
              space={space}
              date={date}
              marked={marked}
              now={now}
              shown={shown}
              onPick={(day) => {
                closePanel();
                move(day);
              }}
            />
            <Layers space={space} hidden={hidden} onToggle={toggleLayer} followed={followed} />
          </div>
        </Sheet>
      )}
      {quickDay && (
        <QuickEvent
          key={panel}
          space={space}
          userId={userId}
          day={quickDay}
          onClose={closePanel}
          onSaved={saved}
          onMore={(read) => {
            // The form, in quick add's place: back from it goes where quick add's would have.
            const next = read ? `new-event:${read.date}${read.time ? `T${read.time}` : ""}` : `new-event:${quickDay}`;
            setDraft(read && { ...read, panel: next });
            replacePanel(next);
          }}
        />
      )}
      {(selected || newEvent) && (
        <EventDialog
          key={panel}
          event={selected}
          date={newEvent?.date ?? date}
          time={newEvent?.time}
          draft={!selected && draft && draft.panel === panel ? draft : undefined}
          space={space}
          userId={userId}
          onClose={closePanel}
          onSaved={saved}
          onDelete={(event) => {
            closePanel();
            // Gone from the calendar at once; deleted for everyone when the Undo goes.
            undo.schedule({
              id: event.id,
              label: `Deleted “${event.title}”`,
              commit: () => {
                forgetEvent(client, event.id);
                eventRequest(`/${event.id}`, "DELETE")
                  // The agenda's next event takes its place.
                  .then(() => client.invalidateQueries({ queryKey: sharedKeys.upcoming }))
                  .catch((err: Error) => {
                    // Gone already: deleted by the other one meanwhile.
                    if (err instanceof ApiError && err.status === 404) return;
                    setError(err.message);
                    void client.invalidateQueries({ queryKey: sharedKeys.events });
                  });
              },
            });
          }}
        />
      )}
      <UndoToast undo={undo} />
    </section>
  );
}
