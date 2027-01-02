"use client";
import { useId, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { dateLabel, datePlus, localParts } from "@/lib/calendar";
import { MaskedField } from "./MaskedField";
import { useDayGrid } from "./useDayGrid";
import styles from "./DateField.module.css";

/**
 * A date: typed (dd/mm/yyyy, MaskedField) with its weekday beside it, or picked
 * from a small calendar that its button opens. An event's days and a task's due
 * date. Our own calendar, rather than the browser's: that one starts the week on
 * a Sunday and writes mm/dd/yyyy where the device's language does. It has a button
 * in it, so it can't go inside a <label>: `label` names it.
 */
export function DateField({
  label,
  value,
  onChange,
  required = true,
  className,
}: {
  label: string;
  /** 2026-11-15, or "" for none. */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  className?: string;
}) {
  const [picking, setPicking] = useState(false);
  const weekday = useId();
  return (
    <span className={`${styles.field} ${className ?? ""}`}>
      <MaskedField
        kind="date"
        label={label}
        value={value}
        onChange={onChange}
        required={required}
        describedBy={weekday}
        className={styles.typed}
      />
      <span id={weekday} className={styles.weekday}>
        <span aria-hidden="true">{value && dateLabel(value, { weekday: "short" })}</span>
        <span className={ui.srOnly}>{value && dateLabel(value, { weekday: "long" })}</span>
      </span>
      <button
        type="button"
        className={styles.open}
        aria-label={`Pick the ${label.toLowerCase()}`}
        aria-haspopup="dialog"
        onClick={() => setPicking(true)}
      >
        <CalendarIcon />
      </button>
      {picking && (
        <DayPicker
          label={label}
          value={value}
          onClose={() => setPicking(false)}
          onPick={(day) => {
            onChange(day);
            setPicking(false);
          }}
        />
      )}
    </span>
  );
}

/** The six weeks a month is shown in, from the Monday of its first. */
function daysOf(month: string) {
  const first = `${month}-01`;
  const monday = datePlus(first, -((new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => datePlus(monday, i));
}

/**
 * A month to pick a day of: `picked` marked, ‹ and › (and Page Up and Page Down) go from month to
 * month, the arrow keys from day to day. `focus`: the day takes the focus as its popup opens.
 */
export function DayGrid({
  picked,
  onPick,
  focus = false,
}: {
  /** 2026-11-15, or "" for none. */
  picked: string;
  onPick: (day: string) => void;
  focus?: boolean;
}) {
  const today = localParts(new Date()).date;
  const [month, setMonth] = useState((picked || today).slice(0, 7));
  const days = daysOf(month);
  const heading = useId();
  const start = [picked, today].find((day) => day.startsWith(month)) ?? `${month}-01`;
  const keys = useDayGrid(days, start);
  const go = (months: number) => {
    const next = new Date(`${month}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + months);
    // As far as the field itself takes.
    if (next.getUTCFullYear() >= 1900 && next.getUTCFullYear() < 3000) setMonth(next.toISOString().slice(0, 7));
  };
  return (
    <div
      className={styles.month}
      onKeyDown={(event) => {
        if (event.key !== "PageUp" && event.key !== "PageDown") return;
        event.preventDefault();
        go(event.key === "PageUp" ? -1 : 1);
      }}
    >
      <div className={styles.head}>
        <button type="button" aria-label="Previous month" onClick={() => go(-1)}>
          <ChevronLeftIcon />
        </button>
        <h3 id={heading} aria-live="polite">
          {dateLabel(`${month}-01`, { month: "long", year: "numeric" })}
        </h3>
        <button type="button" aria-label="Next month" onClick={() => go(1)}>
          <ChevronRightIcon />
        </button>
      </div>
      <div {...keys.grid} aria-labelledby={heading}>
        <div role="row" className={styles.row}>
          {days.slice(0, 7).map((day) => (
            <span key={day} role="columnheader" aria-label={dateLabel(day, { weekday: "long" })}>
              {dateLabel(day, { weekday: "narrow" })}
            </span>
          ))}
        </div>
        {Array.from({ length: 6 }, (_, week) => (
          <div key={week} role="row" className={styles.row}>
            {days.slice(week * 7, week * 7 + 7).map((day) => (
              <span key={day} role="gridcell" aria-selected={day === picked}>
                <button
                  {...keys.day(day)}
                  type="button"
                  data-autofocus={focus && day === start ? "" : undefined}
                  data-outside={!day.startsWith(month) || undefined}
                  data-today={day === today || undefined}
                  data-picked={day === picked || undefined}
                  aria-current={day === today ? "date" : undefined}
                  aria-label={dateLabel(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  onClick={() => onPick(day)}
                >
                  {Number(day.slice(-2))}
                </button>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The small calendar a date field's button opens, and the one beside the field for a new task (AddTaskForm.tsx). */
export function DayPicker({
  label,
  value,
  onPick,
  onClose,
}: {
  label: string;
  /** 2026-11-15, or "" for none. */
  value: string;
  onPick: (day: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog className={styles.picker} kind="menu" aria-label={label} onClose={onClose}>
      <div className={styles.body}>
        <DayGrid picked={value} onPick={onPick} focus />
        <div className={styles.foot}>
          <button type="button" onClick={() => onPick(localParts(new Date()).date)}>
            Today
          </button>
          <button type="button" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </Dialog>
  );
}
