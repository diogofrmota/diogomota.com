import { describe, expect, test } from "vitest";
import { byText, inOrderOf, movesBook, movesTitle, sortedLibrary } from "@/lib/library-tools";
import type { LibraryChange } from "@/lib/show-types";

describe("the order of a library", () => {
  test("titles are sorted as people do: whatever the case and accents, 2 before 10", () => {
    expect(["Zorba", "élan", "Volume 10", "Volume 2", "Emma"].sort(byText)).toEqual([
      "élan",
      "Emma",
      "Volume 2",
      "Volume 10",
      "Zorba",
    ]);
  });
  test("what is in progress stays by its latest change, and first, however the rest is sorted", () => {
    const items = ["reading:Zorba", "Walden", "reading:Dune", "Emma"];
    const sorted = sortedLibrary(
      items,
      (item) => item.startsWith("reading:"),
      (rest) => [...rest].sort(byText),
    );
    expect(sorted).toEqual(["reading:Zorba", "reading:Dune", "Emma", "Walden"]);
  });
  test("a show being watched is moved by an episode or another status, not by what is thought of it", () => {
    expect(movesTitle("watching", { currentSeason: 1 })).toBe(true);
    // Back to before the first episode.
    expect(movesTitle("watching", { currentSeason: null })).toBe(true);
    expect(movesTitle("watching", { status: "stopped" })).toBe(true);
    const opinions: LibraryChange[] = [{ thumb: 1 }, { isFavourite: true }, { hidden: true }];
    for (const change of opinions) expect(movesTitle("watching", change)).toBe(false);
    // Of the others, anything is their last change.
    expect(movesTitle("planned", { status: "watching" })).toBe(true);
    expect(movesTitle("completed", opinions[0])).toBe(true);
  });
  test("a book being read is moved by its pages, its percentage or another shelf, not by its details", () => {
    const book = {
      title: "Dune",
      totalPages: 400,
      pagesRead: 120,
      percentRead: null,
      shelf: "currently-reading",
    } as const;
    expect(movesBook(book, { ...book, pagesRead: 121 })).toBe(true);
    expect(movesBook(book, { ...book, percentRead: 30 })).toBe(true);
    expect(movesBook(book, { ...book, shelf: "stopped" })).toBe(true);
    const longer = { ...book, title: "Dune Messiah", totalPages: 500 };
    expect(movesBook(book, longer)).toBe(false);
    // A copy this browser kept from before percentages.
    expect(movesBook({ ...book, percentRead: undefined }, book)).toBe(false);
    const planned = { ...book, pagesRead: 0, shelf: "want-to-read" } as const;
    expect(movesBook(planned, { ...planned, shelf: "currently-reading" })).toBe(true);
    const corrected = { ...planned, totalPages: 500 };
    expect(movesBook(planned, corrected)).toBe(true);
  });
  test("titles and books together, in the order the server says; what it didn't say goes last", () => {
    const items = [{ key: "tv:1" }, { key: "tv:2" }, { key: "book" }, { key: "new" }];
    expect(inOrderOf(["tv:2", "book", "gone", "tv:1"], items, ({ key }) => key).map(({ key }) => key)).toEqual([
      "tv:2",
      "book",
      "tv:1",
      "new",
    ]);
  });
});
