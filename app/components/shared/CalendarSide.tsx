"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import {
  dateLabel,
  datePlus,
  eventDates,
  followedCalendar,
  followedCalendars,
  localInstants,
  type CalendarEvent,
  type FollowedCalendar,
} from "@/lib/calendar";
import type { BenficaImport } from "@/lib/football-types";
import { memberName } from "@/lib/names";
import type { Space } from "@/lib/space-types";
import { eventRequest, sharedKeys, sharedRequest } from "./shared-data";
import styles from "./Calendar.module.css";

// Beside the calendar (a computer's sidebar; on a phone or tablet, a sheet from
// the period's name): a small month to go to any day, and the calendars it
// shows, each with a box to hide it. A calendar is a member's events, the
// group's (Together), or a followed one's (Benfica's games).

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
    queryKey: sharedKeys.eventRange(from, to),
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      eventRequest<CalendarEvent[]>(`?${new URLSearchParams({ from, to })}`, "GET", undefined, signal),
    placeholderData: keepPreviousData,
    enabled,
    meta: { persist: true },
  };
}

// --- Layers --------------------------------------------------------------------

/**
 * The calendars an event is in: its followed calendar's, the group's (Together) when it is for all of a
 * group of two or more, or each of its members'.
 */
export function layersOf(event: CalendarEvent, { members }: Pick<Space, "members">): string[] {
  const followed = followedCalendar(event);
  if (followed) return [`feed:${followed.id}`];
  if (event.isGroup || !event.assigneeIds.length) return ["together"];
  if (members.length > 1 && members.every((member) => event.assigneeIds.includes(member.id))) return ["together"];
  return event.assigneeIds.map((id) => `member:${id}`);
}
/** Whether an event shows: one of its calendars isn't hidden. */
export const shownIn = (hidden: ReadonlySet<string>, space: Space) => (event: CalendarEvent) =>
  !hidden.size || layersOf(event, space).some((layer) => !hidden.has(layer));

// The calendars hidden, on this device, for this group: localStorage (in memory
// where that can't be written). The server can't know, so the page comes with
// them all and hides any once hydrated.
const hiddenKey = (spaceId: string) => `shared-calendar-hidden:${spaceId}`;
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
function storedHidden(spaceId: string): string {
  try {
    return localStorage.getItem(hiddenKey(spaceId)) ?? hiddenHere.get(spaceId) ?? "[]";
  } catch {
    return hiddenHere.get(spaceId) ?? "[]";
  }
}
export function useHiddenLayers(spaceId: string): [ReadonlySet<string>, (layer: string) => void] {
  const stored = useSyncExternalStore(
    subscribeHidden,
    () => storedHidden(spaceId),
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
    const value = JSON.stringify([...next].sort());
    hiddenHere.set(spaceId, value);
    try {
      localStorage.setItem(hiddenKey(spaceId), value);
    } catch {}
    for (const listener of hiddenListeners) listener();
  }
  return [hidden, toggle];
}

/** The followed calendars the group follows (Import calendars, in the group's settings). */
export function useFollowed(enabled: boolean): FollowedCalendar[] {
  const benfica = useQuery({
    queryKey: sharedKeys.imports,
    queryFn: ({ signal }) => sharedRequest<BenficaImport>("/import/benfica", { signal }),
    enabled,
    meta: { persist: true },
  });
  return benfica.data?.following ? followedCalendars.filter((calendar) => calendar.id === "benfica") : [];
}

/** Each day's calendars with events that day, shown ones only: a day's dots. */
export function layersByDay(events: CalendarEvent[], shown: (event: CalendarEvent) => boolean, space: Space) {
  const byDay = new Map<string, Set<string>>();
  for (const event of events.filter(shown)) {
    const { start, end } = eventDates(event);
    for (let day = start.date, i = 0; day <= end.date && i < 42; day = datePlus(day, 1), i++)
      for (const layer of layersOf(event, space)) {
        const set = byDay.get(day) ?? new Set<string>();
        set.add(layer);
        byDay.set(day, set);
      }
  }
  return byDay;
}

/** A member's color, the group's (the accent), or a followed calendar's: a day's dots, a calendar's box. */
export function layerColor(layer: string, space: Space): string {
  if (layer === "together") return "var(--accent)";
  if (layer.startsWith("feed:"))
    return followedCalendars.find((c) => `feed:${c.id}` === layer)?.color ?? "var(--muted)";
  return space.members.find((m) => `member:${m.id}` === layer)?.color ?? "var(--muted)";
}

