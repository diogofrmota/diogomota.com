import { normalizeTags, type RecipeChange, type RecipeFields } from "./recipe-types";

// Two people editing the same recipe: what each changed is kept when it can be.
// A change comes with what its fields were as it was made (`was`), so what the
// other changed since shows: two who each add an ingredient both have theirs,
// and only two changes to the same line can't both be right. Those are a
// conflict, for the person to settle (components/recipes/RecipeForm.tsx).
//
// For the server (lib/recipes.ts) and the form alike. A change sent twice merges
// to the same thing: what it added is there, what it took away is gone.

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Past this many comparisons, the lines aren't matched: thousands of lines of notes. */
const mostCompared = 1_000_000;

/** Where each line of `from` is in `to` (the longest run of lines in common), or -1. */
function matchLines(from: readonly string[], to: readonly string[]): number[] {
  const lengths = Array.from({ length: from.length + 1 }, () => new Uint32Array(to.length + 1));
  for (let i = from.length - 1; i >= 0; i--)
    for (let j = to.length - 1; j >= 0; j--)
      lengths[i][j] = from[i] === to[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
  const at = Array<number>(from.length).fill(-1);
  for (let i = 0, j = 0; i < from.length && j < to.length;) {
    if (from[i] === to[j]) at[i++] = j++;
    else if (lengths[i + 1][j] >= lengths[i][j + 1]) i++;
    else j++;
  }
  return at;
}

/** The lines with both changes to `was` made, or null when they changed the same ones. */
export function mergeLines(
  was: readonly string[],
  theirs: readonly string[],
  mine: readonly string[],
): string[] | null {
  if (was.length * Math.max(theirs.length, mine.length) > mostCompared) return null;
  const inTheirs = matchLines(was, theirs);
  const inMine = matchLines(was, mine);
  const merged: string[] = [];
  let [w, t, m] = [0, 0, 0];
  // From one line that neither changed to the next, with what is between them.
  for (let i = 0; i <= was.length; i++) {
    const end = i === was.length;
    if (!end && (inTheirs[i] < 0 || inMine[i] < 0)) continue;
    const before = was.slice(w, i);
    const a = theirs.slice(t, end ? theirs.length : inTheirs[i]);
    const b = mine.slice(m, end ? mine.length : inMine[i]);
    if (same(a, before)) merged.push(...b);
    else if (same(b, before) || same(a, b)) merged.push(...a);
    // Both added lines in the same place: theirs, then mine that aren't there already.
    else if (!before.length) merged.push(...a, ...b.filter((line) => !a.includes(line)));
    else return null;
    if (end) break;
    merged.push(was[i]);
    [w, t, m] = [i + 1, inTheirs[i] + 1, inMine[i] + 1];
  }
  return merged;
}

/** What was added to and taken off `was` in `mine`, done to `theirs`: tags have no order to disagree on. */
const mergeTags = (was: readonly string[], theirs: readonly string[], mine: readonly string[]) =>
  normalizeTags([
    ...theirs.filter((tag) => mine.includes(tag) || !was.includes(tag)),
    ...mine.filter((tag) => !was.includes(tag)),
  ]);

/** Both changes to a field, or null when they can't both be kept. */
function mergeField(name: keyof RecipeFields, was: RecipeFields, now: RecipeFields, mine: RecipeFields) {
  switch (name) {
    case "ingredients":
    case "steps": {
      const lines = mergeLines(was[name], now[name], mine[name]);
      return lines && { kept: lines };
    }
    case "notes": {
      const lines = mergeLines(was.notes.split("\n"), now.notes.split("\n"), mine.notes.split("\n"));
      return lines && { kept: lines.join("\n") };
    }
    case "tags":
      return { kept: mergeTags(was.tags, now.tags, mine.tags) };
    default:
      return null;
  }
}

/**
 * A change to a recipe as it is `now`, made when its fields were as in `was` (a
 * field not in it is changed whatever it is now, as an older release's are):
 * the fields to save, and those that two people changed in ways that can't both be kept.
 */
export function mergeRecipe(
  now: RecipeFields,
  was: RecipeChange,
  change: RecipeChange,
): { fields: RecipeChange; conflicts: (keyof RecipeFields)[] } {
  const fields: Record<string, unknown> = {};
  const conflicts: (keyof RecipeFields)[] = [];
  /** Changed by someone else since, to something other than what this change makes it. */
  const moved = (name: keyof RecipeFields) =>
    was[name] !== undefined && !same(now[name], was[name]) && !same(now[name], change[name]);
  for (const name of Object.keys(change) as (keyof RecipeFields)[]) {
    if (change[name] === undefined) continue;
    // The amounts are for the servings: new ones of either don't go with new ones of the other.
    const other = name === "ingredients" ? "servings" : name === "servings" ? "ingredients" : null;
    if (other && moved(other) && !same(now[name], change[name])) {
      conflicts.push(name);
      continue;
    }
    const value = moved(name)
      ? mergeField(name, { ...now, ...was }, now, { ...now, ...change })
      : { kept: change[name] };
    if (value) fields[name] = value.kept;
    else conflicts.push(name);
  }
  return { fields, conflicts };
}

const names: Record<keyof RecipeFields, string> = {
  title: "title",
  servings: "servings",
  ingredients: "ingredients",
  steps: "method",
  notes: "notes",
  sourceUrl: "source link",
  tags: "tags",
};
const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** "Someone else has just changed the ingredients and method too." */
export const conflictText = (conflicts: readonly (keyof RecipeFields)[]) =>
  `Someone else has changed the ${list.format(conflicts.map((name) => names[name]))} too.`;
