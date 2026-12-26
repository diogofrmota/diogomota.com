import { describe, expect, test } from "vitest";
import {
  allTags,
  formatAmount,
  hasTag,
  goesIn,
  ingredientsOf,
  isHeading,
  matchesSearch,
  normalizeSourceUrl,
  normalizeTags,
  scaleIngredient,
  sortRecipes,
  sourceHost,
  splitRecipe,
  stepsOf,
  tagsByUse,
  type Recipe,
} from "@/lib/recipe-types";
import { recipeCreate, recipePatch } from "@/lib/schemas";

const recipe = (fields: Partial<Recipe>): Recipe => ({
  id: "00000000-0000-4000-8000-000000000001",
  title: "Pancakes",
  servings: 4,
  ingredients: [],
  steps: [],
  notes: "",
  sourceUrl: null,
  tags: [],
  photos: [],
  createdAt: "2026-11-16T10:00:00.000Z",
  updatedAt: "2026-11-16T10:00:00.000Z",
  ...fields,
});

describe("scaling an ingredient", () => {
  test("its first amount is multiplied, written as it was", () => {
    expect(scaleIngredient("200 g flour", 2)).toBe("400 g flour");
    expect(scaleIngredient("200g flour", 1.5)).toBe("300g flour");
    expect(scaleIngredient("3 eggs", 0.5)).toBe("1½ eggs");
    expect(scaleIngredient("1/2 cup milk", 2)).toBe("1 cup milk");
    expect(scaleIngredient("1 1/2 cups sugar", 2)).toBe("3 cups sugar");
    expect(scaleIngredient("½ tsp salt", 3)).toBe("1½ tsp salt");
    expect(scaleIngredient("1½ tbsp oil", 2)).toBe("3 tbsp oil");
    expect(scaleIngredient("1.5 kg potatoes", 1.5)).toBe("2.25 kg potatoes");
    // A decimal comma stays a comma.
    expect(scaleIngredient("0,75 l water", 2)).toBe("1,5 l water");
    expect(scaleIngredient("1,000 ml stock", 0.5)).toBe("500 ml stock");
  });

  test("both ends of a range in Portuguese too", () => {
    expect(scaleIngredient("1 a 2 dentes de alho", 2)).toBe("2 a 4 dentes de alho");
    expect(scaleIngredient("1 ou 2 cebolas", 2)).toBe("2 ou 4 cebolas");
    expect(scaleIngredient("200 g até 250 g de farinha", 2)).toBe("400 g até 500 g de farinha");
    expect(scaleIngredient("2 até 3 ovos", 2)).toBe("4 até 6 ovos");
    expect(scaleIngredient("1 a gosto", 2)).toBe("2 a gosto");
  });

  test("a dot or a comma before three digits is thousands of grams or millilitres, thousandths of a kilo or a litre", () => {
    expect(scaleIngredient("1.500 g de farinha", 2)).toBe("3000 g de farinha");
    expect(scaleIngredient("1.000 ml stock", 0.5)).toBe("500 ml stock");
    expect(scaleIngredient("1.250g/2.500 ml", 2)).toBe("2500g/5000 ml");
    expect(scaleIngredient("1,500 kg potatoes", 2)).toBe("3 kg potatoes");
    expect(scaleIngredient("1.250 kg potatoes", 2)).toBe("2.5 kg potatoes");
    expect(scaleIngredient("0.500 g saffron", 2)).toBe("1 g saffron");
    expect(scaleIngredient("1.000-1.500 g beef", 2)).toBe("2000-3000 g beef");
  });

  test("the rest of the amount is scaled with it", () => {
    expect(scaleIngredient("200 g - 250 g rice", 2)).toBe("400 g - 500 g rice");
    expect(scaleIngredient("1 cup plus 2 tbsp sugar", 2)).toBe("2 cup plus 4 tbsp sugar");
    expect(scaleIngredient("1 cup (240 ml) plus 2 tbsp milk", 2)).toBe("2 cup (480 ml) plus 4 tbsp milk");
    expect(scaleIngredient("1 lb 2 oz beef", 2)).toBe("2 lb 4 oz beef");
    expect(scaleIngredient("1 cup or 240 ml milk", 2)).toBe("2 cup or 480 ml milk");
    expect(scaleIngredient("2 tbsp butter and 1 egg", 2)).toBe("4 tbsp butter and 1 egg");
  });

  test("never none of it, and a few of something measured in parts aren't rounded", () => {
    expect(scaleIngredient("1/8 tsp cayenne", 1 / 8)).toBe("0.02 tsp cayenne");
    expect(scaleIngredient("6.25 kg flour", 2)).toBe("12.5 kg flour");
    expect(scaleIngredient("2 1/2 cups stock", 5)).toBe("12½ cups stock");
  });

  test("a range is scaled at both ends", () => {
    expect(scaleIngredient("2-3 cloves garlic", 2)).toBe("4-6 cloves garlic");
    expect(scaleIngredient("1 to 2 chillies", 2)).toBe("2 to 4 chillies");
  });

  test("only the first amount that isn't 0, and not a percentage or a code", () => {
    expect(scaleIngredient("2 x 400g tins tomatoes", 2)).toBe("4 x 400g tins tomatoes");
    expect(scaleIngredient("Type 00 flour, 500 g", 2)).toBe("Type 00 flour, 1000 g");
    expect(scaleIngredient("5% fat yoghurt", 2)).toBe("5% fat yoghurt");
    expect(scaleIngredient("Juice of 2 lemons", 1.5)).toBe("Juice of 3 lemons");
  });

  test("the same amount in other units is scaled with it; a tin's size and a piece's aren't", () => {
    expect(scaleIngredient("1 cup (240 ml) milk", 2)).toBe("2 cup (480 ml) milk");
    expect(scaleIngredient("225g/8oz plain flour", 2)).toBe("450g/16oz plain flour");
    expect(scaleIngredient("2 tbsp / 30 ml oil", 0.5)).toBe("1 tbsp / 15 ml oil");
    expect(scaleIngredient("2 colheres de chá (10 ml) de sal", 1.5)).toBe("3 colheres de chá (15 ml) de sal");
    expect(scaleIngredient("1 tin (400 g) tomatoes", 2)).toBe("2 tin (400 g) tomatoes");
    expect(scaleIngredient("100 g (50 g each) chocolate", 2)).toBe("200 g (50 g each) chocolate");
    expect(scaleIngredient("500g/1lb 2oz beef", 2)).toBe("1000g/2lb 4oz beef");
    expect(scaleIngredient("200 g (1 packet) biscuits", 2)).toBe("400 g (1 packet) biscuits");
  });

  test("a whole number and a fraction with a hyphen is one amount, not a range", () => {
    expect(scaleIngredient("1-1/2 cups sugar", 2)).toBe("3 cups sugar");
    expect(scaleIngredient("1-2 cups sugar", 2)).toBe("2-4 cups sugar");
  });

  test("from 10 up, whole numbers; small odd ones, a short decimal", () => {
    expect(scaleIngredient("150 g butter", 1 / 3)).toBe("50 g butter");
    expect(scaleIngredient("100 g sugar", 2 / 3)).toBe("67 g sugar");
    expect(formatAmount(0.2)).toBe("0.2");
    expect(formatAmount(2 / 3)).toBe("⅔");
    expect(formatAmount(2.25)).toBe("2¼");
    expect(formatAmount(2.25, "decimal")).toBe("2.25");
  });

  test("a heading, a line without an amount or the servings as written stay as they are", () => {
    expect(scaleIngredient("For the sauce:", 2)).toBe("For the sauce:");
    expect(scaleIngredient("Salt, to taste", 2)).toBe("Salt, to taste");
    expect(scaleIngredient("1/3 cup oats", 1)).toBe("1/3 cup oats");
  });
});

