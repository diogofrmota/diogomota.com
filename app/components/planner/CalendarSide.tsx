"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useShown } from "@/components/common/changes";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@/components/common/icons";
import { IconButton } from "@/components/common/parts";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  benficaCalendar,
  dateLabel,
  datePlus,
  followedCalendar,
  listedDates,
  localInstants,
  type CalendarEvent,
  type FollowedCalendar,
} from "@/lib/calendar";
import type { BenficaImport } from "@/lib/football-types";
import { memberName } from "@/lib/names";
import type { Group } from "@/lib/group-types";
import { memberTones } from "./parts/member-color";
import {
  applyEventChange,
  eventChanges,
  followedQuery,
  loadEvents,
  plannerKeys,
  plannerRequest,
  type EventChange,
} from "./planner-data";
import { useDayGrid } from "./useDayGrid";
import styles from "./CalendarSide.module.css";

// Beside the calendar (a computer's sidebar; on a phone or tablet, a sheet from
// the period's name): a small month to go to any day, and the calendars it
// shows, each with a box to hide it. A calendar is a member's events, the
// group's (Together), or a followed one's (Benfica's games, the holidays, one by its link).

export function monday(date: string) {
  return datePlus(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
}

/** The six weeks a month is shown in, from the Monday of its first: as the month view loads them, so they share a copy. */
export function monthRange(month: string) {
  const first = monday(`${month}-01`);
  const days = Array.from({ length: 42 }, (_, i) => datePlus(first, i));
  return {
    days,
    from: localInstants(first, "00:00")[0],
    to: localInstants(datePlus(days[41], 1), "00:00")[0],
  };
}
export function rangeQuery(from: string, to: string, enabled: boolean) {
  return {
    queryKey: plannerKeys.eventRange(from, to),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      loadEvents<CalendarEvent[]>(`?${new URLSearchParams({ from, to })}`, signal),
    placeholderData: keepPreviousData,
    enabled,
    meta: { persist: true },
  };
}

// --- Layers --------------------------------------------------------------------

/** The tasks due (calendar-tasks.ts), a calendar of their own. */
const tasksLayer = "tasks";
/**
 * The calendars an event is in: its followed calendar's, the group's (Together) when it is for all of a
 * group of two or more, or each of its members'.
 */
export function layersOf(event: CalendarEvent, { members }: Pick<Group, "members">): string[] {
  if (event.task) return [tasksLayer];
  const followed = followedCalendar(event);
  if (followed) return [`feed:${followed.id}`];
  if (event.isGroup || !event.assigneeIds.length) return ["together"];
  if (members.length > 1 && members.every((member) => event.assigneeIds.includes(member.id))) return ["together"];
  return event.assigneeIds.map((id) => `member:${id}`);
}
/**
 * Whether an event shows: one of its calendars isn't hidden. Someone alone has no Together to tick
 * (Layers), so what is for the group goes by their own.
 */
export const shownIn = (hidden: ReadonlySet<string>, group: Pick<Group, "members">) => (event: CalendarEvent) =>
  !hidden.size ||
  layersOf(event, group).some(
    (layer) =>
      !hidden.has(layer === "together" && group.members.length === 1 ? `member:${group.members[0].id}` : layer),
  );

// The calendars hidden, on this device, for this group: localStorage (in memory
// where that can't be written). The server can't know, so the page comes with
// them all and hides any once hydrated.
const hiddenKey = (groupId: string) => `shared-calendar-hidden:${groupId}`;
const hiddenHere = new Map<string, string>();
const hiddenListeners = new Set<() => void>();
function subscribeHidden(onChange: () => void) {
  hiddenListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    hiddenListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function storedHidden(groupId: string): string {
  try {
    return localStorage.getItem(hiddenKey(groupId)) ?? hiddenHere.get(groupId) ?? "[]";
  } catch {
    return hiddenHere.get(groupId) ?? "[]";
  }
}
export function useHiddenLayers(groupId: string): [ReadonlySet<string>, (layer: string) => void, () => void] {
  const stored = useSyncExternalStore(
    subscribeHidden,
    () => storedHidden(groupId),
    () => "[]",
  );
  const hidden = useMemo(() => {
    try {
      const value: unknown = JSON.parse(stored);
      return new Set(Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []);
    } catch {
      return new Set<string>();
    }
  }, [stored]);
  function toggle(layer: string) {
    const next = new Set(hidden);
    if (!next.delete(layer)) next.add(layer);
    store(next);
  }
  function store(next: ReadonlySet<string>) {
    const value = JSON.stringify([...next].sort());
    hiddenHere.set(groupId, value);
    try {
      localStorage.setItem(hiddenKey(groupId), value);
    } catch {}
    for (const listener of hiddenListeners) listener();
  }
  return [hidden, toggle, () => store(new Set())];
}

/** The followed calendars the group follows (Import calendars, in the group's settings). */
export function useFollowed(enabled: boolean): FollowedCalendar[] {
  const benfica = useQuery({
    queryKey: plannerKeys.imports,
    queryFn: ({ signal }) => plannerRequest<BenficaImport>("/import/benfica", { signal }),
    enabled,
    meta: { persist: true },
  });
  // One no longer followed goes at once, also while that waits to be sent.
  const { pending } = useShown(eventChanges, undefined);
  const others = useQuery({ ...followedQuery, enabled });
  return [...(benfica.data?.following ? [benficaCalendar] : []), ...(others.data ?? [])].filter(
    ({ id }) => !pending.some((change) => change.kind === "unfollow" && change.calendar === id),
  );
}

/** How many events a day has, and the color of each calendar they are in: a day's dots. */
type DayMarks = { count: number; colors: string[] };
/** Each day's marks from `from` to `to`, of the events shown. */
export function layersByDay(
  events: readonly CalendarEvent[],
  shown: (event: CalendarEvent) => boolean,
  group: Group,
  from: string,
  to: string,
) {
  const byDay = new Map<string, DayMarks>();
  for (const event of events.filter(shown)) {
    const [first, last] = listedDates(event);
    const color = followedCalendar(event)?.color;
    const colors = color ? [toneOf(color)] : layersOf(event, group).map((layer) => layerColor(layer, group));
    for (let day = first < from ? from : first; day <= last && day <= to; day = datePlus(day, 1)) {
      const marks = byDay.get(day) ?? { count: 0, colors: [] };
      marks.count++;
      for (const each of colors) if (!marks.colors.includes(each)) marks.colors.push(each);
      byDay.set(day, marks);
    }
  }
  return byDay;
}

/** That there are events here in calendars hidden on this device, with a way to show them. */
export function HiddenNote({ count, onShow }: { count: number; onShow: () => void }) {
  if (!count) return null;
  return (
    <p className={styles.hiddenNote}>
      <span>
        {count} {count === 1 ? "is" : "are"} in calendars you&rsquo;ve hidden.
      </span>
      <Button variant="quiet" onClick={onShow}>
        Show all calendars
      </Button>
    </p>
  );
}

/** A color as it is drawn, seen on a light page and on a dark one (parts/member-color.ts). */
const toneOf = (hex: string) => `light-dark(${memberTones(hex).light}, ${memberTones(hex).dark})`;
/** A member's color, or the group's (the accent). */
function layerColor(layer: string, group: Group): string {
  if (layer === "together") return "var(--accent)";
  const color = group.members.find((m) => `member:${m.id}` === layer)?.color;
  return color ? toneOf(color) : "var(--muted)";
}

export function Layers({
  group,
  hidden,
  onToggle,
  followed,
}: {
  group: Group;
  hidden: ReadonlySet<string>;
  onToggle: (layer: string) => void;
  followed: FollowedCalendar[];
}) {
  const box = (layer: string, label: string, color = layerColor(layer, group)) => (
    <label key={layer} className={styles.layer} style={{ "--layer-color": color } as CSSProperties}>
      <input type="checkbox" checked={!hidden.has(layer)} onChange={() => onToggle(layer)} />
      <span>{label}</span>
    </label>
  );
  return (
    <fieldset className={styles.layers}>
      <legend>Calendars</legend>
      {group.members.map((member) => box(`member:${member.id}`, memberName(member)))}
      {group.members.length > 1 && box("together", group.members.length > 2 ? "Whole group" : "Together")}
      {box(tasksLayer, "Tasks due")}
      {followed.length > 0 && (
        <>
          <p className={styles.layersHeading}>Followed</p>
          {followed.map((calendar) => box(`feed:${calendar.id}`, calendar.name, toneOf(calendar.color)))}
        </>
      )}
      <Link href="/planner/settings?open=calendars" className={styles.followLink}>
        <PlusIcon />
        Follow a calendar
      </Link>
    </fieldset>
  );
}

// --- The small month ---------------------------------------------------------------

/**
 * A month to go to a day of: today in the accent, the days showing (the week,
 * the agenda's first) marked, and a dot of each calendar a day has events in
 * (three at most). Its own ‹ and › page through the months without moving the
 * calendar; picking a day does. Beside the calendar (`compact`) its days are
 * small, for a mouse; in a phone's sheet, big enough for a finger.
 */
export function MiniMonth({
  group,
  date,
  marked,
  now,
  shown,
  tasks,
  moving = null,
  onPick,
  compact = false,
}: {
  group: Group;
  /** The day the calendar is shown by: the month shown, until paged. */
  date: string;
  /** The days showing, first and last. */
  marked: { from: string; to: string } | null;
  now: string;
  shown: (event: CalendarEvent) => boolean;
  /** The tasks due, among the events. */
  tasks: CalendarEvent[];
  /** The move waiting for its Undo (Calendar.tsx). */
  moving?: EventChange | null;
  onPick: (day: string) => void;
  compact?: boolean;
}) {
  // The month paged to with its own arrows; null: the calendar's.
  const [paged, setPaged] = useState<{ from: string; month: string } | null>(null);
  const month = paged && paged.from === date ? paged.month : date.slice(0, 7);
  const range = useMemo(() => monthRange(month), [month]);
  const query = useQuery(rangeQuery(range.from, range.to, true));
  const { shown: events } = useShown(eventChanges, query.data, plannerKeys.eventRange(range.from, range.to));
  const dots = useMemo(() => {
    const now =
      moving && events ? applyEventChange(events, moving, plannerKeys.eventRange(range.from, range.to)) : events;
    return layersByDay([...(now ?? []), ...tasks], shown, group, range.days[0], range.days[41]);
  }, [events, moving, tasks, shown, group, range]);
  const monthOn = (direction: number) => {
    const next = new Date(`${month}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + direction);
    return next.toISOString().slice(0, 7);
  };
  // Tab comes in on the day the calendar is shown by, or another month's first.
  const keys = useDayGrid(range.days, date.slice(0, 7) === month ? date : `${month}-01`);
  const page = (direction: number) => setPaged({ from: date, month: monthOn(direction) });
  // Named by the month each shows, so they aren't taken for the calendar's own ‹ and ›.
  const monthName = (direction: number) => dateLabel(`${monthOn(direction)}-01`, { month: "long", year: "numeric" });
  return (
    <section className={styles.mini} aria-label="Go to a day" data-compact-targets={compact || undefined}>
      <div className={styles.miniHead}>
        <h3>{dateLabel(`${month}-01`, { month: "long", year: "numeric" })}</h3>
        <IconButton label={`Show ${monthName(-1)}`} onClick={() => page(-1)}>
          <ChevronLeftIcon />
        </IconButton>
        <IconButton label={`Show ${monthName(1)}`} onClick={() => page(1)}>
          <ChevronRightIcon />
        </IconButton>
      </div>
      <div {...keys.grid} className={styles.miniGrid} aria-label={monthName(0)}>
        <div role="row" className={styles.miniRow}>
          {range.days.slice(0, 7).map((day) => (
            <span
              key={day}
              role="columnheader"
              className={styles.miniWeekday}
              aria-label={dateLabel(day, { weekday: "long" })}
            >
              {dateLabel(day, { weekday: "narrow" })}
            </span>
          ))}
        </div>
        {Array.from({ length: 6 }, (_, week) => (
          <div key={week} role="row" className={styles.miniRow}>
            {range.days.slice(week * 7, week * 7 + 7).map((day) => {
              const { count, colors } = dots.get(day) ?? { count: 0, colors: [] };
              const inShown = !!marked && day >= marked.from && day <= marked.to;
              return (
                <span key={day} role="gridcell">
                  <button
                    {...keys.day(day)}
                    type="button"
                    className={styles.miniDay}
                    data-outside={day.slice(0, 7) !== month || undefined}
                    data-today={day === now || undefined}
                    data-shown={inShown || undefined}
                    aria-current={day === now ? "date" : undefined}
                    aria-label={`${dateLabel(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${count ? `, ${count} ${count === 1 ? "event" : "events"}` : ""}`}
                    onClick={() => {
                      setPaged(null);
                      onPick(day);
                    }}
                  >
                    <span aria-hidden="true">{Number(day.slice(-2))}</span>
                    <span className={styles.dots} aria-hidden="true">
                      {colors.slice(0, 3).map((color) => (
                        <i key={color} style={{ background: color }} />
                      ))}
                    </span>
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className={ui.srOnly} aria-live="polite">
        {query.isFetching ? "Loading…" : ""}
      </p>
    </section>
  );
}
