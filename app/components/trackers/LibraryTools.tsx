"use client";
import { useId } from "react";
import { SearchField } from "@/components/shows/Discover";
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
 * Over a library: a field that searches in it as it is typed, how its sections
 * are sorted, and what else is done from there (`action`). See lib/library-tools.ts.
 * One row: on a phone the last two are icons, and an order other than the
 * first (the usual one) is said beside its icon.
 */
export function LibraryTools<Sort extends string>({
  label,
  search,
  onSearch,
  sort,
  sorts,
  onSort,
  action,
}: {
  /** What is searched: "Search your books". */
  label: string;
  search: string;
  onSearch: (search: string) => void;
  sort: Sort;
  sorts: readonly { id: Sort; label: string }[];
  onSort: (sort: Sort) => void;
  action?: { label: string; icon: React.ReactNode; onClick: () => void };
}) {
  const id = useId();
  return (
    <div className={styles.tools}>
      <SearchField label={label} placeholder={label} value={search} onChange={onSearch} />
      <span className={styles.sort} data-changed={sort !== sorts[0].id || undefined}>
        <SortIcon />
        <label htmlFor={id}>Sort by</label>
        <span className={styles.value} aria-hidden="true">
          {sorts.find((option) => option.id === sort)?.label}
        </span>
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
          <span className={styles.actionLabel}>{action.label}</span>
        </button>
      )}
    </div>
  );
}
