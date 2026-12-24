"use client";
import { useMemo, useRef, useState } from "react";
import { dropDraft, keepDraft, overNow, readDraft } from "@/lib/form-draft";
import { useFitness } from "./fitness-data";

/**
 * Does something once, however many times it is asked: a dialog that closes with
 * Back is still there for a moment, and a second tap on Save, or on a routine,
 * would log the same thing twice. Call it only once what was typed is right.
 */
export function useOnce() {
  const done = useRef(false);
  return (action: () => void) => {
    if (done.current) return;
    done.current = true;
    action();
  };
}

/**
 * What was typed in a form, kept on this device until it is saved, so Back, Escape
 * or a reload doesn't lose it (lib/form-draft.ts). `now` is what the form starts
 * with otherwise. `isFields` checks what was kept.
 *
 *   const draft = useFormDraft("run", run?.id ?? "new", now, isRunFields);
 *   const [distance, setDistance] = useState(draft.start.distance);
 *   useEffect(() => draft.keep({ distance, … }));      // after every change
 *   draft.drop();                                       // saved, or deleted
 *
 * Never put health data in one (a weight, a goal weight, supplements).
 */
export function useFormDraft<Fields extends Record<string, unknown>>(
  form: string,
  id: string,
  now: Fields,
  isFields: (value: unknown) => value is Fields,
) {
  const { userId } = useFitness();
  // As it was when the form opened: a change from elsewhere doesn't move what is typed.
  const [base] = useState(now);
  const [found] = useState(() => {
    const kept = readDraft(userId, `fitness-${form}`, id, isFields);
    if (!kept) return null;
    // A list (a routine's exercises) is one field: typed over the old one, it would take back what changed in it since.
    const lists = Object.keys(base).filter(
      (name) => Array.isArray(base[name]) && JSON.stringify(kept.base[name]) !== JSON.stringify(base[name]),
    );
    return overNow(
      { ...kept, fields: { ...kept.fields, ...Object.fromEntries(lists.map((name) => [name, kept.base[name]])) } },
      base,
    );
  });
  const over = useRef(false);
  return useMemo(
    () => ({
      /** What the form starts with: what was typed before, over how things are now. */
      start: found?.fields ?? base,
      /** Whether that has something typed before, to say so. */
      restored: !!found,
      /** Whether the thing itself was changed meanwhile, to look at before saving. */
      changedSince: !!found?.changedSince,
      keep: (fields: Fields) => {
        if (!over.current) keepDraft(userId, `fitness-${form}`, id, fields, base);
      },
      drop: () => {
        over.current = true;
        dropDraft(userId, `fitness-${form}`, id);
      },
    }),
    [found, base, userId, form, id],
  );
}
