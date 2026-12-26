"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { SearchIcon } from "@/components/common/icons";
import { Sheet } from "@/components/common/Sheet";
import { EmptyState, FailedState, Loading, OfflineState, SkeletonRows } from "@/components/common/States";
import ui from "@/components/common/ui.module.css";
import { eventDates, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { EventRow } from "./CalendarRow";
import { shortDate } from "./EventParts";
import { SectionHeading } from "./parts/layout";
import { loadEvents, plannerKeys } from "./planner-data";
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

/** What a row says: the day first, as each is on another. */
function factsOf(event: CalendarEvent): string[] {
  const { start, end } = eventDates(event);
  const last = start.date === end.date || !event.allDay ? "" : ` – ${shortDate(end.date)}`;
  return [
    `${shortDate(start.date)}${last}${event.allDay ? "" : `, ${localParts(event.startsAt).time}`}`,
    event.place?.split("\n")[0],
    event.repeat && "repeats",
  ].filter((fact): fact is string => !!fact);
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
  const searching = words.length >= 2;
  const query = useQuery({
    queryKey: plannerKeys.search(words),
    queryFn: ({ signal }) => loadEvents<Found>(`?${new URLSearchParams({ q: words })}`, signal),
    enabled: searching,
    placeholderData: (previous) => previous,
  });
  const found = searching ? query.data : undefined;
  const count = found ? found.upcoming.length + found.past.length : 0;
  const settled = !!found && !query.isPlaceholderData;
  const section = (heading: string, id: string, events: CalendarEvent[]) =>
    events.length > 0 && (
      <section aria-labelledby={id}>
        <SectionHeading id={id} level={3} count={events.length < most ? events.length : `${most} or more`}>
          {heading}
        </SectionHeading>
        <ul>
          {events.map((event) => (
            <li key={event.id}>
              <EventRow
                event={event}
                day={eventDates(event).start.date}
                group={group}
                onOpen={onOpen}
                facts={factsOf(event)}
              />
            </li>
          ))}
        </ul>
        {events.length >= most && <p className={ui.muted}>There may be more: add a word to find fewer.</p>}
      </section>
    );
  return (
    <Sheet title="Search events" onClose={onClose} styles={{ dialog: styles.dialog, dialogHeader: styles.header }}>
      <div className={styles.search}>
        <div className={styles.field}>
          <SearchIcon />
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
        </div>
        <p role="status" className={settled && count ? ui.srOnly : styles.said}>
          {settled
            ? count
              ? `${count} ${count === 1 ? "event" : "events"} found.`
              : ""
            : searching
              ? ""
              : "Every event, past and to come."}
        </p>
        {searching && !found ? (
          query.fetchStatus === "paused" ? (
            <OfflineState what="This searches" />
          ) : query.isError ? (
            <FailedState message={query.error.message} onRetry={() => void query.refetch()} />
          ) : (
            <Loading label="Searching…">
              <SkeletonRows rows={4} lead={false} />
            </Loading>
          )
        ) : (
          settled && !count && <EmptyState status icon={<SearchIcon />} text={`Nothing found for “${words}”.`} />
        )}
        {found && section("To come", "found-to-come", found.upcoming)}
        {found && section("Past", "found-past", found.past)}
      </div>
    </Sheet>
  );
}
