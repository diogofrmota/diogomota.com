"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/common/Sheet";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { eventDates, eventFor, followedCalendar, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { shortDate } from "./EventDialog";
import { loadEvents, plannerKeys } from "./planner-data";
import dialog from "./CalendarDialog.module.css";
import styles from "./CalendarSearch.module.css";

type Found = { upcoming: CalendarEvent[]; past: CalendarEvent[] };
/** As many of each as the server sends (lib/events.ts, searchLimit). */
const most = 50;

/** The text once it has stopped changing for a moment. */
function useSettledText(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 250);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

/**
 * Search: every event the group ever had, by its title, place or notes, those to
 * come first; a repeating one once, by its next date. One of them opens over it,
 * and closing that comes back to what was found.
 */
export function CalendarSearch({
  text,
  onText,
  group,
  onOpen,
  onClose,
}: {
  text: string;
  onText: (text: string) => void;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
  onClose: () => void;
}) {
  const words = useSettledText(text).trim();
  const query = useQuery({
    queryKey: plannerKeys.search(words),
    queryFn: ({ signal }) => loadEvents<Found>(`?${new URLSearchParams({ q: words })}`, signal),
    enabled: words.length >= 2,
    placeholderData: (previous) => previous,
  });
  const found = words.length >= 2 ? query.data : undefined;
  const count = found ? found.upcoming.length + found.past.length : 0;
  const names = new Map(group.members.map((member) => [member.id, memberName(member)]));
  const offline = words.length >= 2 && !found && query.fetchStatus === "paused";
  const section = (heading: string, events: CalendarEvent[]) =>
    events.length > 0 && (
      <section aria-label={heading}>
        <h3>{heading}</h3>
        <ul>
          {events.map((event) => {
            const { start, end } = eventDates(event);
            const days = `${shortDate(start.date)}${start.date === end.date ? "" : ` – ${shortDate(end.date)}`}`;
            return (
              <li key={event.id}>
                <button type="button" onClick={() => onOpen(event)}>
                  <strong>{event.title}</strong>
                  <span>
                    {days}
                    {!event.allDay && `, ${localParts(event.startsAt).time}`}
                    {` · ${followedCalendar(event)?.name ?? eventFor(event, names)}`}
                    {event.place && ` · ${event.place}`}
                    {event.repeat && " · Repeats"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {events.length >= most && <p className={ui.muted}>There may be more: add a word to find fewer.</p>}
      </section>
    );
  return (
    <Sheet title="Search events" onClose={onClose} styles={dialog}>
      <div className={styles.search}>
        <input
          type="search"
          aria-label="Search events"
          placeholder="A title, a place or a note"
          value={text}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="search"
          data-autofocus
          onChange={(e) => onText(e.target.value)}
        />
        <p role="status" className={ui.muted}>
          {offline
            ? "You’re offline: searching needs a connection."
            : found && !query.isPlaceholderData
              ? count
                ? `${count} ${count === 1 ? "event" : "events"} found.`
                : `Nothing found for “${words}”.`
              : words.length < 2
                ? "Every event, past and to come."
                : query.isError
                  ? ""
                  : "Searching…"}
        </p>
        {query.isError && <Alert onRetry={() => void query.refetch()}>{query.error.message}</Alert>}
        {found && section("To come", found.upcoming)}
        {found && section("Past", found.past)}
      </div>
    </Sheet>
  );
}
