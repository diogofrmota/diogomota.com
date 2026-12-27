import { remember } from "./server-cache";
import { z } from "./zod";
import type { CatalogBook, CatalogBookDetail } from "@/lib/book-types";

// Open Library's answers are kept in memory (lib/server-cache.ts), as TMDB's
// are: a search for an hour; Discover's lists for half a day and a book's page
// for a day, each then shown while it loads again, for up to a week.
const hour = 60 * 60_000;
const searchTtlMs = hour;
const bookListTtlMs = 12 * hour;
const workTtlMs = 24 * hour;
const keepMs = 7 * 24 * hour;

const catalogResponse = z.object({
  docs: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      author_name: z.array(z.string()).optional().catch([]),
      cover_i: z.number().int().positive().max(2147483647).optional().catch(undefined),
      number_of_pages_median: z.number().int().positive().max(100000).optional().catch(undefined),
      first_publish_year: z.number().int().optional().catch(undefined),
      subject: z.array(z.string()).optional().catch([]),
    }),
  ),
});

export function parseCatalogBooks(value: unknown): CatalogBook[] {
  const data = catalogResponse.parse(value);
  return data.docs.flatMap((doc): CatalogBook[] => {
    const id = doc.key.replace(/^\/works\//, "");
    if (!/^OL\d+W$/.test(id) || !doc.title.trim()) return [];
    return [
      {
        catalogId: id,
        title: doc.title.slice(0, 300),
        author: (doc.author_name ?? []).join(", ").slice(0, 500),
        coverId: doc.cover_i ?? null,
        totalPages: doc.number_of_pages_median ?? null,
      },
    ];
  });
}

const headers = { "User-Agent": "diogomota.com Books (https://diogomota.com)" };
const timeoutMs = 10_000;
const retryAfterMs = 500;

/** Why Open Library couldn't be used, for the log: never what was searched. */
class CatalogError extends Error {}

/**
 * Asks Open Library for JSON (null for a 404), `what` for in the log. A
 * connection that fails or a 5xx is tried once more, half a second later: they
 * are mostly over by then. Not a 429 (it asks for fewer requests) nor no answer
 * within the timeout, which both tries share.
 */
async function askCatalog(what: string, url: string): Promise<unknown> {
  const signal = AbortSignal.timeout(timeoutMs);
  const started = Date.now();
  const failed = (why: string) =>
    new CatalogError(`Open Library, ${what}: ${why} after ${((Date.now() - started) / 1000).toFixed(1)} s`);
  for (let last = false; ; last = true) {
    let why: string;
    try {
      const response = await fetch(url, { headers, signal });
      if (response.status === 404) return null;
      if (response.ok) return await response.json();
      why = `answered ${response.status}`;
      if (response.status < 500) throw failed(why);
    } catch (error) {
      if (error instanceof CatalogError) throw error;
      if (signal.aborted) throw failed("no answer");
      if (error instanceof SyntaxError) throw failed("an answer that isn't JSON");
      const { code } = ((error as Error).cause ?? {}) as { code?: string };
      why = `couldn't be reached (${code ?? (error as Error).name})`;
    }
    if (last) throw failed(`${why}, twice,`);
    await new Promise((resolve) => setTimeout(resolve, retryAfterMs));
  }
}

/** Logs why the catalogue failed, in a line. */
export function logCatalogFailure(error: unknown) {
  console.error(
    error instanceof CatalogError
      ? error.message
      : `Open Library: an answer of another shape (${(error as Error).name})`,
  );
}

/** Open Library's books for a search; Discover's lists (`list`) are kept longer, and shown while they load again. */
export function fetchCatalogBooks(params: URLSearchParams, { list = false } = {}): Promise<CatalogBook[]> {
  return remember(
    `openlibrary/search?${params}`,
    list ? bookListTtlMs : searchTtlMs,
    async () =>
      parseCatalogBooks(
        await askCatalog(list ? "a Discover list" : "a search", `https://openlibrary.org/search.json?${params}`),
      ),
    list ? keepMs : searchTtlMs,
  );
}

// A work's own record (openlibrary.org/works/OL…W.json): its description, which
// is a string or { value }, and its subjects. A merged work is a redirect to the
// one it became.
const workResponse = z.object({
  type: z.object({ key: z.string() }).optional().catch(undefined),
  location: z.string().optional().catch(undefined),
  title: z.string().optional().catch(undefined),
  description: z
    .union([z.string(), z.object({ value: z.string() })])
    .optional()
    .catch(undefined),
  covers: z.array(z.number()).optional().catch([]),
  subjects: z.array(z.string()).optional().catch([]),
});

/** The most of a description that is read: anyone can write one on Open Library, of any length. */
const descriptionMax = 20_000;

/**
 * A description as plain text: Open Library's are often Markdown, with links,
 * and a "----------" line before their sources or what an edition contains.
 */
export function cleanDescription(text: string): string {
  const lines = text.slice(0, descriptionMax).replace(/\r\n?/g, "\n").split("\n");
  const rule = lines.findIndex((line, i) => i > 0 && /^-{3,}$/.test(line.trim()));
  return lines
    .slice(0, rule < 0 ? undefined : rule)
    .filter((line) => !/^\[\d+\]:\s*\S/.test(line.trim()))
    .join("\n")
    .replace(/\[([^[\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[([^[\]]+)\]\[\d+\]/g, "$1")
    .replace(/\(\s*\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 4000);
}

// Subjects that say what a book is ("Science fiction"), not where it's listed:
// awards, bestseller lists, library tags and the like are left out.
const notAGenre = /award|times|bestseller|reviewed|large type|accessible|daisy|library|lending|nyt|manual for/i;

/** Up to three of a work's subjects, short and plain, once each: "Fiction · Science fiction". */
export function pickSubjects(subjects: readonly string[]): string[] {
  const picked: string[] = [];
  const seen = new Set<string>();
  for (const subject of subjects) {
    const text = subject.trim();
    const key = text.toLowerCase().replace(/[-\s]+/g, " ");
    if (!text || text.length > 24 || /[:=(),/]/.test(text) || notAGenre.test(text) || seen.has(key)) continue;
    seen.add(key);
    picked.push(text[0].toUpperCase() + text.slice(1));
    if (picked.length === 3) break;
  }
  return picked;
}

/**
 * A catalogue book's page: its work's record (followed once if it was merged
 * into another) for the description and subjects, and its search entry for
 * the authors' names, the cover, the page count and the year. Null for a work
 * Open Library doesn't have. Its catalogId stays the one asked for, the one on
 * the user's shelves. Kept for a day, then shown while it loads again.
 */
export function fetchCatalogWork(catalogId: string): Promise<CatalogBookDetail | null> {
  return remember(`openlibrary/work/${catalogId}`, workTtlMs, () => loadCatalogWork(catalogId), keepMs);
}

async function loadCatalogWork(catalogId: string): Promise<CatalogBookDetail | null> {
  let id = catalogId;
  const getJson = (url: string) => askCatalog("a book's page", url);
  let work = workResponse.safeParse(await getJson(`https://openlibrary.org/works/${id}.json`));
  const moved = work.success && work.data.type?.key === "/type/redirect" ? work.data.location : undefined;
  if (moved && /^\/works\/OL\d+W$/.test(moved)) {
    id = moved.slice("/works/".length);
    work = workResponse.safeParse(await getJson(`https://openlibrary.org/works/${id}.json`));
  }
  if (!work.success || !work.data.title?.trim()) return null;
  const params = new URLSearchParams({
    q: `key:/works/${id}`,
    limit: "1",
    fields: "key,title,author_name,cover_i,number_of_pages_median,first_publish_year,subject",
  });
  const searched = catalogResponse.safeParse(await getJson(`https://openlibrary.org/search.json?${params}`));
  const found = searched.success ? searched.data.docs[0] : undefined;
  const { description, covers = [], subjects = [] } = work.data;
  return {
    catalogId,
    title: work.data.title.trim().slice(0, 300),
    author: (found?.author_name ?? []).join(", ").slice(0, 500),
    coverId:
      found?.cover_i ?? covers.find((cover) => Number.isInteger(cover) && cover > 0 && cover <= 2147483647) ?? null,
    totalPages: found?.number_of_pages_median ?? null,
    year: found?.first_publish_year ?? null,
    description: description ? cleanDescription(typeof description === "string" ? description : description.value) : "",
    subjects: pickSubjects(subjects.length ? subjects : (found?.subject ?? [])),
  };
}
