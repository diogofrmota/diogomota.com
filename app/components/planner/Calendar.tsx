"use client";
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type PointerEvent } from "react";
import { useChanges, useShown } from "@/components/common/changes";
import { reducedMotion, useSettled } from "@/components/common/motion";
import { PlusIcon } from "@/components/common/icons";
import { Sheet } from "@/components/common/Sheet";
import { Spinner } from "@/components/common/Spinner";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast } from "@/components/common/Undo";
import { useAppView } from "@/hooks/useAppView";
import { useMedia } from "@/hooks/useMedia";
import { ApiError } from "@/lib/api-request";
import { datePlus, eventDates, localInstants, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { taskEvents, taskPanel, tickedOff } from "./calendar-tasks";
import { useSavedView, type Mode } from "./calendar-view";
import { Agenda, agendaByDay, WeekStrip } from "./CalendarAgenda";
import { DayList, MonthGrid, PhoneMonth } from "./CalendarMonth";
import {
  Layers,
  MiniMonth,
  monday,
  monthRange,
  rangeQuery,
  shownIn,
  useFollowed,
  useHiddenLayers,
} from "./CalendarSide";
import { CalendarSearch } from "./CalendarSearch";
import { CalendarToolbar } from "./CalendarToolbar";
import { WeekGrid } from "./CalendarWeek";
import type { EventDraft } from "./event-form";
import { EventDialog } from "./EventDialog";
import { InvitePrompt } from "./InvitePrompt";
import { QuickEvent } from "./QuickEvent";
import { shownGroup } from "./shown-group";
import { TaskPeek } from "./TaskPeek";
import {
  eventChanges,
  hiddenBy,
  isHidden,
  loadEvents,
  plannerKeys,
  taskChanges,
  untickChanges,
  useEventChanges,
  type SavedEvent,
} from "./planner-data";
import { usePlannerVersion } from "./usePlannerVersion";
import { tasksQuery } from "./useTasks";
import { useToday } from "./useToday";
import styles from "./Calendar.module.css";
import dialog from "./CalendarDialog.module.css";
import eventStyles from "./CalendarEvent.module.css";
import sideStyles from "./CalendarSide.module.css";

const noEvents: CalendarEvent[] = [];
/** The agenda shows this many events at first, and Show more adds as many. */
const agendaPage = 20;
/** While it is on screen, it asks this often whether the others changed something, and only then for the events. */
const liveMs = 20_000;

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
function parseSlot(panel: string | undefined, kind: "new-event" | "quick-event") {
  if (!panel?.startsWith(`${kind}:`)) return null;
  const [date, time] = panel.slice(kind.length + 1).split("T");
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { date, time: /^\d{2}:\d{2}$/.test(time ?? "") ? time : undefined } : null;
}

/**
 * N adds an event, with the focus in the page (Skip to content puts it there, and so
 * does a click). Not from anywhere, nor while typing or in a dialog: said out loud to
 * a computer that takes dictation, or typed, an n is only an n (WCAG 2.1.4).
 */
function useAddKey(add: () => void) {
  const onAdd = useEffectEvent(add);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "n" || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target as Element;
      if (!target.closest("main") || target.closest("input, select, textarea, [contenteditable], dialog")) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      onAdd();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

export function Calendar({ group, userId }: { group: Group; userId: string }) {
  const phone = usePhone();
  const wide = useWide();
  const now = useToday();
  // The month shown, by one of its days; the agenda starts on it (today at first).
  const [date, setDate] = useState(now);
  // Null: the view last picked on this device, or the month. A phone shows the month for the week.
  const [mode, setMode] = useState<Mode | null>(null);
  const savedView = useSavedView();
  const wanted: Mode = mode ?? savedView ?? "month";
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
  // What quick add read, for the form its More options opens (the panel it is for).
  const [draft, setDraft] = useState<(EventDraft & { panel: string }) | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number; done: boolean } | null>(null);

  // The month: its six weeks, from the Monday of its first.
  const month = useMemo(() => monthRange(date.slice(0, 7)), [date]);
  const { days } = month;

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
  const agendaKey = plannerKeys.upcomingFrom(agendaFrom, agendaCount);
  const agendaQuery = useQuery({
    queryKey: agendaKey,
    queryFn: ({ signal }) =>
      loadEvents<CalendarEvent[]>(
        `?${new URLSearchParams({ from: agendaFrom, limit: String(agendaCount + 1) })}`,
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
  const shownKey =
    view === "month"
      ? plannerKeys.eventRange(month.from, month.to)
      : view === "week"
        ? plannerKeys.eventRange(weekFrom, weekTo)
        : agendaKey;
  // With the changes not sent yet; days that aren't on this device show only what was added to them here.
  const changes = useEventChanges(query.data ?? (missing ? noEvents : undefined), shownKey);
  const { undo, hidden: deleted } = changes;
  const week = useShown(eventChanges, weekQuery.data, plannerKeys.eventRange(weekFrom, weekTo)).shown;
  // The calendars hidden on this device (CalendarSide): their events don't show, in any view.
  const [hidden, toggleLayer, showLayers] = useHiddenLayers(group.id);
  const shown = useMemo(() => shownIn(hidden, group), [hidden, group]);
  const followed = useFollowed(true);
  const loadedEvents = useMemo(
    () => (changes.shown ?? noEvents).filter((event) => !isHidden(event, deleted)),
    [changes.shown, deleted],
  );
  // The tasks due, a calendar of their own.
  const taskQuery = useQuery(tasksQuery);
  const taskLists = useChanges(taskChanges, taskQuery.data);
  const { change: changeTask, latest: latestLists } = taskLists;
  const tasks = useMemo(() => taskEvents(taskLists.shown ?? []), [taskLists.shown]);
  const everything = useMemo(() => [...loadedEvents, ...tasks], [loadedEvents, tasks]);
  const weekWithTasks = useMemo(
    () => [...(week ?? noEvents).filter((event) => !isHidden(event, deleted)), ...tasks],
    [week, deleted, tasks],
  );
  const events = useMemo(() => everything.filter(shown), [everything, shown]);
  const hiddenEvents = useMemo(() => everything.filter((event) => !shown(event)), [everything, shown]);

  // What the others change shows here too, within a moment. Not while changes made here are going out: an
  // answer from before them would show them undone for a moment.
  const client = useQueryClient();
  const saving = useIsMutating({ mutationKey: eventChanges.changeKey }) > 0;
  const savingTasks = useIsMutating({ mutationKey: taskChanges.changeKey }) > 0;
  usePlannerVersion("events", {
    everyMs: liveMs,
    paused: saving,
    onChange: () => {
      void client.invalidateQueries({ queryKey: plannerKeys.events });
      void client.invalidateQueries({ queryKey: ["shared", "event"] });
    },
  });
  usePlannerVersion("tasks", { everyMs: liveMs, paused: savingTasks, onChange: taskLists.reload });
  const loadingMore = view === "agenda" && agendaQuery.isPlaceholderData;
  // The agenda loads agendaCount at a time, hidden ones too: whether there are more counts them all.
  const moreEvents = view === "agenda" && (loadingMore || loadedEvents.length > agendaCount);
  const [agenda, agendaHidden] = useMemo((): [[string, CalendarEvent[]][], number] => {
    if (view !== "agenda") return [[], 0];
    const page = loadedEvents.slice(0, agendaCount);
    const until = moreEvents && page.length ? eventDates(page[page.length - 1]).start.date : null;
    const all = [...page, ...tasks].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const missing = agendaByDay(
      all.filter((event) => !shown(event)),
      date,
      until,
    );
    return [
      agendaByDay(all.filter(shown), date, until),
      new Set(missing.flatMap(([, onDay]) => onDay.map(({ id }) => id))).size,
    ];
  }, [view, loadedEvents, agendaCount, date, moreEvents, shown, tasks]);

  // Now, on the week's clock and in the agenda: its line moves (and "in 2h" counts down) every minute.
  const [clockNow, setClockNow] = useState(() => Date.now());
  useEffect(() => {
    if (view === "month") return;
    const timer = setInterval(() => setClockNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [view]);
  // A phone's picked day: the one tapped, else the day the month is shown by (today, or its first).
  const pickedDay = picked && days.includes(picked) ? picked : date;

  const panel = panels.at(-1);
  const selectedId = panel?.startsWith("event:") ? panel.slice(6) : null;
  const loaded = selectedId ? loadedEvents.find((e) => e.id === selectedId) : undefined;
  // An event opened from a link may be in another period: it loads on its own.
  const single = useQuery({
    queryKey: plannerKeys.event(selectedId),
    queryFn: ({ signal }) => loadEvents<CalendarEvent>(`/${selectedId}`, signal),
    enabled: !!selectedId && !loaded && !query.isPlaceholderData && query.isSuccess,
  });
  const alone = useShown(eventChanges, single.data && [single.data], plannerKeys.event(selectedId)).shown;
  // Its answer from before stays when a new one says it is gone.
  const gone = single.error instanceof ApiError && single.error.status === 404;
  const found = loaded ?? (selectedId && !gone ? alone?.find((event) => event.id === selectedId) : undefined);
  // The one open stays open, as it last was, while someone else moves it out of the days loaded, or deletes it:
  // what was being typed over it isn't lost.
  const [lastOpen, setLastOpen] = useState<CalendarEvent | null>(null);
  if (found && found !== lastOpen) setLastOpen(found);
  const selected = found ?? (selectedId && lastOpen?.id === selectedId ? lastOpen : undefined);
  const taskId = panel?.startsWith(taskPanel) ? panel.slice(taskPanel.length) : null;
  const openTask = taskId
    ? taskLists.shown
        ?.flatMap((list) => list.tasks.map((task) => ({ task, list: list.name })))
        .find(({ task }) => task.id === taskId)
    : undefined;
  const [searched, setSearched] = useState("");
  const newEvent = parseSlot(panel, "new-event");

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
  // A new event is written in quick add, on the day (and at the time) picked unless the words say another;
  // the whole form is in its More options.
  const slot = (day: string, time?: string) => `${day}${time ? `T${time}` : ""}`;
  const addOn = (day: string, time?: string) => openPanel(`quick-event:${slot(day, time)}`);
  useAddKey(() => addOn(phoneMonth ? pickedDay : date));
  const openEvent = (event: CalendarEvent) => openPanel(event.task ? event.id : `event:${event.id}`);
  /** As in Tasks, with the same Undo: back in its place, a repeating one due when it was. */
  function tickOff(id: string) {
    const before = latestLists.current ?? [];
    const task = before.flatMap((list) => list.tasks).find((each) => each.id === id);
    closePanel();
    if (!task || task.isComplete) return;
    const group = shownGroup();
    changeTask({ kind: "updateTask", id, fields: tickedOff(task), today: now, group });
    undo.schedule({
      label: `Ticked off “${task.title}”`,
      commit: () => {},
      onUndo: () => {
        for (const change of untickChanges(before, [task], latestLists.current ?? [], now))
          changeTask({ ...change, group });
      },
    });
  }
  // A new or changed event (the form, quick add), once the server has it or it is kept here to be sent later
  // (rejects when it is refused). The month and the week go to its day; the agenda stays, unless the event is
  // over before it starts.
  async function save(change: SavedEvent) {
    await changes.save(change);
    const { event } = change;
    if (view !== "agenda" || event.endsAt <= agendaFrom) {
      setDate(localParts(event.startsAt).date);
      // On a phone, its events are the ones listed: not those of the day tapped before.
      setPicked(null);
    }
  }
  const quick = parseSlot(panel, "quick-event");
  // A swipe along a phone's strip of days goes to the week before or after (its Monday, or today in this week).
  function moveWeek(direction: number) {
    const next = datePlus(weekStart, direction * 7);
    move(next === monday(now) ? now : next, "agenda");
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

  // The days showing, marked in the small month: the week's, or the agenda's first.
  const marked =
    view === "week"
      ? { from: weekStart, to: datePlus(weekStart, 6) }
      : view === "agenda"
        ? { from: date, to: date }
        : null;
  // The agenda's rows come in one after another the first time they show.
  const settled = useSettled(agenda.length > 0);

  // The top bar's Calendar names the view; the h1 is for screen readers.
  return (
    <section
      className={`${styles.calendar} ${view === "agenda" ? styles.agendaView : ""} ${phoneMonth ? styles.phoneMonthView : ""}`}
      aria-label="Shared calendar"
    >
      <h1 className={ui.srOnly}>Calendar</h1>
      <div className={styles.main}>
        <InvitePrompt group={group} />
        <CalendarToolbar
          view={view}
          date={date}
          weekStart={weekStart}
          phone={phone}
          wide={wide}
          onNavigate={navigate}
          onToday={() => move(now)}
          onView={(next) => move(date, next)}
          onCalendars={() => openPanel("calendars")}
          onSearch={() => openPanel("search")}
          onAdd={() => addOn(date)}
        />
        {phone && view === "agenda" && (
          <WeekStrip
            weekDays={weekDays}
            events={weekWithTasks}
            shown={shown}
            date={date}
            now={now}
            group={group}
            onPick={(day) => move(day, "agenda")}
            onWeek={moveWeek}
          />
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
        {taskLists.error && <Alert onDismiss={taskLists.dismissError}>{taskLists.error}</Alert>}
        {changes.error && <Alert onDismiss={changes.dismissError}>{changes.error}</Alert>}
        {loading && !query.isPending && !missing && (
          // Another period on its way: over the grid, and only once it takes a moment.
          <div className={styles.loadingPeriod}>
            <Spinner label={`Loading the ${view}…`} />
          </div>
        )}
        <div
          ref={scroller}
          className={`${styles.scroller} ${eventStyles.events} ${view === "agenda" ? styles.agendaScroller : ""}`}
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
            <Agenda
              agenda={agenda}
              date={date}
              loaded={!!query.data}
              now={now}
              clockNow={clockNow}
              settled={settled}
              slide={slide}
              moreEvents={moreEvents}
              loadingMore={loadingMore}
              hiddenCount={agendaHidden}
              onShowHidden={showLayers}
              onShowMore={() => setAgendaCount((n) => n + agendaPage)}
              group={group}
              onOpen={openEvent}
            />
          ) : view === "week" ? (
            <WeekGrid
              weekDays={weekDays}
              events={events}
              loaded={!!weekQuery.data && !weekQuery.isPlaceholderData}
              now={now}
              clockNow={clockNow}
              slide={slide}
              group={group}
              onOpen={openEvent}
              onAdd={addOn}
            />
          ) : phone ? (
            <PhoneMonth
              days={days}
              date={date}
              events={events}
              now={now}
              slide={slide}
              group={group}
              loading={loading}
              hiddenEvents={hiddenEvents}
              pickedDay={pickedDay}
              onPick={setPicked}
            />
          ) : (
            <MonthGrid
              days={days}
              date={date}
              events={events}
              now={now}
              slide={slide}
              group={group}
              onOpen={openEvent}
              onAdd={addOn}
              onMore={(day) => move(day, "agenda")}
            />
          )}
        </div>
        {phoneMonth && (
          <DayList
            day={pickedDay}
            events={events}
            now={now}
            loading={loading}
            hiddenEvents={hiddenEvents}
            onShowHidden={showLayers}
            group={group}
            onOpen={openEvent}
          />
        )}
        {phone && (
          // A phone's one way to add an event, within reach of a thumb, on the day picked. Over the Undo message, it moves up out of its way.
          <button
            type="button"
            className={styles.fab}
            aria-label="Add event"
            data-lifted={undo.pending ? "" : undefined}
            onClick={() => addOn(view === "month" ? pickedDay : date)}
          >
            <PlusIcon />
          </button>
        )}
      </div>
      {wide && (
        // A computer's: the small month, then the calendars, on the left of the toolbar and the
        // grid but after them for the keyboard: they are what the page is for.
        <aside className={styles.side} aria-label="Days and calendars">
          <MiniMonth
            group={group}
            date={date}
            marked={marked}
            now={now}
            shown={shown}
            tasks={tasks}
            onPick={(day) => move(day)}
            compact
          />
          <Layers group={group} hidden={hidden} onToggle={toggleLayer} followed={followed} />
        </aside>
      )}
      {panel === "calendars" && (
        <Sheet title="Calendars" onClose={closePanel} styles={dialog}>
          <div className={sideStyles.sideSheet}>
            <MiniMonth
              group={group}
              date={date}
              marked={marked}
              now={now}
              shown={shown}
              tasks={tasks}
              onPick={(day) => {
                closePanel();
                move(day);
              }}
            />
            <Layers group={group} hidden={hidden} onToggle={toggleLayer} followed={followed} />
          </div>
        </Sheet>
      )}
      {panel === "search" && (
        <CalendarSearch text={searched} onText={setSearched} group={group} onOpen={openEvent} onClose={closePanel} />
      )}
      {openTask && (
        <TaskPeek {...openTask} group={group} onClose={closePanel} onTick={() => tickOff(openTask.task.id)} />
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
      {(selected || newEvent) && (
        <EventDialog
          key={panel}
          event={selected}
          gone={!found && gone}
          date={newEvent?.date ?? date}
          time={newEvent?.time}
          draft={!selected && draft && draft.panel === panel ? draft : undefined}
          group={group}
          userId={userId}
          onClose={closePanel}
          onSave={save}
          onDelete={(event, scope) => {
            closePanel();
            // Gone from the calendar at once; deleted for everyone when the Undo goes.
            undo.schedule({
              id: hiddenBy(event, scope),
              label: `Deleted ${scope === "this" ? "" : scope === "all" ? "every " : "this and later "}“${event.title}”`,
              commit: () => changes.change({ kind: "deleteEvent", id: event.id, ...(scope !== "this" && { scope }) }),
            });
          }}
        />
      )}
      <UndoToast undo={undo} />
    </section>
  );
}
