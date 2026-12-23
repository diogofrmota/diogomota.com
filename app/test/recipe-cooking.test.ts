import { expect, test } from "vitest";
import { lineKeys, readCooking } from "@/lib/recipe-cooking";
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

test("a photo is made smaller, never larger, in its own shape", () => {
  expect(shrunkSize(4032, 3024)).toEqual({ width: 2400, height: 1800 });
  expect(shrunkSize(800, 600)).toEqual({ width: 800, height: 600 });
  expect(shrunkSize(1, 50_000)).toEqual({ width: 1, height: 2400 });
});
