import { describe, expect, it, test } from "vitest";
import { conflictText, mergeLines, mergeRecipe } from "@/lib/recipe-merge";
import type { RecipeChange, RecipeFields } from "@/lib/recipe-types";

describe("two changes to the same lines", () => {
  const was = ["200 g flour", "2 eggs", "300 ml milk"];
  it.each([
    [
      "one each, apart",
      ["250 g flour", "2 eggs", "300 ml milk"],
      ["200 g flour", "2 eggs", "1 l milk"],
      ["250 g flour", "2 eggs", "1 l milk"],
    ],
    ["both add at the end", [...was, "Salt"], [...was, "Sugar"], [...was, "Salt", "Sugar"]],
    ["both add the same", [...was, "Salt"], [...was, "Salt"], [...was, "Salt"]],
    [
      "one takes off, the other adds",
      ["200 g flour", "300 ml milk"],
      [...was, "Sugar"],
      ["200 g flour", "300 ml milk", "Sugar"],
    ],
    ["one empties, the other leaves alone", [], was, []],
  ])("%s", (_what, theirs, mine, merged) => {
    expect(mergeLines(was, theirs, mine)).toEqual(merged);
    // Sent again, its answer lost: nothing more to do.
    expect(mergeLines(was, merged, mine)).toEqual(merged);
  });

  it("the same line, changed two ways, is for a person to settle", () => {
    expect(mergeLines(was, ["250 g flour", ...was.slice(1)], ["300 g flour", ...was.slice(1)])).toBeNull();
    expect(mergeLines(was, was.slice(1), ["300 g flour", ...was.slice(1)])).toBeNull();
  });
});

describe("a change to a recipe that has changed since", () => {
  const now: RecipeFields = {
    title: "Soup",
    servings: 4,
    ingredients: ["1 onion", "Salt"],
    steps: [],
    notes: "Good.",
    sourceUrl: null,
    tags: ["Dinner"],
  };
  const merge = (was: RecipeChange, change: RecipeChange) => mergeRecipe(now, was, change);

  test("fields nobody else touched are set; one from before `was` is too", () => {
    expect(merge({ title: "Soup" }, { title: "Stew" })).toEqual({ fields: { title: "Stew" }, conflicts: [] });
    expect(merge({}, { title: "Stew", ingredients: [] })).toEqual({
      fields: { title: "Stew", ingredients: [] },
      conflicts: [],
    });
  });

  test("ingredients and tags are put together", () => {
    expect(
      merge(
        { ingredients: ["1 onion"], tags: ["Dinner", "Old"] },
        { ingredients: ["1 onion", "Pepper"], tags: ["Dinner", "Old", "Quick"] },
      ),
    ).toEqual({ fields: { ingredients: ["1 onion", "Salt", "Pepper"], tags: ["Dinner", "Quick"] }, conflicts: [] });
  });

  test("two titles are a conflict, unless they are the same", () => {
    expect(merge({ title: "Broth" }, { title: "Stew" }).conflicts).toEqual(["title"]);
    expect(merge({ title: "Broth" }, { title: "Soup" })).toEqual({ fields: { title: "Soup" }, conflicts: [] });
    expect(merge({ sourceUrl: "https://a.example/" }, { sourceUrl: "https://b.example/" }).conflicts).toEqual([
      "sourceUrl",
    ]);
  });

  test("amounts written for other servings aren't mixed", () => {
    expect(
      merge({ servings: 2, ingredients: ["1 onion", "Salt"] }, { ingredients: ["1 onion", "Salt", "1 egg"] }).conflicts,
    ).toEqual(["ingredients"]);
    expect(merge({ servings: 4, ingredients: ["2 onions"] }, { servings: 8 }).conflicts).toEqual(["servings"]);
  });

  test("it says what", () =>
    expect(conflictText(["ingredients", "steps"])).toBe("Someone else has changed the ingredients and method too."));
});
