import { mergeRecipe } from "./recipe-merge";
import {
  ingredientsOf,
  normalizeSourceUrl,
  normalizeTags,
  stepsOf,
  type Recipe,
  type RecipeChange,
  type RecipeFields,
} from "./recipe-types";

// A recipe's form as it was typed, kept in this browser until it is saved
// (components/recipes/RecipeForm.tsx), so a stray tap or a phone that loads the
// page again doesn't lose it. Under the account's other data in the browser,
// which logging out clears (components/common/QueryProvider.tsx).

/** The form's fields, as typed. */
export type RecipeDraftFields = {
  title: string;
  servings: string;
  ingredients: string;
  steps: string;
  source: string;
  notes: string;
  tags: string[];
  /** A tag being typed, not added yet. */
  tagText: string;
};

/** The form's fields for a recipe (or what is known of it), or a new one's, empty. */
export const fieldsOf = (recipe?: Partial<Recipe>): RecipeDraftFields => ({
  title: recipe?.title ?? "",
  // Not guessed: a new one asks.
  servings: String(recipe?.servings ?? ""),
  ingredients: recipe?.ingredients?.join("\n") ?? "",
  steps: recipe?.steps?.join("\n") ?? "",
  source: recipe?.sourceUrl ?? "",
  notes: recipe?.notes ?? "",
  tags: recipe?.tags ?? [],
  tagText: "",
});

/** The recipe the form's fields say, unchecked (a source that isn't a link is none). */
export const readFields = (fields: RecipeDraftFields): RecipeFields => ({
  title: fields.title.replace(/\s+/g, " ").trim(),
  servings: Number(fields.servings),
  ingredients: ingredientsOf(fields.ingredients),
  steps: stepsOf(fields.steps),
  notes: fields.notes.trim(),
  sourceUrl: normalizeSourceUrl(fields.source) ?? null,
  // A tag typed but not added yet counts too.
  tags: normalizeTags([...fields.tags, fields.tagText]),
});

/**
 * What the form changes in a recipe: the fields that aren't as they were when it
 * opened (`base`), rather than as the recipe is now, so what your partner
 * changed meanwhile in the others stays.
 */
export function changedFields(typed: RecipeDraftFields, base: RecipeDraftFields): RecipeChange {
  const before = readFields(base);
  return Object.fromEntries(
    Object.entries(readFields(typed)).filter(([key, value]) => !same(before[key as keyof typeof before], value)),
  );
}

/** What the form's fields are called in a recipe. */
export const fieldNames = {
  title: "title",
  servings: "servings",
  ingredients: "ingredients",
  steps: "steps",
  source: "sourceUrl",
  notes: "notes",
  tags: "tags",
} as const;

/** What goes with a change: what its fields were before it (lib/recipe-merge.ts), and what its amounts were for. */
export const wasOf = (change: RecipeChange, before: RecipeFields): RecipeChange =>
  Object.fromEntries(
    Object.entries(before).filter(
      ([key]) =>
        key in change ||
        (key === "servings" && "ingredients" in change) ||
        (key === "ingredients" && "servings" in change),
    ),
  );

/** What was typed, and what the form had before (the recipe as it was then; empty for a new one). */
type RecipeDraft = { fields: RecipeDraftFields; base: RecipeDraftFields };

