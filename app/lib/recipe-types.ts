// The Recipes app's data, as the API sends it and the browser shows it, and the
// pure logic both use: reading what was typed (one ingredient or step a line,
// tags, a source link), scaling an ingredient's amount to other servings, and
// searching. No server or browser APIs here, so it is unit tested (test/).

/** A recipe's photo: its file is /api/recipes/photos/<id> (photoSrc). */
export type RecipePhoto = { id: string; width: number; height: number };

export type Recipe = {
  id: string;
  title: string;
  /** How many it serves as written: its amounts are for this many. */
  servings: number;
  /** One a line, in order; a line ending in ":" is a heading ("For the sauce:"). */
  ingredients: string[];
  /** One a line, in order (shown numbered). */
  steps: string[];
  notes: string;
  /** Where it came from: an http(s) link, or null. */
  sourceUrl: string | null;
  /** As typed, without duplicates (in any case). */
  tags: string[];
  /** The first is the cover. */
  photos: RecipePhoto[];
  createdAt: string;
  updatedAt: string;
};

/** What a recipe's form sets, and what a change to a recipe may change. */
export type RecipeFields = Pick<
  Recipe,
  "title" | "servings" | "ingredients" | "steps" | "notes" | "sourceUrl" | "tags"
>;
export type RecipeChange = Partial<RecipeFields>;

// The limits the API checks (lib/schemas.ts) and the forms say.
export const recipeLimits = {
  title: 200,
  servings: 100,
  ingredients: 200,
  ingredient: 300,
  steps: 100,
  step: 2000,
  notes: 10_000,
  sourceUrl: 2000,
  tags: 20,
  tag: 30,
  photos: 10,
  /** In a whole group, its bin counted: both are kept on the server's own disk. */
  groupRecipes: 2000,
  groupPhotos: 1000,
} as const;

/** How long a deleted recipe stays in the bin. */
export const binDays = 30;
/** A recipe in the bin, as its list shows it. */
export type BinnedRecipe = { id: string; title: string; photos: number; deletedAt: string };

/** When one in the bin goes for good: "Goes in 3 days". Never more than it is kept, whatever this device's clock says. */
export function goesIn(deletedAt: string, now: number): string {
  const day = 24 * 60 * 60_000;
  const days = Math.min(binDays, Math.ceil((Date.parse(deletedAt) + binDays * day - now) / day));
  return days <= 1 ? "Goes today" : `Goes in ${days} days`;
}

/** What an import from a link found: a recipe's fields, but for how many it serves when the page doesn't say. */
export type ImportedRecipe = Omit<RecipeFields, "servings"> & { servings: number | null };

/** The largest photo file accepted, before lib/recipe-photos.ts makes it smaller: as a profile picture's. nginx lets 21 MB through. */
export const photoMaxBytes = 20 * 1024 * 1024;
/** The answer to a larger one: from proxy.ts, before it is read, or from its route once read (chunked, without a length). */
export const photoTooBig = `That photo is over ${photoMaxBytes / 1024 / 1024} MB. Try a smaller one.`;

/** An iPhone's photo that can't be read here: what to do about it. */
export const heicPhoto =
  "This is an iPhone photo (HEIC), which can't be opened here. Add it from the iPhone itself, or save it as a JPEG first.";

// --- Reading what was typed --------------------------------------------------

// Bullets that come with a list pasted from a website: "- ", "• ", "▢ ".
const bullet = /^[-–•*·▢□☐◦‣]\s+/;
// A step's own number, as pasted: "1. ", "2) ", "Step 3: ".
// Not "1.5 cups …": the number's mark is followed by a space.
const stepNumber = /^(?:step\s*)?\d{1,3}\s*[.):]\s+|^step\s*\d{1,3}\s+/i;

// The title a list pasted whole starts with, which would be ticked, bought or cooked: "Ingredients", "Modo de preparação:".
const ingredientsTitle = /^(?:the\s+)?(?:ingredients|ingredientes)\s*:?$/i;
const methodTitle =
  /^(?:the\s+)?(?:method|instructions|directions|preparation|steps|how to make it|preparação|preparacao|modo de prepar(?:ação|acao|o)|preparo|instruções|instrucoes|passos|confecção|confeção|confeccao)\s*:?$/i;

