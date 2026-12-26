import { expect, test } from "vitest";
import { changedWhileCooking, findStep, lineKeys, readCooking, recipeMark } from "@/lib/recipe-cooking";
import { shrunkSize } from "@/lib/shrink-photo";

const hour = 3_600_000;
const kept = (fields: object) => JSON.stringify({ done: ["2 eggs"], at: 1000 * hour, ...fields });

test("the servings chosen stay until the recipe is written for others; the ticks, for a day and a half", () => {
  const text = kept({ servings: 6, written: 4 });
  expect(readCooking(text, 4, 1001 * hour)).toMatchObject({ servings: 6, done: ["2 eggs"] });
  expect(readCooking(text, 4, 1100 * hour)).toMatchObject({ servings: 6, done: [] });
  expect(readCooking(text, 2, 1001 * hour).servings).toBeUndefined();
});

test("nothing kept, or nothing that can be read, is nothing done", () => {
  for (const text of [null, "", "{", "[]", '{"done":1}', kept({ at: "now" })])
    expect(readCooking(text, 4)).toEqual({ done: [], at: 0 });
  expect(readCooking(kept({ servings: 1e9, written: 4 }), 4).servings).toBeUndefined();
});

test("an ingredient keeps its tick when another is added above it, and one there twice has two", () => {
  expect(lineKeys(["Salt", "2 eggs", "Salt"])).toEqual(["Salt", "2 eggs", "Salt#2"]);
});

const cooked = { servings: 4, ingredients: ["2 eggs"], steps: ["Whisk.", "Fry.", "Serve."] };
const at = (n: number, recipe = cooked) => ({ n, text: recipe.steps[n], of: recipeMark(recipe) });

test("the step is kept as long as the ticks; one that can't be read is none", () => {
  const text = kept({ step: at(1) });
  expect(readCooking(text, 4, 1001 * hour).step).toEqual(at(1));
  expect(readCooking(text, 4, 1100 * hour).step).toBeUndefined();
  for (const step of [1, {}, { n: -1, text: "", of: "" }, { n: 1, text: 2, of: "" }, null])
    expect(readCooking(kept({ step }), 4, 1001 * hour).step).toBeUndefined();
});

test("a recipe changed while it is cooked keeps its cook on the same step", () => {
  const change = (steps: string[], ingredients = cooked.ingredients) => ({ ...cooked, steps, ingredients });
  expect(findStep(at(1), cooked.steps)).toEqual({ n: 1, changed: false });
  expect(changedWhileCooking(at(1), cooked)).toBeNull();
  // One added before it: the same words, one further on.
  const longer = change(["Heat the pan.", ...cooked.steps]);
  expect(findStep(at(1), longer.steps)).toEqual({ n: 2, changed: false });
  expect(changedWhileCooking(at(1), longer)).toBe("The method has been changed. You are still on the same step.");
  // The step itself: the same place, to read again.
  const other = change(["Whisk.", "Fry gently.", "Serve."], ["3 eggs"]);
  expect(findStep(at(1), other.steps)).toEqual({ n: 1, changed: true });
  expect(changedWhileCooking(at(1), other)).toBe(
    "The method and the ingredients have been changed, this step too: read it again before you go on.",
  );
  expect(changedWhileCooking(at(1), change(cooked.steps, ["3 eggs"]))).toBe(
    "The ingredients have been changed since you started this step.",
  );
  // The last ones taken away: the last there is.
  expect(findStep(at(2), ["Whisk."])).toEqual({ n: 0, changed: true });
  expect(findStep(at(2), [])).toEqual({ n: 0, changed: true });
  // Twice the same words: the nearest.
  expect(findStep({ n: 3, text: "Stir.", of: "" }, ["Stir.", "Wait.", "Stir.", "Serve."]).n).toBe(2);
});

test("a photo is made smaller, never larger, in its own shape", () => {
  expect(shrunkSize(4032, 3024)).toEqual({ width: 2400, height: 1800 });
  expect(shrunkSize(800, 600)).toEqual({ width: 800, height: 600 });
  expect(shrunkSize(1, 50_000)).toEqual({ width: 1, height: 2400 });
});
