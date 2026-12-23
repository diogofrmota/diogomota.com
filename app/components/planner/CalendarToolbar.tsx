"use client";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, SearchIcon } from "@/components/common/icons";
import { SegmentThumb } from "@/components/common/motion";
import ui from "@/components/common/ui.module.css";
import { dateLabel } from "@/lib/calendar";
import { modes, phoneModes, storeView, weekHeading, type Mode } from "./calendar-view";
import styles from "./CalendarToolbar.module.css";

/**
 * One toolbar over the grid, so the grid gets the rest of the screen, all of
 * it together in the middle: the month with ‹ and › on either side of it and
 * Today, then Month | Agenda, Search and, but on a phone, Add event.
 */
export function CalendarToolbar({
  view,
  date,
  weekStart,
  phone,
  wide,
  onNavigate,
  onToday,
  onView,
  onCalendars,
  onSearch,
  onAdd,
}: {
  view: Mode;
  date: string;
  weekStart: string;
  phone: boolean;
  /** With the small month and the calendars beside it: the period's name doesn't open them. */
  wide: boolean;
  /** A period on (1) or back (-1). */
  onNavigate: (direction: number) => void;
  onToday: () => void;
  onView: (view: Mode) => void;
  onCalendars: () => void;
  onSearch: () => void;
  onAdd: () => void;
}) {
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

  return (
    <div className={styles.toolbar}>
      <div className={styles.period}>
        <button type="button" className={styles.arrow} aria-label={`Previous ${period}`} onClick={() => onNavigate(-1)}>
          <ChevronLeftIcon />
        </button>
        {/* "November 2026", or "Nov 2026" where the toolbar is narrow (the long one is still its name).
              Without the sidebar, it opens the small month and the calendars, in a sheet. */}
        <h2 aria-live="polite">
          {wide ? (
            periodName
          ) : (
            <button type="button" className={styles.periodButton} aria-haspopup="dialog" onClick={onCalendars}>
              {periodName}
              <ChevronDownIcon />
            </button>
          )}
        </h2>
        <button type="button" className={styles.arrow} aria-label={`Next ${period}`} onClick={() => onNavigate(1)}>
          <ChevronRightIcon />
        </button>
      </div>
      <button type="button" className={styles.todayButton} onClick={onToday}>
        Today
      </button>
      <div className={styles.toolbarEnd}>
        <div className={styles.viewSwitch} role="group" aria-label="Calendar view">
          {(phone ? phoneModes : modes).map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={view === option.id}
              onClick={() => {
                storeView(option.id);
                if (view !== option.id) onView(option.id);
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
        <button type="button" className={styles.searchButton} aria-label="Search events" onClick={onSearch}>
          <SearchIcon />
        </button>
        <button
          type="button"
          className={`${ui.button} ${ui.primary} ${styles.add}`}
          aria-label="Add event"
          aria-keyshortcuts="N"
          title="Add event (N)"
          onClick={onAdd}
        >
          <PlusIcon />
        </button>
      </div>
    </div>
  );
}