/** The lines of a text field: trimmed, without empty ones. */
export function linesOf(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** An ingredients field's lines, without the bullets a pasted list has. */
export const ingredientsOf = (text: string) =>
  linesOf(text)
    .map((line) => line.replace(bullet, "").trim())
    .filter((line) => line && !ingredientsTitle.test(line));

/** A method field's steps, one a line, without the numbers a pasted list has (they are shown numbered). */
export const stepsOf = (text: string) =>
  linesOf(text)
    .map((line) => line.replace(bullet, "").replace(stepNumber, "").trim())
    .filter((line) => line && !methodTitle.test(line));

/**
 * A whole recipe pasted in one go, taken apart at its own titles: its first line,
 * likely the recipe's name, when "Ingredients" is under it; the steps under "Method";
 * and as ingredients every other line ("Serves 6" too), so that none is lost unseen. Null for a text without the title of a method and
 * something under it: that is one list, and stays where it was pasted.
 */
export function splitRecipe(text: string): { title: string; ingredients: string; steps: string } | null {
  const lines = linesOf(text);
  const method = lines.findIndex((line) => methodTitle.test(line));
  if (method < 1 || method === lines.length - 1) return null;
  const from = lines.findIndex((line) => ingredientsTitle.test(line));
  // The method first: rare, and not worth a guess.
  if (from > method) return null;
  return {
    title: from > 0 ? lines[0] : "",
    ingredients: lines
      .slice(from > 0 ? 1 : 0, method)
      .filter((line) => !ingredientsTitle.test(line))
      .join("\n"),
    steps: lines.slice(method + 1).join("\n"),
  };
}

/** An ingredient line that is a heading of the ones under it: "For the sauce:". Not scaled, not bought. */
export const isHeading = (line: string) => line.endsWith(":") && line.length <= 60;

/** A tag as it's kept: trimmed, one space between words, without a leading #. */
export const normalizeTag = (tag: string) => tag.replace(/^#+/, "").replace(/\s+/g, " ").trim();

/** For comparing what was typed with what is kept: lowercase, without accents ("Crème" is "creme"). */
export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("en");

/** Tags, normalized, without empty ones or a second one in another case (the first is kept). */
export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (!tag || seen.has(fold(tag))) continue;
    seen.add(fold(tag));
    kept.push(tag);
  }
  return kept;
}

/**
 * Every tag of these recipes, once each, A to Z: as it was first written (the
 * oldest recipe's "Dinner", not a newer one's "dinner"), whatever the order given.
 */
export function allTags(recipes: readonly Pick<Recipe, "tags" | "createdAt">[]): string[] {
  const byFold = new Map<string, string>();
  const oldestFirst = [...recipes].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const recipe of oldestFirst)
    for (const tag of recipe.tags) if (!byFold.has(fold(tag))) byFold.set(fold(tag), tag);
  return [...byFold.values()].sort((a, b) => fold(a).localeCompare(fold(b)));
}

/** The same tags, the ones on the most recipes first (then A to Z). */
export function tagsByUse(recipes: readonly Pick<Recipe, "tags" | "createdAt">[]): string[] {
  const uses = new Map<string, number>();
  for (const recipe of recipes)
    for (const tag of new Set(recipe.tags.map(fold))) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  return allTags(recipes).sort((a, b) => uses.get(fold(b))! - uses.get(fold(a))!);
}

export const hasTag = (recipe: Pick<Recipe, "tags">, tag: string) => recipe.tags.some((t) => fold(t) === fold(tag));

/**
 * A source link as typed or pasted, read generously: trimmed, and https:// in
 * front of one without its scheme ("bbcgoodfood.com/recipes/…"). Empty is
 * none (null); anything but an http(s) link with a host with a dot in it is
 * undefined (not a link).
 */