export function Layers({
  space,
  hidden,
  onToggle,
  followed,
}: {
  space: Space;
  hidden: ReadonlySet<string>;
  onToggle: (layer: string) => void;
  followed: FollowedCalendar[];
}) {
  const box = (layer: string, label: string) => (
    <label key={layer} className={styles.layer} style={{ "--layer-color": layerColor(layer, space) } as CSSProperties}>
      <input type="checkbox" checked={!hidden.has(layer)} onChange={() => onToggle(layer)} />
      <span>{label}</span>
    </label>
  );
  return (
    <fieldset className={styles.layers}>
      <legend>Calendars</legend>
      {space.members.map((member) => box(`member:${member.id}`, memberName(member)))}
      {box("together", space.members.length > 2 ? "Whole group" : "Together")}
      {followed.length > 0 && (
        <>
          <p className={styles.layersHeading}>Followed</p>
          {followed.map((calendar) => box(`feed:${calendar.id}`, calendar.name))}
        </>
      )}
      <Link href="/planner/settings" className={styles.followLink}>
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
  space,
  date,
  marked,
  now,
  shown,
  onPick,
  compact = false,
}: {
  space: Space;
  /** The day the calendar is shown by: the month shown, until paged. */
  date: string;
  /** The days showing, first and last. */
  marked: { from: string; to: string } | null;
  now: string;
  shown: (event: CalendarEvent) => boolean;
  onPick: (day: string) => void;
  compact?: boolean;
}) {
  // The month paged to with its own arrows; null: the calendar's.
  const [paged, setPaged] = useState<{ from: string; month: string } | null>(null);
  const month = paged && paged.from === date ? paged.month : date.slice(0, 7);
  const range = useMemo(() => monthRange(month), [month]);
  const query = useQuery(rangeQuery(range.from, range.to, true));
  const dots = useMemo(() => layersByDay(query.data ?? [], shown, space), [query.data, shown, space]);
  const monthOn = (direction: number) => {
    const next = new Date(`${month}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + direction);
    return next.toISOString().slice(0, 7);
  };
  const page = (direction: number) => setPaged({ from: date, month: monthOn(direction) });
  // Named by the month each shows, so they aren't taken for the calendar's own ‹ and ›.
  const monthName = (direction: number) => dateLabel(`${monthOn(direction)}-01`, { month: "long", year: "numeric" });
  return (
    <section className={styles.mini} aria-label="Go to a day" data-compact-targets={compact || undefined}>
      <div className={styles.miniHead}>
        <h3>{dateLabel(`${month}-01`, { month: "long", year: "numeric" })}</h3>
        <button type="button" aria-label={`Show ${monthName(-1)}`} onClick={() => page(-1)}>
          <ChevronLeftIcon />
        </button>
        <button type="button" aria-label={`Show ${monthName(1)}`} onClick={() => page(1)}>
          <ChevronRightIcon />
        </button>
      </div>
      <div className={styles.miniGrid}>
        {range.days.slice(0, 7).map((day) => (
          <span key={day} className={styles.miniWeekday} aria-hidden="true">
            {dateLabel(day, { weekday: "narrow" })}
          </span>
        ))}
        {range.days.map((day) => {
          const layers = [...(dots.get(day) ?? [])];
          const inShown = !!marked && day >= marked.from && day <= marked.to;
          return (
            <button
              key={day}
              type="button"
              className={styles.miniDay}
              data-outside={day.slice(0, 7) !== month || undefined}
              data-today={day === now || undefined}
              data-shown={inShown || undefined}
              aria-current={day === now ? "date" : undefined}
              aria-label={`${dateLabel(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${layers.length ? ", has events" : ""}`}
              onClick={() => {
                setPaged(null);
                onPick(day);
              }}
            >
              <span aria-hidden="true">{Number(day.slice(-2))}</span>
              <span className={styles.miniDots} aria-hidden="true">
                {layers.slice(0, 3).map((layer) => (
                  <i key={layer} style={{ background: layerColor(layer, space) }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <p className={ui.srOnly} aria-live="polite">
        {query.isFetching ? "Loading…" : ""}
      </p>
    </section>
  );
}