const names = ["title", "servings", "ingredients", "steps", "source", "notes", "tags", "tagText"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const draftKey = (userId: string, recipeId?: string) => `diogomota-cache:${userId}:recipe-draft:${recipeId ?? "new"}`;

/**
 * A draft over the recipe as it is now: only the fields that were changed in
 * it, so what someone else changed meanwhile in the others stays, and in the same
 * ones where both can be kept. `changedSince` says they did, to look before saving,
 * and `conflicts` in which fields only the draft's is there (lib/recipe-merge.ts).
 * Null when it has nothing the recipe doesn't.
 */
export function restoreDraft(draft: RecipeDraft, current: RecipeDraftFields) {
  const typed = names.filter((name) => !same(draft.fields[name], draft.base[name]));
  const untagged = (fields: RecipeDraftFields) => ({ ...fields, tagText: "" });
  const before = untagged(draft.base);
  const change = changedFields(untagged(draft.fields), before);
  const merged = mergeRecipe(readFields(untagged(current)), wasOf(change, readFields(before)), change);
  const restored = (name: (typeof names)[number]) => {
    if (name === "tagText" || same(draft.base[name], current[name])) return draft.fields[name];
    const field = fieldNames[name];
    // As it was typed, unless what someone else changed in it is there too now.
    if (!(field in merged.fields) || same(merged.fields[field], change[field])) return draft.fields[name];
    return fieldsOf(merged.fields as Partial<Recipe>)[name];
  };
  const fields = { ...current, ...Object.fromEntries(typed.map((name) => [name, restored(name)])) };
  if (
    same(
      names.map((name) => fields[name]),
      names.map((name) => current[name]),
    )
  )
    return null;
  return {
    fields: fields as RecipeDraftFields,
    changedSince: names.some((name) => !same(draft.base[name], current[name])),
    conflicts: merged.conflicts,
  };
}

function isFields(value: unknown): value is RecipeDraftFields {
  if (!value || typeof value !== "object") return false;
  const fields = value as Record<string, unknown>;
  return names.every((name) =>
    name === "tags"
      ? Array.isArray(fields.tags) && fields.tags.every((tag) => typeof tag === "string")
      : typeof fields[name] === "string",
  );
}

export function readDraft(userId: string, recipeId: string | undefined, current: RecipeDraftFields) {
  try {
    if (!recipeId) takeWaiting(userId);
    const draft = JSON.parse(localStorage.getItem(draftKey(userId, recipeId)) ?? "null");
    return isFields(draft?.fields) && isFields(draft?.base) ? restoreDraft(draft, current) : null;
  } catch {
    return null;
  }
}

/** Where refused new recipes wait for New recipe to open with them, one at a time. */
const waitingKey = (userId: string) => `${draftKey(userId)}-next`;
function readWaiting(userId: string): RecipeDraft[] {
  const drafts = JSON.parse(localStorage.getItem(waitingKey(userId)) ?? "[]");
  return Array.isArray(drafts) ? drafts.filter((draft) => isFields(draft?.fields) && isFields(draft?.base)) : [];
}

/** With nothing else half typed there, New recipe opens with one that was refused. */
function takeWaiting(userId: string) {
  if (localStorage.getItem(draftKey(userId)) !== null) return;
  const [next, ...others] = readWaiting(userId);
  if (!next) return;
  localStorage.setItem(draftKey(userId), JSON.stringify(next));
  if (others.length) localStorage.setItem(waitingKey(userId), JSON.stringify(others));
  else localStorage.removeItem(waitingKey(userId));
}

/** Keeps the form as it is, or nothing when it is as the recipe is (`base`). */
export function keepDraft(
  userId: string,
  recipeId: string | undefined,
  fields: RecipeDraftFields,
  base: RecipeDraftFields,
) {
  if (
    same(
      names.map((name) => fields[name]),
      names.map((name) => base[name]),
    )
  )
    return removeDraft(userId, recipeId);
  try {
    localStorage.setItem(draftKey(userId, recipeId), JSON.stringify({ fields, base }));
  } catch {
    // No room, or no storage: the form works without.
  }
}

/** Whether two forms say the same in a part, however it was typed: "- 2 eggs " is "2 eggs". */
function reads(part: (typeof names)[number], a: RecipeDraftFields, b: RecipeDraftFields) {
  if (part === "tagText") return true;
  const field = fieldNames[part];
  // A source that isn't a link would read as none.
  return same(a[part], b[part]) || (part !== "source" && same(readFields(a)[field], readFields(b)[field]));
}

/**
 * The refused changes to each recipe since the page loaded, under its draft's key. What was
 * typed over one of them, in a form that is open or kept, was typed over something
 * the recipe never got to say: `baseUnder` finds what it did say.
 */
const refused = new Map<string, RecipeDraft[]>();

/** What the recipe said before the refused changes that `base` has in it. */
export function baseUnder(userId: string, recipeId: string | undefined, base: RecipeDraftFields): RecipeDraftFields {
  const changes = recipeId ? refused.get(draftKey(userId, recipeId)) : undefined;
  if (!changes) return base;
  const under = { ...base };
  for (const change of [...changes].reverse())
    for (const part of names)
      if (!reads(part, change.fields, change.base) && reads(part, under, change.fields))
        Object.assign(under, { [part]: change.base[part] });
  return under;
}

/** One of its changes was saved: the ones refused before it are no longer what the next is typed over. */
export const forgetRefused = (userId: string, recipeId: string) => void refused.delete(draftKey(userId, recipeId));

/**
 * A draft and a refused change (`later`), as one: the latest text of each part, over
 * the oldest base. The draft is of the refused change before it, or of a form that
 * was typed in since. Null when they are two texts, neither typed over the other.
 */
export function laterDraft(kept: RecipeDraft, later: RecipeDraft): RecipeDraft | null {
  const fields = { ...kept.fields };
  const base = { ...kept.base };
  const set = (to: RecipeDraftFields, part: (typeof names)[number], from: RecipeDraftFields) =>
    Object.assign(to, { [part]: from[part] }, part === "tags" && { tagText: from.tagText });
  for (const part of names) {
    if (reads(part, later.fields, later.base)) continue;
    if (reads(part, kept.fields, kept.base)) {
      set(fields, part, later.fields);
      set(base, part, later.base);
    } else if (reads(part, kept.fields, later.base)) set(fields, part, later.fields);
    // The draft was typed over this one, which wasn't saved: what is there is what was under it.
    else if (reads(part, kept.base, later.fields)) set(base, part, later.base);
    else if (!reads(part, kept.fields, later.fields)) return null;
  }
  return { fields, base };
}

/**
 * Puts a change to a recipe the server refused back in its form, for another try:
 * a new recipe's fields, or an edit's over the recipe as it is (`current`), with
 * what was kept of the changes before it. `was` is what the edit's fields were before it.
 * Returns whether the form opens with it: a new recipe waits for the one that is half
 * typed, and an edit isn't put over another text.
 */
export function returnDraft(
  userId: string,
  recipeId: string | undefined,
  change: RecipeChange,
  current?: Recipe,
  was?: RecipeChange,
): boolean {
  const from = { ...current, ...was };
  const later: RecipeDraft = { fields: fieldsOf({ ...from, ...change }), base: fieldsOf(from) };
  const key = draftKey(userId, recipeId);
  try {
    if (!recipeId) {
      // Never over the form's own draft, which may be open and empty.
      localStorage.setItem(waitingKey(userId), JSON.stringify([...readWaiting(userId), later]));
      return localStorage.getItem(key) === null;
    }
    refused.set(key, [...(refused.get(key) ?? []), later]);
    const kept = JSON.parse(localStorage.getItem(key) ?? "null");
    const both = isFields(kept?.fields) && isFields(kept?.base) ? laterDraft(kept, later) : later;
    if (!both) return false;
    keepDraft(userId, recipeId, both.fields, baseUnder(userId, recipeId, both.base));
    return localStorage.getItem(key) !== null;
  } catch {
    return false;
  }
}

function removeDraft(userId: string, recipeId?: string) {
  try {
    localStorage.removeItem(draftKey(userId, recipeId));
  } catch {}
}

/** Saved, or started over. */
export function dropDraft(userId: string, recipeId?: string) {
  removeDraft(userId, recipeId);
  if (recipeId) forgetRefused(userId, recipeId);
}
