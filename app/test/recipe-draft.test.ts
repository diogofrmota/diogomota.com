import { expect, test } from "vitest";
import { changedFields, fieldsOf, readFields, restoreDraft, wasOf, type RecipeDraftFields } from "@/lib/recipe-draft";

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
