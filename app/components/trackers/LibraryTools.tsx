"use client";
import { useId } from "react";
import { SearchField } from "@/components/shows/Discover";
import styles from "./LibraryTools.module.css";

/**
 * Over a library: a field that searches in it as it is typed, how its sections
 * are sorted, and what else is done from there (`children`). See lib/library-tools.ts.
 */
export function LibraryTools<Sort extends string>({
  label,
  search,
  onSearch,
  sort,
  sorts,
  onSort,
  children,
}: {
  /** What is searched: "Search your books". */
  label: string;
  search: string;
  onSearch: (search: string) => void;
  sort: Sort;
  sorts: readonly { id: Sort; label: string }[];
  onSort: (sort: Sort) => void;
  children?: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className={styles.tools}>
      <SearchField label={label} placeholder={label} value={search} onChange={onSearch} />
      <div className={styles.options}>
        <span className={styles.sort}>
          <label htmlFor={id}>Sort by</label>
          <select id={id} value={sort} onChange={(event) => onSort(event.target.value as Sort)}>
            {sorts.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </span>
        {children}
      </div>
    </div>
  );
}
