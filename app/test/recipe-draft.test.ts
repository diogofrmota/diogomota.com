import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  baseUnder,
  changedFields,
  dropDraft,
  fieldsOf,
  keepDraft,
  readDraft,
  readFields,
  restoreDraft,
  returnDraft,
  wasOf,
  type RecipeDraftFields,
} from "@/lib/recipe-draft";
import type { Recipe } from "@/lib/recipe-types";

const base: RecipeDraftFields = {
  title: "Soup",
  servings: "4",
  ingredients: "1 onion",
  steps: "",
  source: "",
  notes: "",
  tags: ["quick"],
  tagText: "",
};

test("a draft comes back over the recipe as it was", () => {
  const fields = { ...base, notes: "Add lemon", tags: ["quick", "dinner"] };
  expect(restoreDraft({ fields, base }, base)).toEqual({ fields, changedSince: false, conflicts: [] });
});

test("only what was changed in it goes over a recipe changed since, which it says", () => {
  const current = { ...base, title: "Onion soup", ingredients: "2 onions" };
  expect(restoreDraft({ fields: { ...base, notes: "Add lemon" }, base }, current)).toEqual({
    fields: { ...current, notes: "Add lemon" },
    changedSince: true,
    conflicts: [],
  });
});

test("nothing to bring back when the recipe has it already, or nothing was changed", () => {
  const fields = { ...base, notes: "Add lemon" };
  expect(restoreDraft({ fields, base }, fields)).toBeNull();
  expect(restoreDraft({ fields: base, base }, { ...base, title: "Onion soup" })).toBeNull();
});

test("Save changes only the fields that were changed since the form opened", () => {
  expect(changedFields({ ...base, notes: "Add lemon ", tagText: "dinner" }, base)).toEqual({
    notes: "Add lemon",
    tags: ["quick", "dinner"],
  });
  // Nothing to save in what reads the same.
  expect(changedFields({ ...base, ingredients: "- 1 onion\n\n" }, base)).toEqual({});
  expect(readFields({ ...base, source: "example.com/soup" }).sourceUrl).toBe("https://example.com/soup");
});

test("the same field changed on both sides is put together, or else says so and keeps what was typed", () => {
  const typed = { ...base, ingredients: "1 onion\nSalt" };
  expect(restoreDraft({ fields: typed, base }, { ...base, ingredients: "1 onion\nPepper" })).toEqual({
    fields: { ...base, ingredients: "1 onion\nPepper\nSalt" },
    changedSince: true,
    conflicts: [],
  });
  expect(
    restoreDraft({ fields: { ...base, ingredients: "3 onions" }, base }, { ...base, ingredients: "2 onions" }),
  ).toEqual({
    fields: { ...base, ingredients: "3 onions" },
    changedSince: true,
    conflicts: ["ingredients"],
  });
});

test("a change goes with what its fields were, and what the amounts were for", () => {
  const before = readFields(base);
  expect(wasOf({ notes: "x" }, before)).toEqual({ notes: "" });
  expect(wasOf({ ingredients: [] }, before)).toEqual({ servings: 4, ingredients: ["1 onion"] });
});

test("a new recipe's servings are asked for, not guessed", () => {
  expect(fieldsOf().servings).toBe("");
});

describe("changes the server refused", () => {
  const [user, id] = ["ana", "soup"];
  const recipe: Recipe = {
    id,
    title: "Soup",
    servings: 4,
    ingredients: ["1 onion"],
    steps: [],
    notes: "",
    sourceUrl: null,
    tags: [],
    photos: [],
    createdAt: "",
    updatedAt: "",
  };
  /** As the other person left it: what was refused was typed over another text. */
  const theirs = { ...recipe, notes: "Theirs" };
  const refuse = (was: string, notes: string) => returnDraft(user, id, { notes }, theirs, { notes: was });
  const opened = () => readDraft(user, id, fieldsOf(theirs));

  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
  });
  afterEach(() => {
    dropDraft(user, id);
    vi.unstubAllGlobals();
  });

  test("of two, one typed over the other, Edit opens with the last", () => {
    expect(refuse("", "First")).toBe(true);
    expect(refuse("First", "First and second")).toBe(true);
    expect(opened()).toMatchObject({ fields: { notes: "First and second" }, conflicts: ["notes"] });
    // Over what the recipe said before either.
    expect(JSON.parse(localStorage.getItem("diogomota-cache:ana:recipe-draft:soup")!).base.notes).toBe("");
  });

  test("of two in different parts, with both", () => {
    returnDraft(user, id, { notes: "First" }, theirs, { notes: "" });
    returnDraft(user, id, { title: "Onion soup" }, theirs, { title: "Soup" });
    expect(opened()).toMatchObject({ fields: { notes: "First", title: "Onion soup" } });
  });

  test("what was typed since, over both of them, stays, over what the recipe said", () => {
    const over = (notes: string) => fieldsOf({ ...recipe, notes });
    keepDraft(user, id, over("Third "), over("Second"));
    refuse("", "First");
    expect(refuse("First", "Second")).toBe(true);
    expect(opened()).toMatchObject({ fields: { notes: "Third " }, conflicts: ["notes"] });
    // And a form still open finds what it was typed over.
    expect(baseUnder(user, id, over("Second")).notes).toBe("");
  });

  test("another text isn't written over, and it says so", () => {
    keepDraft(user, id, fieldsOf({ ...recipe, notes: "Another" }), fieldsOf(recipe));
    expect(refuse("Old", "Mine")).toBe(false);
    expect(opened()?.fields.notes).toBe("Another");
  });

  test("a new recipe waits for the one that is half typed", () => {
    keepDraft(user, undefined, fieldsOf({ title: "Half typed" }), fieldsOf());
    expect(returnDraft(user, undefined, { ...recipe, title: "Refused" })).toBe(false);
    expect(returnDraft(user, undefined, { ...recipe, title: "Refused too" })).toBe(false);
    expect(readDraft(user, undefined, fieldsOf())?.fields.title).toBe("Half typed");
    dropDraft(user);
    expect(readDraft(user, undefined, fieldsOf())?.fields.title).toBe("Refused");
    dropDraft(user);
    expect(readDraft(user, undefined, fieldsOf())?.fields.title).toBe("Refused too");
    dropDraft(user);
    expect(readDraft(user, undefined, fieldsOf())).toBeNull();
  });
});
