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
 * `was` is what the edit's fields were before it. Returns whether it did: not over another draft.
 */
export function returnDraft(
  userId: string,
  recipeId: string | undefined,
  change: RecipeChange,
  current?: Recipe,
  was?: RecipeChange,
): boolean {
  try {
    if (localStorage.getItem(draftKey(userId, recipeId)) !== null) return false;
    const base = fieldsOf(current || was ? { ...current, ...was } : undefined);
    keepDraft(userId, recipeId, fieldsOf({ ...current, ...was, ...change }), base);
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
