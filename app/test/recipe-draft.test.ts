import { expect, test } from "vitest";
import { changedFields, readFields, restoreDraft, type RecipeDraftFields } from "@/lib/recipe-draft";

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
  expect(restoreDraft({ fields, base }, base)).toEqual({ fields, changedSince: false });
});

test("only what was changed in it goes over a recipe changed since, which it says", () => {
  const current = { ...base, title: "Onion soup", ingredients: "2 onions" };
  expect(restoreDraft({ fields: { ...base, notes: "Add lemon" }, base }, current)).toEqual({
    fields: { ...current, notes: "Add lemon" },
    changedSince: true,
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