describe("reading what was typed", () => {
  test("ingredients and steps are a line each, without a pasted list's bullets and numbers", () => {
    expect(ingredientsOf("  - 200 g flour\n\n• 2 eggs \r\n▢ 300 ml  milk\n")).toEqual([
      "200 g flour",
      "2 eggs",
      "300 ml milk",
    ]);
    expect(stepsOf("1. Whisk.\n2) Rest it.\nStep 3: Fry.\n1.5 cups go in last.")).toEqual([
      "Whisk.",
      "Rest it.",
      "Fry.",
      "1.5 cups go in last.",
    ]);
    // The title of the list pasted with it isn't one of them; another heading is.
    expect(ingredientsOf("Ingredients\nFor the sauce:\n2 eggs")).toEqual(["For the sauce:", "2 eggs"]);
    expect(ingredientsOf("INGREDIENTES:\n2 ovos\nIngredients from the garden")).toEqual([
      "2 ovos",
      "Ingredients from the garden",
    ]);
    expect(stepsOf("Modo de preparação:\n1. Bata os ovos.\nPreparation is key.")).toEqual([
      "Bata os ovos.",
      "Preparation is key.",
    ]);
    expect(isHeading("For the sauce:")).toBe(true);
    expect(isHeading("2 eggs")).toBe(false);
  });

  test("a whole recipe pasted in one go is taken apart at its titles", () => {
    expect(
      splitRecipe("Arroz doce\nServe 6\n\nIngredientes\n1 l leite\n200 g arroz\n\nPreparação\n1. Coza.\n2. Sirva."),
    ).toEqual({ title: "Arroz doce", ingredients: "Serve 6\n1 l leite\n200 g arroz", steps: "1. Coza.\n2. Sirva." });
    // No line is lost: the parts over "Ingredients" are the ingredients' too.
    expect(splitRecipe("Bolo\nServes 6\nFor the dough:\n200 g flour\nIngredients\n2 eggs\nMethod\nMix")).toEqual({
      title: "Bolo",
      ingredients: "Serves 6\nFor the dough:\n200 g flour\n2 eggs",
      steps: "Mix",
    });
    expect(splitRecipe("2 eggs\nMethod:\nBoil them.")).toEqual({
      title: "",
      ingredients: "2 eggs",
      steps: "Boil them.",
    });
    // One list, or nothing under the title: as it was pasted.
    for (const text of ["2 eggs\nSalt", "Method\nBoil.", "2 eggs\nMethod", "Method\nBoil.\nIngredients\n2 eggs", ""])
      expect(splitRecipe(text), text).toBeNull();
  });

  test("tags are trimmed, without #, once each in any case", () => {
    expect(normalizeTags([" Dinner ", "#quick", "dinner", "", "Quick  and   easy"])).toEqual([
      "Dinner",
      "quick",
      "Quick and easy",
    ]);
    const recipes = [recipe({ tags: ["Dinner", "Vegan"] }), recipe({ tags: ["dinner", "Baking"] })];
    expect(allTags(recipes)).toEqual(["Baking", "Dinner", "Vegan"]);
    expect(hasTag(recipes[1], "DINNER")).toBe(true);
    // For the list: the most used first.
    expect(tagsByUse(recipes)).toEqual(["Dinner", "Baking", "Vegan"]);
  });

  test("a source link is read generously, and refused if it isn't a web link", () => {
    expect(normalizeSourceUrl("")).toBeNull();
    expect(normalizeSourceUrl("  bbcgoodfood.com/recipes/pancakes ")).toBe("https://bbcgoodfood.com/recipes/pancakes");
    expect(normalizeSourceUrl("http://example.com/a")).toBe("http://example.com/a");
    expect(normalizeSourceUrl("javascript:alert(1)")).toBeUndefined();
    expect(normalizeSourceUrl("not a link")).toBeUndefined();
    expect(sourceHost("https://www.bbcgoodfood.com/recipes/x")).toBe("bbcgoodfood.com");
  });
});

