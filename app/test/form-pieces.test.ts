import { beforeEach, describe, expect, test, vi } from "vitest";
import { dropDraft, keepDraft, overNow, readDraft } from "../lib/form-draft";
import { hasLink, linkParts, safeLink } from "../lib/linkify";

describe("links in a text", () => {
  const links = (text: string) => linkParts(text).flatMap((part) => part.href ?? []);

  test("http, https and www, without what ends the sentence", () => {
    expect(linkParts("See https://a.pt/x?y=1, or (www.b.com/c_(d)).")).toEqual([
      { text: "See " },
      { text: "https://a.pt/x?y=1", href: "https://a.pt/x?y=1" },
      { text: ", or (" },
      { text: "www.b.com/c_(d)", href: "https://www.b.com/c_(d)" },
      { text: ")." },
    ]);
    expect(links("https://a.pt\nhttp://b.pt")).toEqual(["https://a.pt/", "http://b.pt/"]);
    expect(linkParts("Buy milk")).toEqual([{ text: "Buy milk" }]);
    expect(linkParts("")).toEqual([]);
  });

  test("a link with thousands of brackets after it doesn't hold the page up", () => {
    const started = performance.now();
    expect(links(`https://a.pt/${")".repeat(100_000)}`)).toEqual(["https://a.pt/"]);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  test("nothing a browser would run, nor an address that hides where it goes", () => {
    expect(hasLink("javascript:alert(1) data:text/html,x file:///etc/passwd me@www.a.pt")).toBe(false);
    expect(links("https://bank.pt@evil.com/ https:// www.")).toEqual([]);
    for (const text of [
      "javascript:alert(1)",
      "JavaScript://a.pt/%0aalert(1)",
      "mailto:a@b.pt",
      "ftp://a.pt",
      "hello",
      "",
    ])
      expect(safeLink(text), text).toBeNull();
    expect(safeLink(" a.pt/menu ")).toBe("https://a.pt/menu");
    expect(safeLink("a.pt:8080/x")).toBe("https://a.pt:8080/x");
  });
});

describe("a form's draft", () => {
  const isFields = (value: unknown): value is { title: string; note: string } =>
    typeof (value as { title?: unknown } | null)?.title === "string";
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
  });

  test("what was typed is kept for its user and its form, until it says what it did at first", () => {
    const base = { title: "", note: "" };
    keepDraft("u", "event", "new", { title: "Din", note: "" }, base);
    expect(readDraft("u", "event", "new", isFields)).toEqual({ fields: { title: "Din", note: "" }, base });
    expect(readDraft("other", "event", "new", isFields)).toBeNull();
    expect(readDraft("u", "task", "new", isFields)).toBeNull();
    keepDraft("u", "event", "new", base, base);
    expect(kept.size).toBe(0);
    kept.set("diogomota-cache:u:event-draft:new", '{"fields":1');
    expect(readDraft("u", "event", "new", isFields)).toBeNull();
    dropDraft("u", "event", "new");
    expect(kept.size).toBe(0);
  });

  test("over the thing as it is now, only what was typed is put", () => {
    const base = { title: "Dinner", note: "" };
    const draft = { fields: { title: "Dinner at 8", note: "" }, base };
    expect(overNow(draft, base)).toEqual({ fields: draft.fields, changedSince: false });
    expect(overNow(draft, { title: "Dinner", note: "Bring wine" })).toEqual({
      fields: { title: "Dinner at 8", note: "Bring wine" },
      changedSince: true,
    });
    expect(overNow(draft, { title: "Dinner at 8", note: "" })).toBeNull();
  });
});
