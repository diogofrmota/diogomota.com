import { describe, expect, test } from "vitest";
import {
  finishDate,
  moveToShelf,
  normalizeProgress,
  pagesText,
  progressPercent,
  shareRead,
  titleFromSearch,
  type Shelf,
} from "@/lib/book-types";
import { byText, matchesSearch } from "@/lib/library-tools";
import { bookInput } from "@/lib/schemas";

describe("reading progress", () => {
  const book = bookInput.parse({ title: "Dune", totalPages: 400, pagesRead: 120, shelf: "currently-reading" });
  test("tracks known and unknown page counts", () => {
    expect(progressPercent(book)).toBe(30);
    expect(progressPercent({ ...book, totalPages: null })).toBeNull();
    expect(progressPercent({ ...book, totalPages: null, shelf: "finished" })).toBe(100);
  });
  test("shelf changes reset or complete progress, and the last page finishes the book", () => {
    expect(normalizeProgress({ ...book, shelf: "want-to-read" }).pagesRead).toBe(0);
    expect(normalizeProgress({ ...book, shelf: "finished" }).pagesRead).toBe(400);
    expect(normalizeProgress({ ...book, pagesRead: 400 }).shelf).toBe("finished");
    expect(normalizeProgress({ ...book, totalPages: null, pagesRead: 400 }).shelf).toBe("currently-reading");
  });
  test("a finished book goes back to Reading, at the page it was on or the start, on the screen and the server", () => {
    const finished = normalizeProgress({ ...book, shelf: "finished" });
    const moved = (shelf: Shelf, pageBefore?: number, from = finished) =>
      normalizeProgress({
        ...from,
        ...moveToShelf(from, shelf, pageBefore === undefined ? undefined : { pagesRead: pageBefore }),
      });
    expect(moved("currently-reading", 120)).toEqual(book);
    expect(moved("currently-reading")).toMatchObject({ shelf: "currently-reading", pagesRead: 0 });
    expect(moved("want-to-read", 120)).toMatchObject({ shelf: "want-to-read", pagesRead: 0 });
    // The server does it again to what it is sent: the same.
    expect(normalizeProgress(moved("currently-reading"))).toEqual(moved("currently-reading"));
    // Without a page count, the pages read stay as they were.
    expect(moved("currently-reading", 5, { ...finished, totalPages: null, pagesRead: 120 }).pagesRead).toBe(120);
  });
  test("by percentage: with or without a page count, 100% finishes it, and the page stays while it is the same percentage", () => {
    const audio = { ...book, totalPages: null, pagesRead: 0, percentRead: 38 };
    expect([progressPercent(audio), shareRead(audio), pagesText(audio)]).toEqual([38, 0.38, "38% read"]);
    expect(normalizeProgress({ ...audio, percentRead: 100 })).toMatchObject({ shelf: "finished", percentRead: 100 });
    expect(normalizeProgress({ ...audio, shelf: "want-to-read" }).percentRead).toBe(0);
    // 121 of 400 is 30% too: that page isn't moved to 120.
    expect(normalizeProgress({ ...book, pagesRead: 121, percentRead: 30 }).pagesRead).toBe(121);
    const almost = normalizeProgress({ ...book, totalPages: 40, percentRead: 99 });
    expect(almost).toMatchObject({ shelf: "currently-reading", pagesRead: 39, percentRead: 99 });
    expect(normalizeProgress(almost)).toEqual(almost);
    // A corrected page count: the same percentage of it.
    expect(normalizeProgress({ ...book, totalPages: 1000, percentRead: 30 }).pagesRead).toBe(300);
    // Finished by a stray tap, and back.
    const finished = normalizeProgress({ ...audio, shelf: "finished" });
    const back = moveToShelf(finished, "currently-reading", { pagesRead: 0, percentRead: 38 });
    expect(normalizeProgress({ ...finished, ...back })).toEqual(audio);
    // By pages, it is only 100% on the last one.
    expect(progressPercent({ ...book, pagesRead: 399 })).toBe(99);
  });
  test("Stopped keeps the page; a finish date is the day it moved to Finished, and never made up", () => {
    expect(normalizeProgress({ ...book, ...moveToShelf(book, "stopped") })).toMatchObject({ pagesRead: 120 });
    const finished = normalizeProgress({ ...book, shelf: "finished" });
    expect(normalizeProgress({ ...finished, ...moveToShelf(finished, "stopped") })).toMatchObject({ pagesRead: 0 });
    const today = "2026-12-23";
    expect(finishDate(book, "finished", today)).toBe(today);
    expect(finishDate({ shelf: "finished" }, "finished", today)).toBeNull();
    expect(finishDate({ shelf: "finished", finishedOn: "2026-01-02" }, "finished", today)).toBe("2026-01-02");
    expect(finishDate({ shelf: "finished", finishedOn: "2026-01-02" }, "stopped", today)).toBeNull();
    expect(normalizeProgress({ ...book, finishedOn: today }).finishedOn).toBeNull();
  });
  test("a library is searched by every word, without accents or case, and sorted as people do", () => {
    expect(matchesSearch("couto terra", "Terra Sonâmbula", "Mia Couto")).toBe(true);
    expect(matchesSearch("SONAMBULA", "Terra Sonâmbula")).toBe(true);
    expect(matchesSearch("terra dune", "Terra Sonâmbula", "Mia Couto")).toBe(false);
    expect(matchesSearch("", "Dune")).toBe(true);
    expect(["Zorba", "élan", "Volume 10", "Volume 2", "Emma"].sort(byText)).toEqual([
      "élan",
      "Emma",
      "Volume 2",
      "Volume 10",
      "Zorba",
    ]);
  });
  test("Add a book yourself starts with the title searched for, not an ISBN", () => {
    expect(titleFromSearch("Terra Sonâmbula")).toBe("Terra Sonâmbula");
    expect(titleFromSearch("1984")).toBe("1984");
    for (const isbn of ["9780141036144", "978-0-14-103614-4", "0-14-103614-x"]) expect(titleFromSearch(isbn)).toBe("");
  });
  test("how far, for a cover's line and a card's words", () => {
    expect(shareRead(book)).toBe(0.3);
    expect(shareRead({ ...book, totalPages: null })).toBe(0);
    expect(shareRead({ ...book, totalPages: null, shelf: "finished" })).toBe(1);
    expect(pagesText(book)).toBe("120 of 400 pages · 30%");
    expect(pagesText({ ...book, totalPages: null })).toBe("120 pages read");
    expect(pagesText({ ...book, totalPages: null, pagesRead: 1 })).toBe("1 page read");
  });
  test("rejects impossible progress and invalid catalogue data", () => {
    for (const change of [
      { pagesRead: -1 },
      { pagesRead: 401 },
      { pagesRead: 1.5 },
      { totalPages: 0 },
      { title: " " },
      { catalogId: "https://example.com" },
      { shelf: "other" },
      { percentRead: 101 },
      { percentRead: 1.5 },
      { finishedOn: "2026-02-31" },
    ])
      expect(bookInput.safeParse({ ...book, ...change }).success).toBe(false);
  });
});
