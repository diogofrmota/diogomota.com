import { describe, expect, it } from "vitest";
import { readRecipePage, tidyIngredient } from "@/lib/recipe-page";
import { recipeLimits } from "@/lib/recipe-types";

const page = (data: unknown) =>
  `<html><head><script>var x = "<b>";</script><script type="application/ld+json">${typeof data === "string" ? data : JSON.stringify(data)}</script></head></html>`;

describe("reading a recipe from a page", () => {
  it("reads JSON-LD, inside a @graph, with sections of steps", () => {
    expect(
      readRecipePage(
        page({
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "WebSite", name: "Food" },
            {
              "@type": ["Recipe", "NewsArticle"],
              name: "Mac &amp; cheese",
              recipeYield: ["4", "4 servings"],
              recipeIngredient: ["200&nbsp;g macaroni", "<b>1 1/2</b> cups milk", "&frac12; onion"],
              recipeInstructions: [
                {
                  "@type": "HowToSection",
                  name: "For the sauce",
                  itemListElement: [
                    { "@type": "HowToStep", text: "Melt the butter." },
                    { "@type": "HowToStep", text: "Add the milk." },
                  ],
                },
                { "@type": "HowToStep", name: "Bake", text: "<p>Bake at 180&deg;C.</p>" },
              ],
              recipeCategory: "Dinner, Main course",
              keywords: "cheesy, best ever",
              prepTime: "PT10M",
              totalTime: "PT1H30M",
            },
          ],
        }),
      ),
    ).toEqual({
      title: "Mac & cheese",
      servings: 4,
      ingredients: ["200 g macaroni", "1 1/2 cups milk", "½ onion"],
      steps: ["For the sauce: Melt the butter.", "Add the milk.", "Bake at 180°C."],
      notes: "Prep: 10 min\nTotal: 1 h 30 min",
      tags: ["Dinner", "Main course"],
    });
  });

  it("a method in one text is its lines; without a yield, nobody knows how many it serves", () => {
    const recipe = readRecipePage(
      page('{"@type":"Recipe","name":"Soup","recipeIngredient":["1 onion"],"recipeInstructions":"1. Chop.\n2. Boil."}'),
    );
    // The line break inside the text isn't JSON, and is read all the same.
    expect(recipe).toMatchObject({ servings: null, steps: ["Chop. 2. Boil."] });
    expect(
      readRecipePage(
        page({ "@type": "Recipe", name: "Soup", recipeInstructions: "<ol><li>Chop.</li><li>Boil.</li></ol>" }),
      ),
    ).toMatchObject({ steps: ["Chop.", "Boil."] });
  });

  it.each([
    [6, 6],
    ["Serves 4-6", 4],
    ["Makes 200 biscuits", null],
    [{ "@type": "QuantitativeValue", value: 8 }, 8],
    ["A few", null],
  ])("a yield of %j serves %j", (recipeYield, servings) =>
    expect(
      readRecipePage(page({ "@type": "Recipe", name: "Soup", recipeIngredient: "1 onion", recipeYield })),
    ).toMatchObject({ servings }),
  );

  it("reads microdata when there is no JSON-LD", () => {
    expect(
      readRecipePage(`<div itemscope itemtype="http://schema.org/Recipe"><h1 itemprop="name">Arroz doce</h1>
        <span itemprop="author"><span itemprop="name">Ana</span></span>
        <meta itemprop="recipeYield" content="6"><ul><li itemprop="recipeIngredient">1 l <b>leite</b></li>
        <li class="a" itemprop="ingredients">200 g arroz</li></ul>
        <div itemprop="recipeInstructions"><p>Coza o arroz.</p><p>Junte o leite.</p></div></div>`),
    ).toMatchObject({
      title: "Arroz doce",
      servings: 6,
      ingredients: ["1 l leite"],
      steps: ["Coza o arroz.", "Junte o leite."],
    });
  });

  it("tidies the brackets and commas sites' scripts leave in an ingredient", () => {
    expect(
      [
        "1 tsp garam masala ((Note 1))",
        "1 onion , chopped",
        "2 cups rice (, rinsed)",
        "Salt ()",
        "1 cup milk (whole (3.5%))",
        "6 eggs, , beaten,",
        "( )",
      ].map(tidyIngredient),
    ).toEqual([
      "1 tsp garam masala (Note 1)",
      "1 onion, chopped",
      "2 cups rice (rinsed)",
      "Salt",
      "1 cup milk (whole (3.5%))",
      "6 eggs, beaten",
      "",
    ]);
  });

  it("has nothing for a page without a recipe, or a broken one", () => {
    expect(readRecipePage("<html><p>Hello")).toBeNull();
    expect(readRecipePage(page("{nope"))).toBeNull();
    expect(readRecipePage(page({ "@type": "Recipe", name: "Nothing in it" }))).toBeNull();
    expect(readRecipePage(page({ "@type": "Recipe", recipeIngredient: ["1 egg"] }))).toBeNull();
  });

  it("keeps to the recipe's limits, without losing the end of a long step", () => {
    const step = "Stir it well. ".repeat(300).trim();
    const recipe = readRecipePage(
      page({
        "@type": "Recipe",
        name: "x".repeat(500),
        recipeIngredient: Array(500).fill("1 egg"),
        recipeInstructions: step,
      }),
    )!;
    expect(recipe.title).toHaveLength(recipeLimits.title);
    expect(recipe.ingredients).toHaveLength(recipeLimits.ingredients);
    expect(recipe.steps.every((part) => part.length <= recipeLimits.step)).toBe(true);
    expect(recipe.steps.join(" ")).toBe(step);
  });

  it("a hostile page takes no time", () => {
    const started = performance.now();
    readRecipePage("<script ".repeat(400_000));
    readRecipePage(page({ "@type": "Recipe", name: "<".repeat(1_000_000), recipeIngredient: "&".repeat(1_000_000) }));
    for (const text of ["<".repeat(50_000) + ">", "<a".repeat(25_000), " ".repeat(50_000)])
      readRecipePage(page({ "@type": "Recipe", name: "x", recipeIngredient: Array(60).fill(text) }));
    readRecipePage(`<i itemtype="https://schema.org/Recipe">${'<b itemprop="name" '.repeat(150_000)}`);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
