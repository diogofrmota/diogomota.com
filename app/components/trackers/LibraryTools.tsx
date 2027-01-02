"use client";
import { useId } from "react";
import styles from "./LibraryTools.module.css";

/** Lines getting shorter, in the apps' icon style (components/common/icons.tsx): an order. */
function SortIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4.5 7h15M7.5 12h9M10.5 17h3" />
    </svg>
  );
}

/**
 * Over a library: how its sections are sorted (not what is in progress:
 * lib/library-tools.ts, sortedLibrary), and what else is done from there (`action`).
 * An order other than the first (the usual one) is in the accent.
 */
export function LibraryTools<Sort extends string>({
  sort,
  sorts,
  onSort,
  action,
}: {
  sort: Sort;
  sorts: readonly { id: Sort; label: string }[];
  onSort: (sort: Sort) => void;
  /** `rest`: the end of its label, which a phone has no room to show. */
  action?: { label: string; rest: string; icon: React.ReactNode; onClick: () => void };
}) {
  const id = useId();
  return (
    <div className={styles.tools}>
      <span className={styles.sort} data-changed={sort !== sorts[0].id || undefined}>
        <SortIcon />
        <label htmlFor={id}>Sort by</label>
        <span aria-hidden="true">{sorts.find((option) => option.id === sort)?.label}</span>
        <select id={id} value={sort} onChange={(event) => onSort(event.target.value as Sort)}>
          {sorts.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </span>
      {action && (
        <button type="button" className={styles.action} onClick={action.onClick}>
          {action.icon}
          <span>
            {action.label} <span className={styles.rest}>{action.rest}</span>
          </span>
        </button>
      )}
    </div>
  );
}
