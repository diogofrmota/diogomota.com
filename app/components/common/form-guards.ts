"use client";

import { useMemo, useRef, useState } from "react";
import { dropDraft, keepDraft, overNow, readDraft } from "@/lib/form-draft";

/**
 * Does something once, however many times it is asked: a dialog that closes with
 * Back is still there for a moment, and a second tap on Save, or on a routine,
 * would log the same thing twice. Call it only once what was typed is right.
 *
 *   const once = useOnce();
 *   once(() => save(fields));
 *   once.again();   // the form stays (the server refused it): Save works again
 */
export function useOnce() {
  const [once] = useState(() => {
    let done = false;
    return Object.assign(
      (action: () => void) => {
        if (done) return;
        done = true;
        action();
      },
      {
        again: () => {
          done = false;
        },
      },
    );
  });
  return once;
}

/**
 * What was typed in a form, kept on this device until it is saved, so Back, Escape
 * or a reload doesn't lose it (lib/form-draft.ts). `form` is the form's whole name:
 * it is in the key what was typed is kept under, so it never changes. `now` is
 * what the form starts with otherwise. `isFields` checks what was kept.
 *
 *   const draft = useFormDraft(userId, "task", task?.id ?? "new", now, isTaskFields);
 *   const [title, setTitle] = useState(draft.start.title);
 *   useEffect(() => draft.keep({ title, … }));      // after every change
 *   draft.drop();                                    // saved, or deleted
 *
 * Never put health data in one (a weight, a goal weight, supplements), nor a link with a secret.
 */
export function useFormDraft<Fields extends Record<string, unknown>>(
  userId: string,
  form: string,
  id: string,
  now: Fields,
  isFields: (value: unknown) => value is Fields,
) {
  // As it was when the form opened: a change from elsewhere doesn't move what is typed.
  const [base] = useState(now);
  const [found] = useState(() => {
    const kept = readDraft(userId, form, id, isFields);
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
      /** What it would start with without that: as things were when it opened. */
      base,
      /** Whether that has something typed before, to say so (DraftNote). */
      restored: !!found,
      /** Whether the thing itself was changed meanwhile, to look at before saving. */
      changedSince: !!found?.changedSince,
      keep: (fields: Fields) => {
        if (!over.current) keepDraft(userId, form, id, fields, base);
      },
      drop: () => {
        over.current = true;
        dropDraft(userId, form, id);
      },
    }),
    [found, base, userId, form, id],
  );
}
