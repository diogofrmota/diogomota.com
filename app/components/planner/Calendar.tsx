"use client";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { holdKeyboard } from "@/components/common/hold-keyboard";
import { reducedMotion, useSettled } from "@/components/common/motion";
import { AddButton } from "@/components/common/parts";
import { focusAfterDelete, focusAfterUndo } from "@/components/common/refocus";
import { Sheet } from "@/components/common/Sheet";
import { FailedState, OfflineLine, OfflineState } from "@/components/common/States";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast, type Undoable } from "@/components/common/Undo";
import { useAddKey } from "@/components/common/useAddKey";
import { useAppView } from "@/hooks/useAppView";
import { useMedia } from "@/hooks/useMedia";
import { dateLabel, datePlus, eventDates, localParts, type CalendarEvent } from "@/lib/calendar";
import type { RepeatScope } from "@/lib/event-repeats";
import type { Group } from "@/lib/group-types";
import { useCalendarData, useClock } from "./calendar-data";
import { moveChange, shifted, type Shift, type Times } from "./calendar-move";
import { useOpenEvent } from "./calendar-open";
import { taskPanel, tickedOff } from "./calendar-tasks";
import { useSavedView, type Mode } from "./calendar-view";
import { Agenda, useDayInView, WeekStrip } from "./CalendarAgenda";
import { AgendaShape, CalendarShape } from "./CalendarShape";
import { DayList, MonthGrid, PhoneMonth } from "./CalendarMonth";
import { Layers, MiniMonth, monday, useFollowed } from "./CalendarSide";
import { CalendarSearch } from "./CalendarSearch";
import { CalendarToolbar } from "./CalendarToolbar";
import { WeekGrid } from "./CalendarWeek";
import type { EventDraft } from "./event-form";
import { EventDialog } from "./EventDialog";
import { dayOf } from "./EventParts";
import { InvitePrompt } from "./InvitePrompt";
import { hiddenBy, untickChanges, type SavedEvent, type TaskChange } from "./planner-data";
import { celebrateTicks } from "./progress";
import { QuickEvent } from "./QuickEvent";
import { shownGroup } from "./shown-group";
import { TaskPeek } from "./TaskPeek";
import { useToday } from "./useToday";
import styles from "./Calendar.module.css";
import sideStyles from "./CalendarSide.module.css";

/** The agenda shows this many events at first, and Show more adds as many. */
const agendaPage = 20;
/** How long an event just added or moved stays marked as such (its highlight plays once). */
const freshMs = 3000;

/**
 * The grid showing now, about to be replaced by another period's in the same view: a
 * copy of it stays over the new one and slides out the other way (the agenda fades), 20%
 * quicker than the new one comes in, so the old state and the new overlap
 * (Calendar.module.css, [data-leaving]). Hidden from screen readers, no taps. Never
 * for another view: a month over an agenda is a heap of both.
 */
function leaveGrid(scroller: HTMLElement | null, slide: "forward" | "back") {
  const grid = scroller?.querySelector<HTMLElement>(":scope > [data-slide]:not([data-leaving])");
  if (!scroller || !grid || reducedMotion()) return;
  const copy = grid.cloneNode(true) as HTMLElement;
  copy.dataset.leaving = slide;
  copy.removeAttribute("data-compact-targets");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  for (const element of copy.querySelectorAll("[id]")) element.removeAttribute("id");
  // Nor taken for the rows and days themselves (the focus after a delete, the day in view).
  for (const element of copy.querySelectorAll("[data-row]")) element.removeAttribute("data-row");
  for (const element of copy.querySelectorAll("[data-agenda-day]")) element.removeAttribute("data-agenda-day");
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
/** Takes the copies still on their way out: what shows next isn't laid out as they are. */
function dropLeaving(scroller: HTMLElement | null) {
  for (const copy of scroller?.querySelectorAll(":scope > [data-leaving]") ?? []) copy.remove();
}

// A phone's month is laid out differently from a larger screen's.
const usePhone = () => useMedia("(max-width: 47.99rem)");
// A computer's screen has room for the small month and the calendars beside the calendar.
const useWide = () => useMedia("(min-width: 64rem)");

// A new event's panel can include a date and time, including older saved links.
function parseSlot(panel: string | undefined, kind: "new-event" | "quick-event") {
  if (!panel?.startsWith(`${kind}:`)) return null;
  const [date, time] = panel.slice(kind.length + 1).split("T");
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date, time: /^\d{2}:\d{2}$/.test(time ?? "") ? time : undefined } : null;
}

