import type { CSSProperties, ReactNode } from "react";
import styles from "./layout.module.css";
import member from "./member.module.css";

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

// What Calendar, Tasks and Recipes are laid out with: the one bar of controls, a
// section's heading, the card for what is next, and a row.

/**
 * The one row of controls at the top of a view, 44px: what is being looked at on
 * the left (it gives way: `children`, a month's button, a ChipRow, a search field),
 * and round buttons on the right (`end`: IconButtons, compact Segments).
 */
export function PlannerBar({ label, end, children }: { label?: string; end?: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.bar} role={label ? "group" : undefined} aria-label={label}>
      <div className={styles.barStart}>{children}</div>
      {end && <div className={styles.barEnd}>{end}</div>}
    </div>
  );
}

/** A section's heading, with how many are in it, quietly, beside it, and perhaps something to do on the right. */
export function SectionHeading({
  id,
  level = 2,
  count,
  note,
  end,
  children,
}: {
  id?: string;
  level?: 2 | 3;
  /** A number, or words: "7 to do · 1 overdue". */
  count?: ReactNode;
  /** In red beside the count: "1 overdue". */
  note?: ReactNode;
  end?: ReactNode;
  children: ReactNode;
}) {
  const Heading = `h${level}` as const;
  return (
    <div className={styles.heading}>
      <Heading id={id}>{children}</Heading>
      {count !== undefined && <span className={styles.count}>{count}</span>}
      {note && <span className={styles.alert}>{note}</span>}
      {end && <span className={styles.headingEnd}>{end}</span>}
    </div>
  );
}

/**
 * What is in progress, or next: first on its screen, with the one thing to do about
 * it. `overline` says why it is here ("Now", "Next · in 22 min", "Cooking now").
 * `style` (peopleStyle) gives it its people's color down its side.
 */
export function NextCard({
  label,
  level = 3,
  overline,
  title,
  facts = [],
  people,
  action,
  onOpen,
  style,
  children,
}: {
  /** Its region's name for screen readers, without a title that says it: "Next". */
  label?: string;
  /** Its title's: one under the heading it comes after. */
  level?: 3 | 4;
  overline: ReactNode;
  title: ReactNode;
  /** A line each: when, where. Falsy ones are left out. */
  facts?: readonly (ReactNode | false | null | undefined)[];
  people?: ReactNode;
  /** One: a Button variant="go" (or "soft", when opening the card is the thing to do). */
  action?: ReactNode;
  /** Pressing the card, anywhere but on its action. */
  onOpen?: () => void;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const Heading = `h${level}` as const;
  return (
    <section
      className={classes(styles.next, !!style && member.bar)}
      style={style}
      data-two={style && "--member-2" in style ? "" : undefined}
      aria-label={label}
    >
      <div className={styles.nextText}>
        <p className={styles.overline}>{overline}</p>
        <Heading className={styles.nextTitle}>
          {onOpen ? (
            <button type="button" className={styles.open} onClick={onOpen}>
              {title}
            </button>
          ) : (
            title
          )}
        </Heading>
        {facts.map((fact, i) => (fact ? <p key={i}>{fact}</p> : null))}
      </div>
      {people && <div className={styles.nextPeople}>{people}</div>}
      {children}
      {action && <div className={styles.nextAction}>{action}</div>}
    </section>
  );
}

/**
 * One row of a list: a control before it (a checkbox, a time), its title over a quieter
 * line, and people at the right, always in the same place. With large text, or in a
 * narrow place, the people go under the text. The whole row presses its title
 * (`onOpen`); what is in `lead` and `end` is pressed by itself.
 *
 * It is a <div>: put it in the list's <li>. `id` is for the focus after a delete and
 * its Undo (refocus.ts); one row on the page for each id.
 */
export function Row({
  id,
  lead,
  title,
  name,
  line,
  people,
  end,
  onOpen,
  done = false,
  style,
  className,
  children,
}: {
  id?: string;
  /** Before it: a 24px checkbox (with its own 44px target), a time, a picture. */
  lead?: ReactNode;
  title: ReactNode;
  /** The name of the button its title is, when the title alone doesn't say enough. */
  name?: string;
  /** The second line: date · repeat · list. */
  line?: ReactNode;
  people?: ReactNode;
  /** After the people: a drag handle, a ⋯. */
  end?: ReactNode;
  onOpen?: () => void;
  /** Ticked: quieter, with a line through it. */
  done?: boolean;
  /** peopleStyle(…): their color down its side, for a row with no control before it. */
  style?: CSSProperties;
  className?: string;
  /** Under it, across: an InlineUndo. */
  children?: ReactNode;
}) {
  return (
    <div
      className={classes(styles.row, className)}
      data-row={id}
      data-done={done || undefined}
      data-colored={style ? "" : undefined}
    >
      <div
        className={classes(styles.rowGrid, !!style && member.bar)}
        style={style}
        data-two={style && "--member-2" in style ? "" : undefined}
      >
        {lead && <div className={styles.rowLead}>{lead}</div>}
        <div className={styles.rowText}>
          {onOpen ? (
            <button
              type="button"
              className={classes(styles.open, styles.rowTitle)}
              data-row-focus=""
              aria-label={name}
              onClick={onOpen}
            >
              {title}
            </button>
          ) : (
            <span className={styles.rowTitle}>{title}</span>
          )}
          {line && <div className={styles.rowLine}>{line}</div>}
        </div>
        {people && <div className={styles.rowPeople}>{people}</div>}
        {end && <div className={styles.rowEnd}>{end}</div>}
      </div>
      {children}
    </div>
  );
}
