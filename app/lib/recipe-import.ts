import "server-only";
import { HttpError } from "./http";
import { readRecipePage } from "./recipe-page";
import type { ImportedRecipe } from "./recipe-types";
import { safeFetch, SafeFetchError } from "./safe-fetch";

/** Pages are a few hundred KB; some carry a few MB of scripts. */
const pageMaxBytes = 4 * 1024 * 1024;

/** The page's text, in the encoding it says it is in: older sites aren't all in UTF-8. */
function decode(body: Buffer, contentType = ""): string {
  const said =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(body.subarray(0, 4096).toString("latin1"))?.[1];
  try {
    return new TextDecoder(said ?? "utf-8").decode(body);
  } catch {
    return body.toString("utf8");
  }
}

/** Reads the recipe on a web page (lib/safe-fetch.ts says which may be fetched), with `url` as its source link. */
export async function importRecipe(url: string): Promise<ImportedRecipe> {
  // An old http link: the same page over https, or none.
  const page = await safeFetch(url.replace(/^http:/, "https:"), {
    maxBytes: pageMaxBytes,
    accept: "text/html,application/xhtml+xml",
    headers: { "Accept-Language": "en,pt;q=0.8" },
  }).catch((error: unknown) => {
    throw error instanceof SafeFetchError ? new HttpError(error.message, 422) : error;
  });
  if (page.status === 404 || page.status === 410)
    throw new HttpError("There is no page at that link. Check it, and try again.", 422);
  if (page.status !== 200)
    throw new HttpError("That site didn't let the recipe be read. Copy it in by hand instead.", 422);
  const recipe = readRecipePage(decode(page.body, page.headers["content-type"]));
  if (!recipe)
    throw new HttpError("No recipe that can be read was found on that page. Copy it in by hand instead.", 422);
  return { ...recipe, sourceUrl: url };
}
