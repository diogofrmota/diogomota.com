"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type FocusEvent,
  type ReactNode,
} from "react";
import type { useUndo } from "./Undo";
import { exitMs, motion } from "@/lib/motion";
import { ChevronDownIcon, ChevronRightIcon, PlusIcon } from "./icons";
import { useUndoInPlace } from "./InlineUndo";
import { reducedMotion, SegmentThumb, usePresence } from "./motion";
import styles from "./parts.module.css";
import { Button } from "./ui";

// The parts every app's views and forms are made of, over ui.tsx's buttons and
// messages. Planner's own (a person, a row, the bar) are in components/planner/parts.

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ");

// --- Controls -------------------------------------------------------------------

/**
 * A few options side by side, the one on raised on a thumb that slides to the
 * one picked. As wide as its place; `small` for a second one under another (a
 * period under a section), `compact` as wide as its words, for a bar of controls.
 */
export function Segments<T extends string>({
  label,
  layoutId,
  options,
  value,
  onChange,
  small = false,
  compact = false,
}: {
  label: string;
  /** This control's own (SegmentThumb). */
  layoutId: string;
  options: readonly { id: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  small?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={styles.segments}
      role="group"
      aria-label={label}
      data-small={small || undefined}
      data-compact={compact || undefined}
    >
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
          {option.icon}
          <span>{option.label}</span>
          {value === option.id && <SegmentThumb layoutId={layoutId} className={styles.thumb} />}
        </button>
      ))}
    </div>
  );
}

/** A round button with only an icon, 44px: `label` is its name. `count` is what waits behind it, on its corner; `raised` gives it a surface of its own. */
export function IconButton({
  label,
  count = 0,
  raised = false,
  className,
  children,
  ...props
}: Omit<ComponentProps<"button">, "aria-label"> & { label: string; count?: number; raised?: boolean }) {
  return (
    <button
      type="button"
      className={classes(styles.iconButton, className)}
      data-raised={raised || undefined}
      aria-label={count ? `${label} (${count})` : label}
      title={label}
      {...props}
    >
      {children}
      {count > 0 && (
        <b className={styles.badge} aria-hidden="true">
          {count > 9 ? "9+" : count}
        </b>
      )}
    </button>
  );
}

/**
 * On or off. Inside a <label> (SettingRow with `checked` is one) that names it, or
 * with an aria-label of its own.
 */
export function Switch({
  checked,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<"input">, "type" | "role" | "onChange"> & {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      className={classes(styles.switch, className)}
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      {...props}
    />
  );
}

/**
 * A row that scrolls sideways, fading at an end with more past it. `follow` is what
 * is chosen in it: the child that is on (aria-pressed, aria-current or aria-selected)
 * is brought into view as that changes, and at first.
 */
export function ScrollRow({
  label,
  follow,
  className,
  children,
}: {
  label: string;
  follow?: string | null;
  className?: string;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const at = row.current;
    if (!at) return;
    const left = at.scrollLeft > 2;
    const right = at.scrollLeft < at.scrollWidth - at.clientWidth - 2;
    setMore((was) => (was.left === left && was.right === right ? was : { left, right }));
  }, []);
  useEffect(() => {
    const at = row.current!;
    const sizes = new ResizeObserver(measure);
    sizes.observe(at);
    for (const child of at.children) sizes.observe(child);
    return () => sizes.disconnect();
  }, [measure, children]);
  const followed = useRef(false);
  useLayoutEffect(() => {
    const at = row.current!;
    const on = at.querySelector<HTMLElement>(
      ':is([aria-pressed="true"], [aria-selected="true"], [aria-current]:not([aria-current="false"]))',
    );
    if (on) {
      // Only this row moves, never the page (as scrollIntoView might).
      const box = on.getBoundingClientRect();
      const frame = at.getBoundingClientRect();
      const left = at.scrollLeft + box.left - frame.left - (frame.width - box.width) / 2;
      at.scrollTo({ left, behavior: followed.current && !reducedMotion() ? "smooth" : "auto" });
    }
    followed.current = true;
  }, [follow]);
  return (
    <div
      ref={row}
      role="group"
      aria-label={label}
      className={classes(styles.scrollRow, className)}
      data-left={more.left || undefined}
      data-right={more.right || undefined}
      onScroll={measure}
    >
      {children}
    </div>
  );
}