/** One function for good, running `run` as it was last rendered: the grids (memo) aren't drawn again for it. */
function useSteady<Args extends unknown[]>(run: (...args: Args) => void) {
  const latest = useRef(run);
  useLayoutEffect(() => {
    latest.current = run;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}

/** "Sat 26 Dec", with the year when it isn't this one: a day, as the message about what was added or moved says it. */
const saidDay = (day: string, now: string) =>
  dateLabel(day, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(day.slice(0, 4) !== now.slice(0, 4) && { year: "numeric" }),
  }).replace(",", "");

/** Whether an event (or one of its dates) is on screen, whole or nearly: the message then needs no way to it. */
function inSight(id: string) {
  return [...document.querySelectorAll<HTMLElement>("[data-row]")].some((row) => {
    const own = row.dataset.row!;
    if (own !== id && !own.startsWith(`${id}_`)) return false;
    const box = row.getBoundingClientRect();
    const place = row.closest("[role=region]")?.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    return box.width > 0 && middle > Math.max(0, place?.top ?? 0) && middle < Math.min(innerHeight, place?.bottom ?? 0);
  });
}

/** The panel with the form a change was typed in: a new event's, or the event's. */
function formOf({ kind, event, draft }: SavedEvent) {
  if (!draft) return null;
  return kind === "updateEvent"
    ? `event:${draft.id}`
    : `${draft.form === "event" ? "new" : "quick"}-event:${dayOf(event)}`;
}

const subscribeNever = () => () => {};

/**
 * The group's calendar. Which view it opens on, and how it is laid out, are the
 * browser's to know (the view last picked, the size of the screen), so the server
 * sends its shape and the calendar takes its place once hydrated.
 */
export function Calendar(props: { group: Group; userId: string; used: boolean }) {
  const inBrowser = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  return inBrowser ? <CalendarView {...props} /> : <CalendarShape />;
}

function CalendarView({ group, userId, used }: { group: Group; userId: string; used: boolean }) {
  const phone = usePhone();
  const wide = useWide();
  const now = useToday();
  const clockNow = useClock();
  // The month shown, by one of its days; the agenda starts on it (today at first).
  const [date, setDate] = useState(now);
  // Null: the view last picked on this device; with none, a phone's day by day, and the month elsewhere.
  const [mode, setMode] = useState<Mode | null>(null);
  const savedView = useSavedView();
  const wanted: Mode = mode ?? savedView ?? (phone ? "agenda" : "month");
  // A phone shows the month for the week.
  const view: Mode = phone && wanted === "week" ? "month" : wanted;
  const phoneMonth = phone && view === "month";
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
  const { panels, openPanel, closePanel, replacePanel } = useAppView();
  const panel = panels.at(-1);
  // What quick add read, for the form its More options opens (the panel it is for).
  const [draft, setDraft] = useState<(EventDraft & { panel: string }) | null>(null);
  // The panel that opens on its form, for what was typed there and refused.
  const [typed, setTyped] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number; done: boolean } | null>(null);

  // The agenda's day at the top of the screen: a phone's strip marks it, and the bar names its month.
  const dayInView = useDayInView(view === "agenda", date) ?? date;
  const stripDay = phone && view === "agenda" ? dayInView : null;
  const data = useCalendarData({ group, view, date, stripDay, agendaCount });
  const { days, weekStart, weekDays, query, loaded, missing, changes, moving, events, byDay, tasks, shown } = data;
  const { undo, refused } = changes;
  const { change: changeTask, latest: latestLists, undo: tickUndo } = data.taskLists;
  const client = useQueryClient();
  const followed = useFollowed(true);
  // A phone's picked day: the one tapped, else the day the month is shown by (today, or its first).
  const pickedDay = picked && days.includes(picked) ? picked : date;

  const selectedId = panel?.startsWith("event:") ? panel.slice(6) : null;
  const opened = useOpenEvent(selectedId, data.loadedEvents, loaded || query.isError, moving);
  const taskId = panel?.startsWith(taskPanel) ? panel.slice(taskPanel.length) : null;
  const openTask = taskId
    ? data.taskLists.shown
        ?.flatMap((list) => list.tasks.map((task) => ({ task, list: list.name })))
        .find(({ task }) => task.id === taskId)
    : undefined;
  const [searched, setSearched] = useState("");
  const newEvent = parseSlot(panel, "new-event");
  const quick = parseSlot(panel, "quick-event");

  // Just added or moved: it says so once, where it is.
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => {
    if (!fresh) return;
    const timer = setTimeout(() => setFresh(null), freshMs);
    return () => clearTimeout(timer);
  }, [fresh]);

  // Another view (or a screen turned, with a month of another shape): nothing of the one before stays, before
  // the new one is painted.
  useLayoutEffect(() => {
    const at = scroller.current;
    return () => dropLeaving(at);
  }, [view, phone]);

  // Moving to another period or view: the grid, keyed by what it shows, is a
  // new one, which slides in from the side of its dates (later from the right,
  // earlier from the left) or fades in (Calendar.module.css). Nothing waits on it.
  function go(next: string, nextView: Mode = view) {
    const direction = next < date ? "back" : "forward";
    const moves = nextView === view && next !== date;
    if (moves) leaveGrid(scroller.current, direction);
    setSlide(moves ? direction : "fade");
    // Another view starts at its top (the week scrolls itself to the morning).
    if (nextView !== view && scroller.current) scroller.current.scrollTop = 0;
    // The agenda and a phone's month scroll with the page.
    if (nextView === "agenda" || phone) window.scrollTo({ top: 0 });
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
      go(next === monday(now) ? now : next);
      return;
    }
    const next = new Date(`${date.slice(0, 7)}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + direction);
    const day = next.toISOString().slice(0, 10);
    go(day.slice(0, 7) === now.slice(0, 7) ? now : day);
  }
  // A swipe along a phone's strip of days goes to the week before or after (its Monday, or today in this week).
  function navigateWeek(direction: number) {
    const next = datePlus(weekStart, direction * 7);
    go(next === monday(now) ? now : next, "agenda");
  }
  const away =
    view === "week"
      ? weekStart !== monday(now)
      : view === "agenda"
        ? dayInView !== now
        : phone
          ? pickedDay !== now
          : date.slice(0, 7) !== now.slice(0, 7);

  // A new event is written in quick add, on the day (and at the time) picked unless the words say another;
  // the whole form is in its More options.
  const slot = (day: string, time?: string) => `${day}${time ? `T${time}` : ""}`;
  const addOn = useSteady((day: string, time?: string) => openPanel(`quick-event:${slot(day, time)}`));
  useAddKey(() => addOn(phoneMonth ? pickedDay : date));
  const openEvent = useSteady((event: CalendarEvent) => {
    setTyped(null);
    openPanel(event.task ? event.id : `event:${event.id}`);
  });

  /** Whether what goes to a day is on screen there. */
  function isShowing(day: string) {
    if (view === "week") return weekDays.includes(day);
    if (view === "month") return phone ? day === pickedDay : days.includes(day);
    const listed = document.querySelector(`[data-agenda-day="${day}"]`)?.getBoundingClientRect();
    return !!listed && listed.bottom > 0 && listed.top < innerHeight * 0.8;
  }
  /** To a day, from the message that something is on it. */
  function show(day: string, id: string) {
    const listed = view === "agenda" && document.querySelector(`[data-agenda-day="${day}"]`);
    if (listed) listed.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    else go(day);
    setFresh(id);
  }
  /** Says what became of an event, with a way to it when it isn't on screen: once the form over it has gone. */
  function tell(label: string, day: string, id: string) {
    setFresh(id);
    setTimeout(() => {
      tickUndo.commit();
      undo.tell(label, inSight(id) ? undefined : { label: "Show", run: () => show(day, id) });
    }, 60);
  }
  // A new or changed event (the form, quick add), once the server has it or it is kept here to be sent later
  // (rejects when it is refused). By then its form may have been left with Back: what is open now stays.
  async function save(change: SavedEvent, isOpen: () => boolean) {
    // First what waits for its Undo: it was done before this.
    undo.commit();
    const from = panel;
    try {
      await changes.save(change);
    } catch (error) {
      if (!isOpen())
        undo.tell(
          `“${change.event.title}” wasn’t saved. ${(error as Error).message} What you typed is kept.`,
          from ? { label: "Open", run: () => openTyped(from) } : undefined,
        );
      throw error;
    }
    if (isOpen()) closePanel();
    const { event } = change;
    const day = dayOf(event);
    const id = change.kind === "updateEvent" ? (change.newId ?? change.id) : change.id;
    if (change.kind === "addEvent") tell(`Added to ${saidDay(day, now)}`, day, id);
    else if (dayOf(change.was) !== day) tell(`Moved to ${saidDay(day, now)}`, day, id);
    else tell(`Saved “${event.title}”`, day, id);
  }
  /** A form opened again for what was typed there and refused. */
  function openTyped(form: string) {
    changes.dismissError();
    setTyped(form);
    openPanel(form);
  }
  // One sent later and refused says so over the calendar, which may be scrolled well past it.
  const says = useRef<HTMLDivElement>(null);
  const sayRefused = useEffectEvent((form: string, message: string) => {
    if (undo.pending && !undo.pending.telling) return;
    if ((says.current?.getBoundingClientRect().bottom ?? 0) < 60)
      undo.tell(message, { label: "Open", run: () => openTyped(form) });
  });
  const refusedForm = refused && formOf(refused);
  useEffect(() => {
    if (refusedForm) sayRefused(refusedForm, changes.error);
  }, [refusedForm, changes.error]);
  /** Moved without the form (dragged, or Move on its page): where it goes at once, and sent once its Undo goes. */
  const move = useSteady((event: CalendarEvent, times: Times | null, scope: RepeatScope = "this") => {
    tickUndo.commit();
    if (!times) return undo.tell("That time doesn’t exist that day: the clocks move forward.");
    const change = { ...moveChange(event, times, scope), group: shownGroup() };
    const day = dayOf({ ...times, allDay: event.allDay });
    const before = dayOf(event);
    const id = "newId" in change && change.newId ? change.newId : event.id;
    const [from, to] = [event.startsAt, times.startsAt].map((instant) => localParts(instant).time);
    const undoable: Undoable = {
      label:
        times.startsAt === event.startsAt
          ? event.allDay
            ? `Until ${saidDay(eventDates(times).end.date, now)} now`
            : `Ends at ${localParts(times.endsAt).time} now`
          : `Moved to ${[day !== before && saidDay(day, now), !event.allDay && from !== to && to].filter(Boolean).join(", ")}`,
      commit: () => changes.change(change),
      ...(!isShowing(day) && { action: { label: "Show", run: () => show(day, id) } }),
    };
    undo.schedule(undoable);
    data.setMove({ undoable, change });
    setFresh(id);
  });
  const drop = useSteady((event: CalendarEvent, shift: Shift) => move(event, shifted(event, shift)));

  function remove(event: CalendarEvent, scope: RepeatScope) {
    undo.commit();
    tickUndo.commit();
    focusAfterDelete(event.id);
    closePanel();
    setRemoved(event.id);
    // Gone from the calendar at once; deleted for everyone when the Undo goes.
    undo.schedule({
      id: hiddenBy(event, scope),
      label: `Deleted ${scope === "this" ? "" : scope === "all" ? "every " : "this and later "}“${event.title}”`,
      commit: () => changes.change({ kind: "deleteEvent", id: event.id, ...(scope !== "this" && { scope }) }),
    });
  }
  // Undone, what was deleted or moved takes the focus where it is again.
  const [removed, setRemoved] = useState<string | null>(null);
  const undoes = useMemo(
    () => ({
      ...undo,
      undo: () => {
        const back = removed && undo.pending?.id ? removed : null;
        undo.undo();
        if (back) focusAfterUndo(back);
      },
    }),
    [undo, removed],
  );

  // The task just ticked off: it stays in its place in the agenda with its Undo.
  const [ticked, setTicked] = useState<CalendarEvent | null>(null);
  /** As in Tasks, with the same Undo: back in its place, a repeating one due when it was. */
  const tickOff = useSteady((id: string) => {
    const before = latestLists.current ?? [];
    const task = before.flatMap((list) => list.tasks).find((each) => each.id === id);
    if (!task || task.isComplete) return;
    undo.commit();
    const event = tasks.find((each) => each.task?.id === id) ?? null;
    setTicked(event);
    const group = shownGroup();
    const change: TaskChange = { kind: "updateTask", id, fields: tickedOff(task), today: now, group };
    celebrateTicks(client, { lists: before, changes: [change], userId, today: now });
    changeTask(change);
    tickUndo.schedule({
      id: event?.id,
      label: `Ticked off “${task.title}”`,
      commit: () => {},
      onUndo: () => {
        for (const change of untickChanges(before, [task], latestLists.current ?? [], now))
          changeTask({ ...change, group });
        if (event) focusAfterUndo(event.id);
      },
    });
  });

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

  // The days showing, marked in the small month: the week's, or the agenda's first.
  const marked =
    view === "week"
      ? { from: weekStart, to: datePlus(weekStart, 6) }
      : view === "agenda"
        ? { from: dayInView, to: dayInView }
        : phone
          ? { from: pickedDay, to: pickedDay }
          : null;
  // The agenda's rows come in one after another the first time they show.
  const settled = useSettled(view === "agenda" && loaded);
  const dayProps = {
    group,
    now,
    clockNow,
    onOpen: openEvent,
    onTick: tickOff,
    ticked,
    tickUndo,
    fresh,
  };
  const failed = query.isError && !loaded && !missing;
  const loading = !loaded && !missing && !failed;
  const retry = () => void query.refetch();
  const mini = { group, date, marked, now, shown, tasks, moving };

  // The top bar's Calendar names the view; the h1 is for screen readers.
  return (
    <section className={styles.calendar} data-view={view} data-phone={phone || undefined} aria-label="Shared calendar">
      <h1 className={ui.srOnly}>Calendar</h1>
      <div className={styles.main}>
        <CalendarToolbar
          view={view}
          date={view === "agenda" ? dayInView : date}
          weekStart={weekStart}
          now={now}
          phone={phone}
          wide={wide}
          away={away}
          onNavigate={navigate}
          onToday={() => {
            if (view === "agenda" && date === now)
              window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
            else go(now);
          }}
          onView={(next) => go(date, next)}
          onCalendars={() => openPanel("calendars")}
          onSearch={() => {
            holdKeyboard();
            openPanel("search");
          }}
          onAdd={() => addOn(date)}
        />
        {stripDay && (
          <WeekStrip
            weekDays={weekDays}
            events={data.stripEvents}
            shown={shown}
            date={stripDay}
            now={now}
            group={group}
            onPick={(day) => go(day, "agenda")}
            onWeek={navigateWeek}
          />
        )}
        <div ref={says} className={styles.says}>
          {/* Also over events kept from before: they may be out of date. */}
          {query.isError && loaded && <Alert onRetry={retry}>{query.error.message}</Alert>}
          {data.taskLists.error && <Alert onDismiss={data.taskLists.dismissError}>{data.taskLists.error}</Alert>}
          {changes.error && (
            <Alert onDismiss={changes.dismissError}>
              {changes.error}
              {refusedForm && (
                <>
                  {" "}
                  <button type="button" className={styles.openTyped} onClick={() => openTyped(refusedForm)}>
                    Open it
                  </button>
                </>
              )}
            </Alert>
          )}
          {missing && <OfflineState what={view === "agenda" ? "Your calendar loads" : `This ${view} loads`} />}
          {failed && <FailedState message="Your calendar couldn’t be loaded." onRetry={retry} />}
        </div>
        <p className={ui.srOnly} role="status">
          {loading && view !== "agenda" ? `Loading the ${view}…` : ""}
        </p>
        <div
          ref={scroller}
          className={styles.scroller}
          // The month and the week scroll in their box, so it takes the focus for the keyboard; the agenda scrolls with the page.
          tabIndex={view === "agenda" || phone ? undefined : 0}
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
            loaded || (missing && changes.shown?.length) ? (
              <Agenda
                {...dayProps}
                agenda={data.agenda.days}
                date={date}
                known={loaded}
                settled={settled}
                slide={slide}
                moreEvents={data.more}
                loadingMore={data.loadingMore}
                hiddenCount={data.agenda.hiddenCount}
                onShowHidden={data.showLayers}
                onShowMore={() => setAgendaCount((n) => n + agendaPage)}
              />
            ) : (
              !missing && !failed && <AgendaShape />
            )
          ) : view === "week" ? (
            <WeekGrid
              weekDays={weekDays}
              events={events}
              loaded={loaded}
              loading={loading}
              now={now}
              clockNow={clockNow}
              slide={slide}
              group={group}
              fresh={fresh}
              onOpen={openEvent}
              onAdd={addOn}
              onMove={drop}
            />
          ) : phone ? (
            <PhoneMonth
              days={days}
              date={date}
              events={events}
              byDay={byDay}
              now={now}
              slide={slide}
              group={group}
              known={loaded}
              loading={loading}
              hiddenByDay={data.hiddenByDay}
              pickedDay={pickedDay}
              onPick={setPicked}
            />
          ) : (
            <MonthGrid
              days={days}
              date={date}
              events={events}
              byDay={byDay}
              now={now}
              slide={slide}
              group={group}
              known={loaded}
              loading={loading}
              fresh={fresh}
              onOpen={openEvent}
              onAdd={addOn}
              onMore={(day) => go(day, "agenda")}
              onMove={drop}
            />
          )}
        </div>
        {phoneMonth && !failed && (
          <DayList
            {...dayProps}
            day={pickedDay}
            byDay={byDay}
            loading={!loaded && !missing}
            known={loaded}
            hiddenCount={data.hiddenByDay.get(pickedDay)?.length ?? 0}
            onShowHidden={data.showLayers}
          />
        )}
        <div className={styles.invite}>
          <InvitePrompt group={group} used={used || data.events.length > 0} />
        </div>
        {phone && (
          // A phone's one way to add an event, on the day picked.
          <AddButton
            label="Add event"
            undo={undo.pending ? undo : tickUndo}
            onClick={() => {
              holdKeyboard();
              addOn(phoneMonth ? pickedDay : date);
            }}
          />
        )}
      </div>
      {wide && (
        // A computer's: the small month, then the calendars, on the left of the toolbar and the
        // grid but after them for the keyboard: they are what the page is for.
        <aside className={styles.side} aria-label="Days and calendars">
          <MiniMonth {...mini} onPick={(day) => go(day)} compact />
          <Layers group={group} hidden={data.hidden} onToggle={data.toggleLayer} followed={followed} />
        </aside>
      )}
      {panel === "calendars" && (
        <Sheet title="Calendars" onClose={closePanel}>
          <div className={sideStyles.sideSheet}>
            <MiniMonth
              {...mini}
              onPick={(day) => {
                closePanel();
                go(day);
                if (phoneMonth) setPicked(day);
              }}
            />
            <Layers group={group} hidden={data.hidden} onToggle={data.toggleLayer} followed={followed} />
          </div>
        </Sheet>
      )}
      {panel === "search" && (
        <CalendarSearch text={searched} onText={setSearched} group={group} onOpen={openEvent} onClose={closePanel} />
      )}
      {openTask && (
        <TaskPeek
          {...openTask}
          group={group}
          onClose={closePanel}
          onTick={() => {
            closePanel();
            tickOff(openTask.task.id);
          }}
        />
      )}
      {quick && (
        <QuickEvent
          key={panel}
          group={group}
          userId={userId}
          day={quick.date}
          time={quick.time}
          onClose={closePanel}
          onSave={save}
          onMore={(read) => {
            // The form, in quick add's place: back from it goes where quick add's would have.
            const next = `new-event:${read ? slot(read.date, read.time) : slot(quick.date, quick.time)}`;
            setDraft(read && { ...read, panel: next });
            replacePanel(next);
          }}
        />
      )}
      {(selectedId || newEvent) && (
        <EventDialog
          key={panel}
          id={selectedId}
          editing={typed === panel}
          event={newEvent ? undefined : opened.event}
          absent={newEvent ? null : opened.absent}
          gone={opened.gone}
          next={opened.next}
          date={newEvent?.date ?? date}
          time={newEvent?.time}
          draft={newEvent && draft && draft.panel === panel ? draft : undefined}
          group={group}
          userId={userId}
          onClose={() => {
            setTyped(null);
            closePanel();
          }}
          onSave={save}
          onMove={move}
          onDelete={remove}
          onOpen={(event) => replacePanel(`event:${event.id}`)}
        />
      )}
      {loaded && <OfflineLine asOf={query.dataUpdatedAt} />}
      <UndoToast undo={undoes} />
      <UndoToast undo={tickUndo} />
    </section>
  );
}