test("search finds every word in the title, tags, ingredients or notes, without accents", () => {
  const brulee = recipe({ title: "Crème brûlée", tags: ["Dessert"], ingredients: ["4 egg yolks", "500 ml cream"] });
  expect(matchesSearch(brulee, "creme")).toBe(true);
  expect(matchesSearch(brulee, "dessert yolks")).toBe(true);
  expect(matchesSearch(brulee, "dessert chocolate")).toBe(false);
  expect(matchesSearch(brulee, "   ")).toBe(true);
  expect(matchesSearch(brulee, "egg, cream")).toBe(true);
  expect(matchesSearch(brulee, "egg,potato")).toBe(false);
  // Changed, it is another recipe: found by what it says now.
  expect(matchesSearch({ ...brulee, title: "Flan" }, "flan yolks")).toBe(true);
  expect(matchesSearch({ ...brulee, title: "Flan", ingredients: [] }, "creme")).toBe(false);
});

test("the bin says how long is left, never more than it keeps", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();
  expect(goesIn(ago(0), now)).toBe("Goes in 30 days");
  // Deleted after the bin was opened, or by a server whose clock is ahead.
  expect(goesIn(ago(-0.01), now)).toBe("Goes in 30 days");
  expect(goesIn(ago(27.5), now)).toBe("Goes in 3 days");
  expect(goesIn(ago(29.5), now)).toBe("Goes today");
});

