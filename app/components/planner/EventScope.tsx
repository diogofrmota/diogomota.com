"use client";
import { useId } from "react";
import type { RepeatScope } from "@/lib/event-repeats";
import { Select } from "./RepeatField";
import styles from "./EventScope.module.css";

const names: Record<RepeatScope, string> = {
  this: "Only this one",
  following: "This one and the ones after it",
  all: "All of them",
};

/** Which of a repeating event's dates a change is for: asked where it is saved. */
export function Scope({
  value,
  onChange,
  note,
}: {
  value: RepeatScope;
  onChange: (scope: RepeatScope) => void;
  note?: string;
}) {
  const id = useId();
  return (
    <div className={styles.scope}>
      <label htmlFor={id}>Which ones?</label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value as RepeatScope)}>
        {(["this", "following", "all"] as const).map((scope) => (
          <option key={scope} value={scope}>
            {names[scope]}
          </option>
        ))}
      </Select>
      <p role="status">{note}</p>
    </div>
  );
}
