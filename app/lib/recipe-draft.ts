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
/** What was typed, and what the form had before (the recipe as it was then; empty for a new one). */
type RecipeDraft = { fields: RecipeDraftFields; base: RecipeDraftFields };

const names = ["title", "servings", "ingredients", "steps", "source", "notes", "tags", "tagText"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const draftKey = (userId: string, recipeId?: string) => `diogomota-cache:${userId}:recipe-draft:${recipeId ?? "new"}`;

/**
 * A draft over the recipe as it is now: only the fields that were changed in
 * it, so what your partner changed meanwhile in the others stays. `changedSince`
 * says they did, to look before saving. Null when it has nothing the recipe doesn't.
 */
export function restoreDraft(draft: RecipeDraft, current: RecipeDraftFields) {
  const typed = names.filter((name) => !same(draft.fields[name], draft.base[name]));
  const fields = { ...current, ...Object.fromEntries(typed.map((name) => [name, draft.fields[name]])) };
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
    const draft = JSON.parse(localStorage.getItem(draftKey(userId, recipeId)) ?? "null");
    return isFields(draft?.fields) && isFields(draft?.base) ? restoreDraft(draft, current) : null;
  } catch {
    return null;
  }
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
    return dropDraft(userId, recipeId);
  try {
    localStorage.setItem(draftKey(userId, recipeId), JSON.stringify({ fields, base }));
  } catch {
    // No room, or no storage: the form works without.
  }
}

export function dropDraft(userId: string, recipeId?: string) {
  try {
    localStorage.removeItem(draftKey(userId, recipeId));
  } catch {}
}