test("recipes sort by newest first, or A to Z", () => {
  const a = recipe({ id: "a", title: "Ánimo", createdAt: "2026-11-01T00:00:00.000Z" });
  const b = recipe({ id: "b", title: "Bread", createdAt: "2026-11-03T00:00:00.000Z" });
  const c = recipe({ id: "c", title: "apple pie", createdAt: "2026-11-02T00:00:00.000Z" });
  expect(sortRecipes([a, b, c], "newest").map((r) => r.id)).toEqual(["b", "c", "a"]);
  expect(sortRecipes([a, b, c], "az").map((r) => r.id)).toEqual(["a", "c", "b"]);
});

describe("the recipes API's schemas", () => {
  test("a new recipe needs a title and its servings; lines are tidied and empty ones left out", () => {
    const parsed = recipeCreate.parse({
      title: " Pancakes ",
      servings: 4,
      ingredients: [" 2 eggs ", "", "  "],
      tags: ["a", "A"],
    });
    expect(parsed).toMatchObject({
      title: "Pancakes",
      servings: 4,
      ingredients: ["2 eggs"],
      steps: [],
      notes: "",
      sourceUrl: null,
      tags: ["a"],
    });
  });

  test("how many it serves is asked for, never guessed", () => {
    expect(recipeCreate.safeParse({ title: "Pancakes" }).error?.issues[0]?.message).toBe(
      "Enter how many it serves, from 1 to 100.",
    );
  });

  test("each field's limits answer with what to fix", () => {
    const error = (input: unknown) => recipePatch.safeParse(input).error?.issues[0]?.message;
    expect(error({ servings: 0 })).toBe("Enter how many it serves, from 1 to 100.");
    expect(error({ servings: 2.5 })).toBe("Enter how many it serves, from 1 to 100.");
    expect(error({ title: "" })).toBe("Enter a title between 1 and 200 characters.");
    expect(error({ sourceUrl: "ftp://example.com" })).toBe(
      "Enter a web link, like https://example.com/recipe, or none.",
    );
    expect(error({ tags: Array.from({ length: 21 }, (_, i) => `tag ${i}`) })).toBe("A recipe can have up to 20 tags.");
    expect(error({ ingredients: ["x".repeat(301)] })).toBe("Keep each ingredient to 300 characters.");
    expect(recipePatch.parse({ sourceUrl: "example.com/r" })).toEqual({ sourceUrl: "https://example.com/r" });
    expect(recipePatch.parse({ sourceUrl: null })).toEqual({ sourceUrl: null });
  });
});
