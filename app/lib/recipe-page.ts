import { ingredientsOf, normalizeTags, recipeLimits, stepsOf, type ImportedRecipe } from "./recipe-types";

// The recipe in a web page's HTML. Nearly every recipe site describes its recipe
// for search engines, as schema.org's Recipe: in a script of JSON (JSON-LD), or on
// older sites in the attributes of the page itself (microdata). No guessing from
// the rest of the page: one without either has no recipe here.
//
// The page is someone else's, and may be anything: all it can do is come out as
// text, cut to the recipe's limits, in time that doesn't grow faster than its size.

type Json = Record<string, unknown>;

const entities: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
  deg: "°",
  times: "×",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  frasl: "/",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  aacute: "á",
  agrave: "à",
  acirc: "â",
  atilde: "ã",
  iacute: "í",
  oacute: "ó",
  ocirc: "ô",
  otilde: "õ",
  uacute: "ú",
  uuml: "ü",
  ccedil: "ç",
  ntilde: "ñ",
};

const decodeEntities = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}\d{0,2}));/gi, (all, decimal, hex, name) => {
    if (name) return entities[name] ?? entities[name.toLowerCase()] ?? all;
    const code = decimal ? Number(decimal) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "";
  });

/** The most of one text that is read: a method in one piece. */
const textMax = 50_000;

/** A text of the page's, without its tags (each paragraph, break or list item on its own line) and entities. */
function textOf(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return "";
  let text = "";
  const html = value.slice(0, textMax).replace(/\0/g, "");
  // Decoded first: some write &lt;p&gt;, which only then is a tag.
  const pass = decodeEntities(html);
  const lastClose = pass.lastIndexOf(">");
  for (let from = 0; from < pass.length;) {
    const open = pass.indexOf("<", from);
    if (open < 0 || open > lastClose) {
      text += pass.slice(from);
      break;
    }
    // "<" that opens no tag ("cook for < 5 minutes") is text.
    const close = /[a-z/!]/i.test(pass[open + 1] ?? "") ? pass.indexOf(">", open) : -1;
    if (close < 0) {
      text += pass.slice(from, open + 1);
      from = open + 1;
      continue;
    }
    text += pass.slice(from, open);
    if (/^<\/?(?:p|br|li|div|h\d|ol|ul)\b/i.test(pass.slice(open, open + 6))) text += "\n";
    from = close + 1;
  }
  return decodeEntities(text);
}
const lineOf = (value: unknown) => textOf(value).replace(/\s+/g, " ").trim();

/**
 * An ingredient as sites' own scripts put it together, tidied: "1 onion , chopped ((Note 1))"
 * is "1 onion, chopped (Note 1)", and the brackets of a note that is empty go.
 */
export const tidyIngredient = (line: string) =>
  line
    .replace(/\(\s*\(([^()]*)\)\s*\)/g, "($1)")
    .replace(/\(\s*\)/g, "")
    .replace(/\(\s*,\s*/g, "(")
    .replace(/\s+([,;)])/g, "$1")
    .replace(/,(?:\s*,)+/g, ",")
    .replace(/\s{2,}/g, " ")
    .replace(/[\s,;]+$/, "")
    .trim();

/** One or several, as a list. */
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : value == null ? [] : [value]);