/** Things to choose one of, as round chips in one row that scrolls sideways (ScrollRow): the lists, the tags. Pressing the one that is on calls onChange too (to clear a tag). */
export function ChipRow<T extends string>({
  label,
  chips,
  value,
  onChange,
  className,
}: {
  label: string;
  /** `count` is said quietly after the label; `name` replaces them both for screen readers. */
  chips: readonly { id: T; label: string; icon?: ReactNode; count?: number; name?: string }[];
  value: T | null;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <ScrollRow label={label} follow={value} className={className}>
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          className={styles.chip}
          aria-pressed={chip.id === value}
          aria-label={chip.name}
          onClick={() => onChange(chip.id)}
        >
          {chip.icon}
          <span>{chip.label}</span>
          {chip.count !== undefined && <span className={styles.chipCount}>{chip.count}</span>}
        </button>
      ))}
    </ScrollRow>
  );
}

/**
 * A phone's round + at the bottom right, within reach of a thumb; not there on a
 * wide screen, which has its own way to add. It moves up while the message with
 * Undo is at the bottom (`undo`). The view leaves room for it at its end:
 * padding-bottom: var(--add-room).
 */
export function AddButton({
  label,
  onClick,
  undo,
}: {
  label: string;
  onClick: () => void;
  undo?: ReturnType<typeof useUndo>;
}) {
  const inPlace = useUndoInPlace(undo?.pending?.id);
  return (
    <button
      type="button"
      className={styles.add}
      aria-label={label}
      data-lifted={(!!undo?.pending && !inPlace) || undefined}
      onClick={onClick}
    >
      <PlusIcon />
    </button>
  );
}

// --- Forms ----------------------------------------------------------------------

/**
 * For a field with a number: focused, what it holds is selected, so typing takes
 * its place. A moment later, as a tap puts the caret in the field after focusing
 * it; not if something was typed by then.
 */
export function selectOnFocus(event: FocusEvent<HTMLInputElement>) {
  const field = event.currentTarget;
  const { value } = field;
  requestAnimationFrame(() => {
    if (document.activeElement === field && field.value === value) field.select();
  });
}

/**
 * The end of a form: Save, across the sheet and always in reach of a thumb, and
 * under it what else can be done, quieter. Two ways:
 * - in a Sheet's `foot`, with `form`, the form's id, as it is outside it;
 * - last in the form itself, where it sticks to the bottom of the sheet.
 * `onSave` makes it a button that isn't a form's (Done).
 */
export function FormFooter({
  save = "Save",
  form,
  busy,
  disabled,
  onSave,
  children,
}: {
  save?: ReactNode;
  form?: string;
  busy?: boolean;
  disabled?: boolean;
  onSave?: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      <div className={styles.formFooter} data-form-footer="">
        <Button
          type={onSave ? "button" : "submit"}
          variant="go"
          className={styles.save}
          form={form}
          busy={busy}
          disabled={disabled}
          onClick={onSave}
        >
          {save}
        </Button>
      </div>
      {children && <div className={styles.formMore}>{children}</div>}
    </>
  );
}

/**
 * Said over a form that has what was typed in it before (useFormDraft), with the way
 * to start again. `changedSince`: the thing itself was changed meanwhile.
 */
export function DraftNote({ changedSince, onStartOver }: { changedSince: boolean; onStartOver: () => void }) {
  return (
    <p className={styles.draftNote}>
      <span>
        Kept from before, not saved yet.
        {changedSince && " It was changed somewhere else since: check it before you save."}
      </span>
      <Button variant="quiet" onClick={onStartOver}>
        Start over
      </Button>
    </p>
  );
}

// --- Cards and rows --------------------------------------------------------------

/** A card on the page: round and barely raised (--card-radius, --card-shadow). */
export function Card({ className, ...props }: ComponentProps<"section">) {
  return <section className={classes(styles.card, className)} {...props} />;
}

/** A card's heading: its icon, its title, and an action on the right (Edit, the goal, Show less). */
export function CardHeader({
  id,
  icon,
  title,
  action,
}: {
  id: string;
  icon?: ReactNode;
  title: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={styles.cardHeader}>
      {icon && (
        <span className={styles.cardIcon} aria-hidden="true">
          {icon}
        </span>
      )}
      <h3 id={id}>{title}</h3>
      {action}
    </div>
  );
}

