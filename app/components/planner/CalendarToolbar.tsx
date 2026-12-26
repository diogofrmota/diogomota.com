"use client";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, PlusIcon, SearchIcon } from "@/components/common/icons";
import { IconButton, Segments } from "@/components/common/parts";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { dateLabel } from "@/lib/calendar";
import { modes, phoneModes, storeView, weekHeading, type Mode } from "./calendar-view";
import { PlannerBar } from "./parts/layout";
import styles from "./CalendarToolbar.module.css";

/**
 * The one row over the calendar: the month it is on (on a phone it opens the small
 * month, where ‹ and › are, and the calendars), then search and the view. A computer
 * has ‹ and › here, and Add event; on a phone Today is only there when it isn't what shows.
 */
export function CalendarToolbar({
  view,
  date,
  weekStart,
  now,
  phone,
  wide,
  away,
  onNavigate,
  onToday,
  onView,
  onCalendars,
  onSearch,
  onAdd,
}: {
  view: Mode;
  /** A day of the month to name. */
  date: string;
  weekStart: string;
  now: string;
  phone: boolean;
  /** With the small month and the calendars beside it: the period's name doesn't open them. */
  wide: boolean;
  /** Today isn't among the days showing. */
  away: boolean;
  /** A period on (1) or back (-1). */
  onNavigate: (direction: number) => void;
  onToday: () => void;
  onView: (view: Mode) => void;
  onCalendars: () => void;
  onSearch: () => void;
  onAdd: () => void;
}) {
  const week = view === "week";
  const heading = week ? weekHeading(weekStart, "long") : dateLabel(date, { month: "long", year: "numeric" });
  // Where there is little room (a phone, a small tablet's week), and on a phone this year's months without it.
  const thisYear = date.slice(0, 4) === now.slice(0, 4);
  const short = week
    ? weekHeading(weekStart, "short")
    : dateLabel(date, {
        month: phone && thisYear ? "long" : "short",
        ...(!(phone && thisYear) && { year: "numeric" }),
      });
  const shortest = dateLabel(date, { month: "short", ...(!thisYear && { year: "2-digit" }) });
  const period = week ? "week" : "month";
  const name = (
    <>
      <span className={ui.srOnly}>{heading}</span>
      <span className={styles.name} data-phone={phone || undefined} aria-hidden="true">
        <span>{phone ? short : heading}</span>
        <span>{phone ? shortest : short}</span>
      </span>
    </>
  );
  const today = (!phone || away) && (
    <Button variant="soft" className={styles.today} onClick={onToday}>
      Today
    </Button>
  );
  return (
    <div className={styles.toolbar} data-phone={phone || undefined}>
      <PlannerBar
        end={
          <>
            <IconButton label="Search events" onClick={onSearch}>
              <SearchIcon />
            </IconButton>
            <Segments
              label="Calendar view"
              layoutId="calendar-view"
              compact
              options={phone ? phoneModes : modes}
              value={view}
              onChange={(next) => {
                storeView(next);
                if (view !== next) onView(next);
              }}
            />
            {!phone && (
              <Button
                variant="primary"
                className={styles.add}
                aria-label="Add event"
                aria-keyshortcuts="N"
                title="Add event (N)"
                onClick={onAdd}
              >
                <PlusIcon />
                <span>Add event</span>
              </Button>
            )}
          </>
        }
      >
        {!phone && (
          <span className={styles.arrows}>
            <IconButton label={`Previous ${period}`} onClick={() => onNavigate(-1)}>
              <ChevronLeftIcon />
            </IconButton>
            <IconButton label={`Next ${period}`} onClick={() => onNavigate(1)}>
              <ChevronRightIcon />
            </IconButton>
          </span>
        )}
        <h2 className={styles.period}>
          {wide ? (
            name
          ) : (
            <button type="button" className={styles.periodButton} aria-haspopup="dialog" onClick={onCalendars}>
              {name}
              <ChevronDownIcon />
            </button>
          )}
        </h2>
        {today}
      </PlannerBar>
    </div>
  );
}