export function normalizeSourceUrl(text: string): string | null | undefined {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (!["http:", "https:"].includes(url.protocol) || !url.hostname.includes(".") || /\s/.test(trimmed))
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

/** Where a link goes, for "From bbcgoodfood.com": its host, without www. */
export function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// --- Scaling ------------------------------------------------------------------

const vulgarFractions: Record<string, number> = {
  "½": 1 / 2,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 1 / 4,
  "¾": 3 / 4,
  "⅕": 1 / 5,
  "⅖": 2 / 5,
  "⅗": 3 / 5,
  "⅘": 4 / 5,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
  "⅛": 1 / 8,
  "⅜": 3 / 8,
  "⅝": 5 / 8,
  "⅞": 7 / 8,
};
const vulgar = Object.keys(vulgarFractions).join("");

// An amount: "1 1/2", "1-1/2" (as Americans write it), "1½", "1/2", "½", "1,000" or "1.000", "1.5" or "1,5" (a
// decimal comma).
const amount = String.raw`(?:\d+(?:\s+|-)[1-9]\/\d+|\d+\s*[${vulgar}]|\d+\/\d+|[${vulgar}]|\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:[.,]\d+)?)`;
// Between the two ends of a range, in English and Portuguese. Not \b, which takes the é of "até" for its end.
const rangeWord = String.raw`(?:-|–|—|(?<!\p{L})(?:to|or|a|ou|até)(?!\p{L}))`;
// The first amount in a line, or a range of two ("2-3", "2 to 3", "1 a 2"): not inside a
// word or another number ("E330", "1.5" is one), nor a percentage or a temperature.
const amountsInLine = new RegExp(
  String.raw`(?<![\p{L}\d.,/])(${amount})(?:(\s*${rangeWord}\s*)(${amount}))?(?![\d%°/])`,
  "gu",
);

// The same amount in other units, right after a measured one: "225g/8oz", "1 cup
// (240 ml)". Not a tin's size ("1 tin (400 g)": a tin isn't a measure), nor
// each piece's ("100 g (50 g each)"): left as written.
const unit = String.raw`(?:kg|g|grams?|mg|ml|cl|dl|l|lit(?:re|er)s?|oz|ounces?|fl\.?\s?oz|lbs?|pounds?|cups?|tbsps?|tablespoons?|tsps?|teaspoons?|pints?|quarts?|chávenas?|copos?|colher(?:es)?(?: de (?:sopa|chá|sobremesa))?)(?!\p{L})\.?`;
const inOtherUnits = new RegExp(
  String.raw`^(\s*${unit}\s*)(?:(\/\s*)(${amount})(?=\s*${unit})|(\(\s*)(${amount})(?=\s*${unit}\s*\)))`,
  "iu",
);
// The rest of the amount after its unit: the end of a range with its unit twice ("200 g - 250 g"), another
// part of it ("1 cup plus 2 tbsp", "1lb 2oz"), or another way to measure it ("1 cup or 240 ml").
const restOfAmount = new RegExp(
  String.raw`^(\s*${unit}\s*\)?\s*(?:${rangeWord}|\+|&|(?<!\p{L})(?:plus|and|mais|e)(?!\p{L}))\s*|\s*(?:lbs?|pounds?)\.?\s*(?=[\d${vulgar}][^\p{L}]*(?:oz|ounces?)(?!\p{L})))(${amount})(?=\s*${unit})`,
  "iu",
);
// Units small enough that thousands of them are cooked with, and thousandths aren't: what "1.500" and "1,500"
// are goes by them ("1.500 g" is 1500 g, "1,500 kg" 1.5 kg).
const smallUnit = /^\s*(?:g|gr|grams?|gramas?|mg|ml|mililitros?|millilit(?:re|er)s?)(?!\p{L})/iu;
const largeUnit = /^\s*(?:kg|quilos?|kilos?|cl|dl|l|lit(?:re|er)s?|litros?)(?!\p{L})/iu;

/** The value of an amount as written, whether it was as a fraction or a decimal; `after` is what follows it (its unit). */
function readAmount(
  text: string,
  after = "",
): { value: number; style: "fraction" | "decimal" | "whole"; comma: boolean } {
  const t = text.trim();
  let m: RegExpExecArray | null;
  if ((m = /^(\d+)(?:\s+|-)(\d+)\/(\d+)$/.exec(t)))
    return { value: +m[1] + +m[2] / +m[3] || 0, style: "fraction", comma: false };
  if ((m = new RegExp(`^(\\d+)\\s*([${vulgar}])$`).exec(t)))
    return { value: +m[1] + vulgarFractions[m[2]], style: "fraction", comma: false };
  if ((m = /^(\d+)\/(\d+)$/.exec(t))) return { value: +m[2] ? +m[1] / +m[2] : 0, style: "fraction", comma: false };
  if (t in vulgarFractions) return { value: vulgarFractions[t], style: "fraction", comma: false };
  const thousands = /^[1-9]\d{0,2}[.,]\d{3}$/.test(t);
  if (thousands && smallUnit.test(after)) return { value: +t.replace(/[.,]/, ""), style: "whole", comma: false };
  if (thousands && largeUnit.test(after))
    return { value: +t.replace(",", "."), style: "decimal", comma: t.includes(",") };
  if (/^\d{1,3}(?:,\d{3})+$/.test(t)) return { value: +t.replace(/,/g, ""), style: "whole", comma: false };
  if (/^\d+[.,]\d+$/.test(t)) return { value: +t.replace(",", "."), style: "decimal", comma: t.includes(",") };
  return { value: +t, style: "whole", comma: false };
}

// The fractions an amount is shown with, when it was written whole or as one.
const shownFractions: [number, string][] = [
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [3 / 8, "⅜"],
  [1 / 2, "½"],
  [5 / 8, "⅝"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
  [7 / 8, "⅞"],
];

/**
 * An amount, scaled, written as the original was: decimals stay decimals (with
 * its comma or point), whole numbers and fractions become whole numbers or
 * fractions ("1½") where one is close, else a short decimal. From 10 up,
 * whole numbers (225 g, not 225.5 g), but for a few of something measured in
 * parts ("6.25 kg" doubled is 12.5 kg). Never 0: there is some of it.
 */
export function formatAmount(value: number, style: "fraction" | "decimal" | "whole" = "whole", comma = false): string {
  const decimal = (digits: number) => {
    const text = String(Number(value.toFixed(digits)));
    return comma ? text.replace(".", ",") : text;
  };
  if (value >= 10 && (value >= 100 || style === "whole")) return String(Math.round(value));
  if (value >= 10 && style === "decimal") return decimal(1);
  if (value > 0 && value < 0.03) return decimal(Math.ceil(-Math.log10(value)));
  if (style === "decimal") return decimal(2);
  const whole = Math.floor(value);
  const part = value - whole;
  if (part < 0.03) return String(whole);
  if (part > 0.97) return String(whole + 1);
  const close = shownFractions.find(([fraction]) => Math.abs(part - fraction) < 0.03);
  if (close) return whole ? `${whole}${close[1]}` : close[1];
  return decimal(value < 1 ? 2 : 1);
}

/**
 * An ingredient line for `factor` times as many servings: its first amount (or
 * range) multiplied, written as it was ("1½ cups", "2-3 cloves", "0,75 l"), and
 * what goes with it: the rest of it ("1 cup plus 2 tbsp", "200 g - 250 g") and
 * the same amount in other units ("1 cup (240 ml)", "225g/8oz").
 * The first amount that isn't 0 ("Type 00 flour, 500 g" is 500 g). A heading,
 * a line without an amount ("Salt, to taste") or a factor of 1 stays as it is.
 */
export function scaleIngredient(line: string, factor: number): string {
  if (factor === 1 || !Number.isFinite(factor) || factor <= 0 || isHeading(line)) return line;
  for (const match of line.matchAll(amountsInLine)) {
    const [whole, first, separator, second] = match;
    let rest = line.slice(match.index! + whole.length);
    const from = readAmount(first, rest);
    if (!(from.value > 0)) continue;
    const times = (text: string, after: string) => {
      const { value, style, comma } = readAmount(text, after);
      return formatAmount(value * factor, style, comma);
    };
    let scaled = formatAmount(from.value * factor, from.style, from.comma);
    if (second !== undefined) {
      const to = readAmount(second, rest);
      scaled += `${separator}${formatAmount(to.value * factor, to.style, to.comma)}`;
    }
    // Then each amount that goes with it, one after the other.
    for (;;) {
      const other = inOtherUnits.exec(rest);
      const more = other ? null : restOfAmount.exec(rest);
      if (!other && !more) break;
      const [all, before, next] = other ? [other[0], other[1] + (other[2] ?? other[4]), other[3] ?? other[5]] : more!;
      rest = rest.slice(all.length);
      scaled += before + times(next, rest);
    }
    return line.slice(0, match.index) + scaled + rest;
  }
  return line;
}

/** The factor that takes a recipe from its servings to `servings`. */
export const servingsFactor = (recipe: Pick<Recipe, "servings">, servings: number) => servings / recipe.servings;

// --- Searching ------------------------------------------------------------------

/** What is searched in each recipe, folded once: with a thousand of them, doing it at every letter typed is felt. */
const searched = new WeakMap<Recipe, string>();
function searchedText(recipe: Recipe): string {
  let text = searched.get(recipe);
  if (text === undefined) {
    text = fold([recipe.title, ...recipe.tags, ...recipe.ingredients, recipe.notes].join("\n"));
    searched.set(recipe, text);
  }
  return text;
}

/**
 * Whether a recipe matches what was typed in the search: every word of it (a
 * space or a comma between them: "potato, egg") is in its title, tags, ingredients
 * or notes, in any case and without accents ("creme" finds "Crème brûlée").
 */
export function matchesSearch(recipe: Recipe, search: string): boolean {
  const words = fold(search)
    .split(/[\s,;]+/)
    .filter(Boolean);
  if (!words.length) return true;
  const text = searchedText(recipe);
  return words.every((word) => text.includes(word));
}

/** How a list of recipes is sorted: the newest first, or A to Z by title. */
export type RecipeSort = "newest" | "az";

const byLetters = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function sortRecipes(recipes: readonly Recipe[], sort: RecipeSort): Recipe[] {
  return sort === "az"
    ? [...recipes].sort((a, b) => byLetters.compare(a.title, b.title))
    : [...recipes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// --- Photos -------------------------------------------------------------------

/** A photo's URL: the large one (a recipe's page), or the small one (a card). */
export const photoSrc = (photo: Pick<RecipePhoto, "id">, size: "large" | "thumb" = "large") =>
  `/api/recipes/photos/${photo.id}${size === "thumb" ? "?size=thumb" : ""}`;

/** "1 item", "2 items". */
export const countOf = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