/** What unfolds under a button, and folds again: on the page only while it is open, or closing. */
function FoldBody({
  id,
  open,
  className,
  children,
}: {
  id: string;
  open: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { shown, leaving } = usePresence(open ? true : null, exitMs(motion.move));
  // Open from the start, it is just there.
  const [first, setFirst] = useState(open);
  if (first && !open) setFirst(false);
  // Cut off only while it moves, so a focus ring in it isn't.
  const [still, setStill] = useState(open);
  if (still && !open) setStill(false);
  if (!shown) return null;
  return (
    <div
      id={id}
      className={styles.foldBody}
      data-first={first || undefined}
      data-still={still || undefined}
      data-leaving={leaving || undefined}
      inert={leaving}
      onAnimationEnd={(event) => event.target === event.currentTarget && open && setStill(true)}
    >
      <div className={classes(styles.foldInner, className)}>{children}</div>
    </div>
  );
}

/** Whether a fold is open: its own state, or its place's (`open` and `onToggle`). */
function useOpen(open: boolean | undefined, onToggle: ((open: boolean) => void) | undefined, defaultOpen: boolean) {
  const [own, setOwn] = useState(defaultOpen);
  const now = open ?? own;
  return [
    now,
    () => {
      setOwn(!now);
      onToggle?.(!now);
    },
  ] as const;
}

/**
 * One quiet line, "4 earlier today", that opens to what it stands for (and folds it
 * again). Its content isn't on the page until it is opened. Opens by itself, or with
 * `open` and `onToggle` from its place.
 */
export function Fold({
  label,
  open,
  onToggle,
  defaultOpen = false,
  className,
  children,
}: {
  label: ReactNode;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const [isOpen, toggle] = useOpen(open, onToggle, defaultOpen);
  return (
    <div className={classes(styles.fold, className)}>
      <button
        type="button"
        className={styles.foldButton}
        data-press="wide"
        aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined}
        onClick={toggle}
      >
        <span>{label}</span>
        <ChevronDownIcon />
      </button>
      <FoldBody id={id} open={isOpen}>
        {children}
      </FoldBody>
    </div>
  );
}

/** Settings, one under the other on a card, a line between them: SettingRows in it. */
export function SettingRows({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className={styles.settingRows} role={label ? "group" : undefined} aria-label={label}>
      {children}
    </div>
  );
}

type SettingRowProps = {
  icon?: ReactNode;
  title: ReactNode;
  /** Under the title: what it does, or is for. */
  note?: ReactNode;
  /** On the right, quieter: what it is now ("30 minutes before"). */
  value?: ReactNode;
};

/**
 * A setting, a whole row of it to press. One of:
 * - a switch: `checked` and `onChange`;
 * - a row that unfolds in place: `children` (with `open` and `onToggle`, or by itself);
 * - a row that goes somewhere: `onClick`;
 * - a row with a control of its own on the right: `control` (a select, a button).
 */
export function SettingRow({
  icon,
  title,
  note,
  value,
  danger = false,
  disabled,
  ...kind
}: SettingRowProps & {
  /** In red: Leave, Delete. */
  danger?: boolean;
  disabled?: boolean;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children?: ReactNode;
  onClick?: () => void;
  control?: ReactNode;
}) {
  const id = useId();
  const [isOpen, toggle] = useOpen(kind.open, kind.onToggle, false);
  const face = (
    <>
      {icon && (
        <span className={styles.settingIcon} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className={styles.settingText}>
        <span className={styles.settingTitle}>{title}</span>
        {note && <span className={styles.settingNote}>{note}</span>}
      </span>
      {value !== undefined && <span className={styles.settingValue}>{value}</span>}
    </>
  );
  const look = { className: styles.setting, "data-danger": danger || undefined };
  if (kind.checked !== undefined)
    return (
      <label {...look}>
        {face}
        <Switch checked={kind.checked} disabled={disabled} onChange={kind.onChange ?? (() => {})} />
      </label>
    );
  if (kind.children !== undefined)
    return (
      <div>
        <button
          type="button"
          data-press="wide"
          {...look}
          disabled={disabled}
          aria-expanded={isOpen}
          aria-controls={isOpen ? id : undefined}
          onClick={toggle}
        >
          {face}
          <ChevronDownIcon />
        </button>
        <FoldBody id={id} open={isOpen} className={styles.settingBody}>
          {kind.children}
        </FoldBody>
      </div>
    );
  if (kind.onClick)
    return (
      <button type="button" data-press="wide" {...look} disabled={disabled} onClick={kind.onClick}>
        {face}
        <ChevronRightIcon />
      </button>
    );
  return (
    <div {...look}>
      {face}
      {kind.control}
    </div>
  );
}