const isType = (node: Json, type: string) =>
  listOf(node["@type"]).some((t) => typeof t === "string" && t.replace(/^.*[/#:]/, "").toLowerCase() === type);

/** A text in pieces of at most `max` characters, cut between its sentences where it can be. */
function pieces(text: string, max: number): string[] {
  const parts: string[] = [];
  while (text.length > max) {
    const at = Math.max(text.lastIndexOf(". ", max - 1) + 1, 0) || Math.max(text.lastIndexOf(" ", max), 0) || max;
    parts.push(text.slice(0, at).trim());
    text = text.slice(at).trim();
  }
  return text ? [...parts, text] : parts;
}

/** The method: a text, or steps and sections of steps, however they are nested. */
function stepLines(value: unknown, depth = 0): string[] {
  if (depth > 5) return [];
  return listOf(value).flatMap((step) => {
    if (typeof step === "string") return stepsOf(textOf(step));
    if (!step || typeof step !== "object") return [];
    const { text, name, itemListElement } = step as Json;
    if (itemListElement) {
      const lines = stepLines(itemListElement, depth + 1);
      // A section's name, before the first of its steps: "For the sauce: Melt the butter."
      const title = lineOf(name).replace(/:$/, "");
      return title && lines.length ? [`${title}: ${lines[0]}`, ...lines.slice(1)] : lines;
    }
    const lines = stepsOf(textOf(text));
    return lines.length ? lines : stepsOf(textOf(name));
  });
}

/** How many it serves, from "4", "Serves 4-6" or ["4", "4 servings"]; null when it doesn't say, or says it makes 200. */
function servingsOf(value: unknown): number | null {
  for (const part of listOf(value)) {
    const n = Number(/\d+/.exec(typeof part === "object" && part ? lineOf((part as Json).value) : lineOf(part))?.[0]);
    if (n >= 1 && n <= recipeLimits.servings) return n;
  }
  return null;
}

/** A time as schema.org has it (PT1H30M), as "1 h 30 min"; "" for none. */
function durationOf(value: unknown): string {
  const m = /^P(?:(\d{1,3})D)?(?:T(?:(\d{1,4})H)?(?:(\d{1,5})M)?(?:[\d.]{1,6}S)?)?$/i.exec(lineOf(value));
  const minutes = m ? Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(" ");
}

function recipeOf(node: Json): Omit<ImportedRecipe, "sourceUrl"> | null {
  const title = lineOf(node.name).slice(0, recipeLimits.title).trim();
  const ingredients = listOf(node.recipeIngredient ?? node.ingredients)
    .slice(0, recipeLimits.ingredients * 5)
    .flatMap((line) => ingredientsOf(textOf(line)))
    .flatMap((line) => pieces(line, recipeLimits.ingredient))
    .map(tidyIngredient)
    .filter(Boolean)
    .slice(0, recipeLimits.ingredients);
  const steps = stepLines(node.recipeInstructions)
    .flatMap((step) => pieces(step, recipeLimits.step))
    .slice(0, recipeLimits.steps);
  if (!title || (!ingredients.length && !steps.length)) return null;
  const times = [
    ["Prep", durationOf(node.prepTime)],
    ["Cook", durationOf(node.cookTime)],
    ["Total", durationOf(node.totalTime)],
  ].filter(([, time]) => time);
  return {
    title,
    servings: servingsOf(node.recipeYield ?? node.yield),
    ingredients,
    steps,
    notes: times.map(([what, time]) => `${what}: ${time}`).join("\n"),
    // What kind of dish it is; not its keywords, which are for search engines.
    tags: normalizeTags(
      listOf(node.recipeCategory)
        .flatMap((tag) => lineOf(tag).split(","))
        .filter((tag) => tag.trim().length <= recipeLimits.tag),
    ).slice(0, 3),
  };
}

/** The first Recipe in some JSON-LD, wherever it is: on its own, in a list, in a @graph, or as a page's main thing. */
function findRecipe(value: unknown, depth = 0): Omit<ImportedRecipe, "sourceUrl"> | null {
  if (!value || typeof value !== "object" || depth > 8) return null;
  const node = value as Json;
  const found = !Array.isArray(value) && isType(node, "recipe") ? recipeOf(node) : null;
  if (found) return found;
  for (const inner of Object.values(node)) {
    const recipe = findRecipe(inner, depth + 1);
    if (recipe) return recipe;
  }
  return null;
}

/** What is in the page's JSON-LD scripts. */
function* jsonScripts(html: string): Generator<unknown> {
  const lower = html.toLowerCase();
  for (let from = 0; ;) {
    const open = lower.indexOf("<script", from);
    const start = open < 0 ? -1 : lower.indexOf(">", open) + 1;
    const end = start > 0 ? lower.indexOf("</script", start) : -1;
    if (end < 0) return;
    from = end;
    if (!lower.slice(open, start).includes("ld+json")) continue;
    // Some wrap it in a comment, or leave line breaks inside its texts, which JSON doesn't allow.
    const text = html
      .slice(start, end)
      .replace(/^\s*(?:<!--|\/\*<!\[CDATA\[\*\/|\/\/<!\[CDATA\[)|(?:-->|\/\*\]\]>\*\/|\/\/\]\]>)\s*$/g, "")
      .replace(/[\u0000-\u001f]+/g, " ");
    try {
      yield JSON.parse(text);
    } catch {
      // Broken: perhaps another one isn't.
    }
  }
}

/** The page's microdata, as the JSON-LD would have it: only the few properties a recipe needs. */
function microdata(html: string): Json | null {
  const start = html.search(/itemtype\s{0,5}=\s{0,5}["']?https?:\/\/schema\.org\/Recipe\b/i);
  if (start < 0) return null;
  const node: Record<string, string[]> = {};
  const property =
    /itemprop\s{0,5}=\s{0,5}["']?(name|recipeYield|recipeIngredient|ingredients|recipeInstructions|recipeCategory|prepTime|cookTime|totalTime)["'\s>]/gi;
  property.lastIndex = start;
  let match: RegExpExecArray | null;
  for (let n = 0; n < 1000 && (match = property.exec(html)); n++) {
    const before = html.slice(Math.max(0, match.index - 1000), match.index);
    const tag = before.slice(before.lastIndexOf("<"));
    const name = /^<([a-z][a-z\d]{0,20})/i.exec(tag)?.[1];
    const tagEnd = html.indexOf(">", match.index);
    if (!name || tag.includes(">") || tagEnd < 0) continue;
    // In an attribute (<meta content>, <time datetime>), or between its tags.
    const attributes = tag + html.slice(match.index, Math.min(tagEnd, match.index + 2000));
    const said = /\s(?:content|datetime)\s{0,5}=\s{0,5}["']([^"']{0,2000})["']/i.exec(attributes)?.[1];
    const inside = html.slice(tagEnd + 1, tagEnd + 1 + textMax);
    const end = inside.toLowerCase().indexOf(`</${name.toLowerCase()}`);
    const value = said ?? (end < 0 ? "" : inside.slice(0, end));
    if (value) (node[match[1]] ??= []).push(value);
  }
  // The first name is the recipe's; the later ones its author's, say.
  return { ...node, name: node.name?.[0] };
}

/** The recipe described in a page's HTML, or null without one. */
export function readRecipePage(html: string): Omit<ImportedRecipe, "sourceUrl"> | null {
  for (const data of jsonScripts(html)) {
    const recipe = findRecipe(data);
    if (recipe) return recipe;
  }
  const data = microdata(html);
  return data && recipeOf(data);
}
