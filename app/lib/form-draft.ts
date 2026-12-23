// What was typed in a form, kept in this browser until it is saved, so Escape, a
// stray tap or a phone that loads the page again doesn't lose it: an event's
// (components/planner/EventDialog.tsx) and a task's. Recipes have their own way
// of putting two people's changes together (lib/recipe-draft.ts). Under the
// account's other data in the browser, which logging out clears.
//
//   const [kept] = useState(() => readDraft(userId, "task", id, isFields));
//   const start = kept ? overNow(kept, now).fields : now;
//   keepDraft(userId, "task", id, typed, base);   // on every change
//   dropDraft(userId, "task", id);                // saved, or started over

/** What was typed, and what the form had before (`base`): an edited thing as it was then, or a new one's empty fields. */
export type FormDraft<Fields> = { fields: Fields; base: Fields };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** `form` names the form ("event"), `id` what it is of: "new" for something not made yet. */
const draftKey = (userId: string, form: string, id: string) => `diogomota-cache:${userId}:${form}-draft:${id}`;

/** The draft kept, or null. `isFields` checks it: it may be from an older release, or not ours. */
export function readDraft<Fields>(
  userId: string,
  form: string,
  id: string,
  isFields: (value: unknown) => value is Fields,
): FormDraft<Fields> | null {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey(userId, form, id)) ?? "null");
    return isFields(draft?.fields) && isFields(draft?.base) ? { fields: draft.fields, base: draft.base } : null;
  } catch {
    return null;
  }
}

/** Keeps the form as it is, or nothing when it says what it did at first (`base`). */
export function keepDraft<Fields>(userId: string, form: string, id: string, fields: Fields, base: Fields) {
  if (same(fields, base)) return dropDraft(userId, form, id);
  try {
    localStorage.setItem(draftKey(userId, form, id), JSON.stringify({ fields, base }));
  } catch {
    // No room, or no storage: the form works without.
  }
}

export function dropDraft(userId: string, form: string, id: string) {
  try {
    localStorage.removeItem(draftKey(userId, form, id));
  } catch {}
}

/**
 * A draft over the thing as it is now: only what was typed in it, so what someone
 * else changed meanwhile in the other fields stays. `changedSince` says they changed
 * something, to look at before saving. Null when it has nothing that isn't there now.
 */
export function overNow<Fields extends Record<string, unknown>>(
  draft: FormDraft<Fields>,
  now: Fields,
): { fields: Fields; changedSince: boolean } | null {
  const names = Object.keys(now) as (keyof Fields)[];
  const typed = names.filter((name) => !same(draft.fields[name], draft.base[name]));
  const fields = { ...now, ...Object.fromEntries(typed.map((name) => [name, draft.fields[name]])) } as Fields;
  if (same(fields, now)) return null;
  return { fields, changedSince: names.some((name) => !same(draft.base[name], now[name])) };
}
