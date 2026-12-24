"use client";
import type { ReactNode } from "react";
import { SegmentThumb } from "@/components/common/motion";
import styles from "./Lifting.module.css";

/** A few options side by side, the one on raised on a thumb that slides to the one picked (Lifting | Running). */
export function Segments<T extends string>({
  label,
  layoutId,
  options,
  value,
  onChange,
}: {
  label: string;
  /** This control's own (SegmentThumb). */
  layoutId: string;
  options: readonly { id: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className={styles.segments} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
          {option.icon}
          {option.label}
          {value === option.id && <SegmentThumb layoutId={layoutId} className={styles.thumb} />}
        </button>
      ))}
    </div>
  );
}
