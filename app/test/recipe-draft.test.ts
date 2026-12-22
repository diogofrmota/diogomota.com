import { expect, test } from "vitest";
import { restoreDraft, type RecipeDraftFields } from "@/lib/recipe-draft";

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
