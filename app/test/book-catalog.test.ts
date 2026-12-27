import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  cleanDescription,
  fetchCatalogBooks,
  logCatalogFailure,
  parseCatalogBooks,
  pickSubjects,
} from "@/lib/book-catalog";

describe("Open Library catalogue", () => {
  test("accepts both work ID formats and tolerates missing or invalid optional metadata", () => {
    expect(
      parseCatalogBooks({
        docs: [
          {
            key: "/works/OL893415W",
            title: "Dune",
            author_name: ["Frank Herbert"],
            cover_i: 123,
            number_of_pages_median: 400,
          },
          { key: "OL123W", title: "Another book", cover_i: -1, number_of_pages_median: 0, author_name: null },
          { key: "/books/OL123M", title: "An edition" },
          { key: "OL124W", title: " " },
        ],
      }),
    ).toEqual([
      { catalogId: "OL893415W", title: "Dune", author: "Frank Herbert", coverId: 123, totalPages: 400 },
      { catalogId: "OL123W", title: "Another book", author: "", coverId: null, totalPages: null },
    ]);
  });

  test("rejects an upstream error body instead of presenting an empty catalogue", () => {
    expect(() => parseCatalogBooks({ error: "Unavailable" })).toThrow();
  });

  test("a description is plain text: no Markdown links, sources or what an edition contains", () => {
    expect(
      cleanDescription(
        "Set on [Arrakis](https://example.com/arrakis), Dune [follows][1] Paul.\r\n\r\n\r\nA classic.\n\n----------\nContains:\n- [Dune](/works/OL1W)\n\n[1]: https://example.com",
      ),
    ).toBe("Set on Arrakis, Dune follows Paul.\n\nA classic.");
    expect(cleanDescription("  Just text.  ")).toBe("Just text.");
    expect(cleanDescription("x".repeat(5000))).toHaveLength(4000);
    expect(cleanDescription("[Dune](https://example.com/Dune_1965) (  ) and on")).toBe("Dune  and on");
    expect(cleanDescription("----------\nA line first is no end")).toContain("A line first");
  });

  // Anyone can write one on Open Library, and the app answers nobody while it reads it: these took minutes.
  test("a description made to take for ever is read in a moment", () => {
    const start = performance.now();
    for (const text of ["\n", "[", "[a](", " \n", "( ", "[a][1"]) cleanDescription(text.repeat(200_000));
    expect(performance.now() - start).toBeLessThan(2000);
  });

  test("subjects: up to three short, plain ones, once each, not lists or awards", () => {
    expect(
      pickSubjects([
        "Dune (Imaginary place)",
        "Fiction",
        "Fiction, science fiction, general",
        "New York Times reviewed",
        "Science fiction",
        "Science-fiction",
        "nyt:mass-market-monthly=2021-11-07",
        "award:hugo_award=1966",
        "Hugo Award Winner",
        "american literature",
        "Ecology",
      ]),
    ).toEqual(["Fiction", "Science fiction", "American literature"]);
    expect(pickSubjects([])).toEqual([]);
  });
});

describe("Open Library failing", () => {
  const books = { docs: [{ key: "/works/OL893415W", title: "Dune" }] };
  const fetched = vi.fn<typeof fetch>();
  let n = 0;
  // Each search a new one: answers are kept.
  const search = () => fetchCatalogBooks(new URLSearchParams({ q: `secret search ${++n}` }));
  const unreachable = () => Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
  beforeEach(() => vi.stubGlobal("fetch", fetched.mockReset()));
  afterEach(() => vi.unstubAllGlobals());

  test("a 5xx or a failed connection is tried once more", async () => {
    fetched.mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(Response.json(books));
    expect(await search()).toHaveLength(1);
    fetched.mockRejectedValueOnce(unreachable()).mockResolvedValueOnce(Response.json(books));
    expect(await search()).toHaveLength(1);
    expect(fetched).toHaveBeenCalledTimes(4);
  });

  test("not a 429; and what failed is logged in a line, without the search", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fetched.mockImplementation(async () => new Response("", { status: 429 }));
    await search().catch(logCatalogFailure);
    expect(fetched).toHaveBeenCalledTimes(1);
    fetched.mockRejectedValue(unreachable());
    await search().catch(logCatalogFailure);
    expect(fetched).toHaveBeenCalledTimes(3);
    fetched.mockResolvedValue(Response.json({ error: "secret search" }));
    await search().catch(logCatalogFailure);
    const lines = log.mock.calls.map((call) => String(call));
    expect(lines).toEqual([
      expect.stringMatching(/^Open Library, a search: answered 429 after [\d.]+ s$/),
      expect.stringMatching(/^Open Library, a search: couldn't be reached \(ECONNRESET\), twice, after [\d.]+ s$/),
      expect.stringMatching(/^Open Library: an answer of another shape/),
    ]);
    expect(lines.join()).not.toContain("secret");
    log.mockRestore();
  });
});
