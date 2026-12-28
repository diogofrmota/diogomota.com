"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { EyeOffIcon, TrashIcon } from "@/components/common/icons";
import { Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { dateLabel, localParts } from "@/lib/calendar";
import controlStyles from "./Controls.module.css";
import titlePageStyles from "./TitlePage.module.css";
import styles from "./EditRow.module.css";

/**
 * The last of a title's or a book's panel, in a card: what can be set right
 * about it, whether friends see it, and Remove. `label` is its region's name.
 */
export function Rows({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className={styles.rows} aria-label={label}>
      {children}
    </section>
  );
}

/** Hide from friends: a switch, saying what it does once it is on. */
export function HideRow({ hidden, onChange }: { hidden: boolean; onChange: (hidden: boolean) => void }) {
  return (
    <div>
      <button
        type="button"
        className={styles.rowButton}
        data-press="wide"
        aria-pressed={hidden}
        onClick={() => onChange(!hidden)}
      >
        <EyeOffIcon />
        Hide from friends
        <span className={styles.switch} aria-hidden="true" />
      </button>
      {hidden && (
        <p className={styles.rowNote}>
          Friends don&rsquo;t see that you have it: not on your profile, in its numbers, or in their activity.
        </p>
      )}
    </div>
  );
}

/** Remove, the last line and the quietest: done at once, with Undo where it was. */
export function RemoveRow({ from, onRemove }: { from: string; onRemove: () => void }) {
  return (
    <button type="button" className={`${styles.rowButton} ${styles.quietRow}`} data-press="wide" onClick={onRemove}>
      <TrashIcon />
      <span>
        Remove<span className={ui.srOnly}> from {from}</span>
      </span>
    </button>
  );
}

/**
 * A fact of a book or a title that can be set right: what it is now, with Change (Add, when
 * it isn't known), which opens its field in place. `save` returns what is wrong
 * with what was typed, if anything; typed empty, it isn't known.
 */
export function EditRow({
  label,
  value,
  hint,
  field,
  save,
}: {
  label: string;
  value: string | null;
  hint: string;
  field: React.ComponentProps<"input">;
  save: (text: string) => string | undefined;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) input.current?.focus();
    else if (wasOpen.current) button.current?.focus();
    wasOpen.current = open;
  }, [open]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Half a date is typed as nothing, but isn't meant as that.
    const wrong = input.current!.validity.badInput
      ? field.type === "date"
        ? "Enter a whole date, or clear it."
        : "Enter a number."
      : save(input.current!.value.trim());
    setError(wrong ?? "");
    if (!wrong) setOpen(false);
  }
  return (
    <div className={styles.editable}>
      <div className={styles.fact}>
        <span>
          <span className={styles.factLabel}>{label}</span> {value ?? "Not known"}
        </span>
        <button
          ref={button}
          type="button"
          className={titlePageStyles.textButton}
          aria-expanded={open}
          aria-label={`${open ? "Cancel changing" : value ? "Change" : "Add"} the ${label.toLowerCase()}`}
          onClick={() => {
            setError("");
            setOpen(!open);
          }}
        >
          {open ? "Cancel" : value ? "Change" : "Add"}
        </button>
      </div>
      {open && (
        <form className={styles.form} onSubmit={submit} noValidate>
          <div className={styles.row}>
            <input
              ref={input}
              aria-label={label}
              aria-invalid={!!error || undefined}
              aria-describedby={`${id}-hint`}
              {...field}
            />
            <Button type="submit">Save</Button>
          </div>
          <p id={`${id}-hint`} role={error ? "alert" : undefined} className={error ? styles.error : styles.note}>
            {error || hint}
          </p>
        </form>
      )}
    </div>
  );
}

/**
 * Something just added as finished: the day isn't made up, but one tap says it was today, so it
 * counts for the streak and the goals. Another day is set in its Finish date.
 */
export function FinishedToday({ date, onChange }: { date: string | null; onChange: (date: string) => void }) {
  const [asked, setAsked] = useState(!date);
  if (!asked) return null;
  return date ? (
    <Notice>It counts for today.</Notice>
  ) : (
    <p className={controlStyles.removedNotice}>
      Did you finish it today?
      <Button variant="quiet" onClick={() => onChange(localParts(new Date()).date)}>
        Yes, today
      </Button>
      <Button variant="quiet" onClick={() => setAsked(false)}>
        No
      </Button>
    </p>
  );
}

/** The day something in the library was finished, or null when that isn't known: it can be set right, up to today. */
export function FinishDate({ date, onChange }: { date: string | null; onChange: (date: string | null) => void }) {
  const today = localParts(new Date()).date;
  return (
    <EditRow
      label="Finish date"
      value={date && dateLabel(date, { day: "numeric", month: "long", year: "numeric" })}
      hint="Only you see it. Clear it if you don’t know."
      field={{ type: "date", min: "1900-01-01", max: today, defaultValue: date ?? "" }}
      save={(text) => {
        const chosen = text || null;
        if (chosen && chosen > today) return "Enter a day up to today.";
        if (chosen && chosen < "1900-01-01") return "Enter a day from 1900 on.";
        if (chosen !== date) onChange(chosen);
      }}
    />
  );
}
