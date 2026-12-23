import {
  defaultServings,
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
  servings: String(recipe?.servings ?? defaultServings),
  ingredients: recipe?.ingredients?.join("\n") ?? "",
  steps: recipe?.steps?.join("\n") ?? "",
  source: recipe?.sourceUrl ?? "",
  notes: recipe?.notes ?? "",
  tags: recipe?.tags ?? [],
  tagText: "",
});

/** The recipe the form's fields say, unchecked (a source that isn't a link is none). */
export const readFields = (fields: RecipeDraftFields): Omit<RecipeFields, "isFavourite"> => ({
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

/**
 * Puts a change to a recipe the server refused back in its form, for another try:
 * a new recipe's fields, or an edit's over the recipe as it is (`current`).
 * Returns whether it did: not over another draft.
 */
export function returnDraft(
  userId: string,
  recipeId: string | undefined,
  change: RecipeChange,
  current?: Recipe,
): boolean {
  try {
    if (localStorage.getItem(draftKey(userId, recipeId)) !== null) return false;
    const base = fieldsOf(current);
    keepDraft(userId, recipeId, fieldsOf({ ...current, ...change }), base);
    return localStorage.getItem(draftKey(userId, recipeId)) !== null;
  } catch {
    return false;
  }
}

export function dropDraft(userId: string, recipeId?: string) {
  try {
    localStorage.removeItem(draftKey(userId, recipeId));
  } catch {}
}
