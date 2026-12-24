import type { APIRequestContext, Page } from "@playwright/test";
import sharp from "sharp";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, newUser, signUp, test } from "./fixtures";
import { exportedFiles } from "./export";
import { otherPerson } from "./shows";

// The Recipes app (/recipes): a recipe's form and page, its ingredients scaled
// to the servings chosen, photos, tags and search, all on one page, and the
// API's rules: only your group's recipes (Planner, docs/decisions/0023),
// shared by its two people, and what it refuses.

const cards = (page: Page) => page.getByRole("main").getByRole("list", { name: "Recipes", exact: true });
const cardTitles = (page: Page) => cards(page).locator("li > button:first-child [class*='cardTitle']");

/** Signs up, on Recipes: of a group of their own, made as Planner first opens. */
async function openRecipes(page: Page) {
  await signUp(page, newUser(), "/signup?next=/recipes");
  await expect(page).toHaveURL("/recipes");
  await expect(page.getByRole("heading", { name: "Your recipes, in one place" })).toBeVisible();
  // One page: no tab bar.
  await expect(page.getByRole("navigation", { name: "Recipes", exact: true })).toHaveCount(0);
}

const photo = (color: string, width = 1200, height = 900) =>
  sharp({ create: { width, height, channels: 3, background: color } })
    .png()
    .toBuffer();

type Created = { id: string; title: string; photos: { id: string }[] };

async function createRecipe(request: APIRequestContext, data: object): Promise<Created> {
  const response = await request.post("/api/recipes", { data: { servings: 4, ...data } });
  expect(response.status(), JSON.stringify(data)).toBe(201);
  return (await response.json()).data;
}

async function addPhoto(request: APIRequestContext, recipeId: string, color = "#c0392b") {
  return request.post(`/api/recipes/${recipeId}/photos`, {
    multipart: { photo: { name: "dish.png", mimeType: "image/png", buffer: await photo(color, 120, 90) } },
  });
}

test("a recipe's form keeps what was typed, closed or loaded again, until it's saved or started again", async ({
  page,
}) => {
  await openRecipes(page);
  await page.getByRole("button", { name: "Add your first recipe" }).click();
  const form = page.getByRole("dialog", { name: "New recipe" });
  const title = form.getByLabel("Title", { exact: true });
  await title.fill("Caldo verde");
  await form.getByLabel("Ingredients").fill("1 kg potatoes\n300 g kale");
  await form.getByLabel("Serves").fill("4");
  await form.getByLabel("New tag").fill("Soup");
  // A tap outside doesn't close it; Back does, and it opens again as it was.
  await page.mouse.click(5, 5);
  await expect(title).toHaveValue("Caldo verde");
  await page.goBack();
  await expect(form).toBeHidden();
  await page.getByRole("button", { name: "Add your first recipe" }).click();
  await expect(form.getByRole("status")).toContainText("Your draft from before.");
  await expect(title).toHaveValue("Caldo verde");
  await expect(form.getByLabel("New tag")).toHaveValue("Soup");
  await page.reload();
  await expect(form.getByLabel("Ingredients")).toHaveValue("1 kg potatoes\n300 g kale");
  await form.getByRole("button", { name: "Save" }).click();
  const recipe = page.getByRole("dialog", { name: "Caldo verde" });
  await expect(recipe).toBeVisible();

  // Saved: nothing kept. An edit is, over what the recipe is now: another field changed meanwhile stays changed.
  await recipe.getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit recipe" });
  await expect(edit.getByRole("status")).toHaveCount(0);
  await edit.getByLabel("Notes").fill("Better with chouriço");
  await page.goBack();
  await expect(edit).toBeHidden();
  // Shown before the server has it.
  const saved = async () => (await (await page.request.get("/api/recipes")).json()).data;
  await expect.poll(async () => (await saved()).length).toBe(1);
  const { id } = (await saved())[0];
  expect((await page.request.patch(`/api/recipes/${id}`, { data: { title: "Green soup" } })).ok()).toBe(true);
  await page.reload();
  await page.getByRole("dialog", { name: "Green soup" }).getByRole("button", { name: "Edit" }).click();
  await expect(edit.getByRole("status")).toContainText("The recipe has changed since");
  await expect(edit.getByLabel("Title", { exact: true })).toHaveValue("Green soup");
  await expect(edit.getByLabel("Notes")).toHaveValue("Better with chouriço");
  await edit.getByRole("button", { name: "Start again" }).click();
  await expect(edit.getByLabel("Notes")).toHaveValue("");
  await expect(edit.getByRole("status")).toHaveCount(0);
});

test("a new recipe: its form, then its page, with the ingredients scaled and a photo added", async ({ page }) => {
  await openRecipes(page);
  await expect(page.getByRole("heading", { name: "Your recipes, in one place" })).toBeVisible();
  // One big block in the middle of the page: as far from its left edge as from its right.
  const welcome = (await page
    .getByRole("heading", { name: "Your recipes, in one place" })
    .locator("..")
    .boundingBox())!;
  const main = (await page.getByRole("main").boundingBox())!;
  expect(Math.abs(welcome.x - main.x - (main.x + main.width - welcome.x - welcome.width))).toBeLessThanOrEqual(2);
  expect(welcome.width).toBeGreaterThan(main.width * 0.6);
  // Its button too, under the text.
  const add = (await page.getByRole("button", { name: "Add your first recipe" }).boundingBox())!;
  expect(Math.abs(add.x + add.width / 2 - (welcome.x + welcome.width / 2))).toBeLessThanOrEqual(2);
  await page.getByRole("button", { name: "Add your first recipe" }).click();
  const form = page.getByRole("dialog", { name: "New recipe" });
  await expect(page).toHaveURL("/recipes?p=new");

  // A title and how many it serves are needed; Save says what to fix first.
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByLabel("Title")).toHaveAttribute("aria-invalid", "true");
  await expect(form.getByText("Enter a title.")).toBeVisible();
  await expect(form.getByText("Enter how many it serves, from 1 to 100.")).toBeVisible();

  await form.getByLabel("Title").fill("Pancakes");
  await expect(form.getByLabel("Serves")).toHaveValue("");
  await form.getByLabel("Serves").fill("4");
  await form.getByLabel(/^Ingredients/).fill("For the batter:\n- 200 g flour\n- 2 eggs\n- 300 ml milk\nSalt, to taste");
  await form.getByLabel(/^Method/).fill("1. Whisk everything together.\n2. Fry in a hot pan.");
  // Enter adds a tag, and so does a comma; a tag typed but not added counts on Save.
  await form.getByLabel("New tag").fill("Breakfast");
  await form.getByLabel("New tag").press("Enter");
  await form.getByLabel("New tag").pressSequentially("Sweet,");
  await form.getByLabel("New tag").fill("Quick");
  await expect(form.getByRole("button", { name: "Remove the tag Sweet" })).toBeVisible();
  await form.getByLabel(/^Source link/).fill("bbcgoodfood.com/recipes/pancakes");
  await form.getByLabel("Notes").fill("Best with lemon and sugar.");
  const created = page.waitForResponse((r) => r.url().endsWith("/api/recipes") && r.request().method() === "POST");
  await form.getByRole("button", { name: "Save" }).click();

  // Saved, its page opens in the form's place.
  await expect(form).toBeHidden();
  const recipe = page.getByRole("dialog", { name: "Pancakes" });
  await expect(recipe).toBeVisible();
  expect((await created).status()).toBe(201);
  await expect(page).toHaveURL(/\/recipes\?p=recipe%3A[0-9a-f-]{36}$/);
  await expect(recipe).toContainText("Serves 4");
  const source = recipe.getByRole("link", { name: /bbcgoodfood\.com/ });
  await expect(source).toHaveAttribute("href", "https://bbcgoodfood.com/recipes/pancakes");
  await expect(source).toHaveAttribute("target", "_blank");
  await expect(recipe.getByRole("list", { name: "Tags" }).getByRole("listitem")).toHaveText([
    "Breakfast",
    "Sweet",
    "Quick",
  ]);
  const ingredients = recipe.getByRole("region", { name: "Ingredients" }).getByRole("listitem");
  await expect(ingredients).toHaveText(["For the batter", "200 g flour", "2 eggs", "300 ml milk", "Salt, to taste"]);
  await expect(recipe.getByRole("region", { name: "Method" }).getByRole("listitem")).toHaveText([
    "Whisk everything together.",
    "Fry in a hot pan.",
  ]);
  await expect(recipe.getByRole("region", { name: "Notes" })).toContainText("Best with lemon and sugar.");

  // Scaled to six, then to two, then back as written.
  await recipe.getByRole("button", { name: "More servings" }).click();
  await recipe.getByRole("button", { name: "More servings" }).click();
  await expect(recipe.getByRole("group", { name: "Servings" })).toContainText("6");
  await expect(ingredients).toHaveText(["For the batter", "300 g flour", "3 eggs", "450 ml milk", "Salt, to taste"]);
  for (let i = 0; i < 4; i++) await recipe.getByRole("button", { name: "Fewer servings" }).click();
  await expect(ingredients.nth(1)).toHaveText("100 g flour");
  await recipe.getByRole("button", { name: "Reset to 4" }).click();
  await expect(ingredients.nth(1)).toHaveText("200 g flour");
  await expect(recipe.getByRole("button", { name: /^Reset/ })).toBeHidden();

  // A photo: chosen, made small on the server, and the cover.
  const uploaded = page.waitForResponse((r) => r.url().endsWith("/photos") && r.request().method() === "POST");
  await recipe.locator('input[type="file"]').setInputFiles({
    name: "pancakes.png",
    mimeType: "image/png",
    buffer: await photo("#e0a040"),
  });
  expect((await uploaded).status()).toBe(201);
  const image = recipe.getByRole("img", { name: "Photo of Pancakes" });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1200);
  await expect(recipe.getByRole("button", { name: "Photo 1 (cover)" })).toBeVisible();

  // Closed, it's a card with its photo, and Back to the list.
  await page.keyboard.press("Escape");
  await expect(recipe).toBeHidden();
  await expect(page).toHaveURL("/recipes");
  await expect(cardTitles(page)).toHaveText(["Pancakes"]);
  const thumb = cards(page).locator("img");
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
  await expect(page.getByText("1 recipe", { exact: true })).toBeVisible();
});

test("an edit saves only what was changed in it: what the other person changes meanwhile stays", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, { title: "Chilli", ingredients: ["500 g beef"], notes: "Hot." });
  await page.reload();
  await cards(page)
    .getByRole("button", { name: /^Chilli/ })
    .click();
  await page.getByRole("dialog", { name: "Chilli" }).getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit recipe" });
  await form.getByLabel("Notes").fill("Hot. Better the next day.");

  // Meanwhile, on another device; the form's page loads it as it's looked at again.
  const ingredients = ["500 g beef", "2 tins beans"];
  expect((await page.request.patch(`/api/recipes/${id}`, { data: { ingredients } })).ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(form.getByRole("status")).toContainText("changed on another device");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect
    .poll(async () => (await (await page.request.get(`/api/recipes/${id}`)).json()).data)
    .toMatchObject({ ingredients, notes: "Hot. Better the next day." });
});

test("a new recipe waits while the server is down, and one it refuses is in the form again", async ({ page }) => {
  await openRecipes(page);
  // Down for two tries; then it answers.
  let answers = [502, 503];
  let tries = 0;
  await page.route("**/api/recipes", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    tries += 1;
    const status = answers.shift();
    return status ? route.fulfill({ status, json: { error: "Down." } }) : route.continue();
  });
  const titles = async () =>
    (await (await page.request.get("/api/recipes")).json()).data.map((recipe: Created) => recipe.title);
  await page.getByRole("button", { name: "Add your first recipe" }).click();
  const form = page.getByRole("dialog", { name: "New recipe" });
  await form.getByLabel("Title").fill("Caldo verde");
  await form.getByLabel("Serves").fill("4");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog", { name: "Caldo verde" })).toBeVisible();
  await expect.poll(titles).toEqual(["Caldo verde"]);
  expect(tries).toBe(3);

  // An error of its own isn't tried again.
  answers = [500];
  await page.goto("/recipes?p=new");
  await form.getByLabel("Title").fill("Pancakes");
  await form.getByLabel("Serves").fill("2");
  await form.getByLabel("Notes").fill("With lemon.");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("New recipe opens with what you typed.").first()).toBeVisible();
  await page.goto("/recipes?p=new");
  await expect(form.getByLabel("Title")).toHaveValue("Pancakes");
  await expect(form.getByLabel("Notes")).toHaveValue("With lemon.");
  expect(tries).toBe(4);
  expect(await titles()).toEqual(["Caldo verde"]);
});

test("tags, search and sort find a recipe; Edit changes it", async ({ page }) => {
  await openRecipes(page);
  for (const recipe of [
    { title: "Lentil soup", tags: ["Dinner", "Vegan"], ingredients: ["200 g red lentils", "1 onion"] },
    { title: "Crème brûlée", tags: ["Dessert"], ingredients: ["4 egg yolks", "500 ml cream"] },
    { title: "Chilli", tags: ["dinner"], ingredients: ["500 g beef"], notes: "Better the next day." },
  ])
    await createRecipe(page.request, recipe);
  await page.reload();
  await expect(page.getByText("3 recipes", { exact: true })).toBeVisible();
  // The newest first.
  await expect(cardTitles(page)).toHaveText(["Chilli", "Crème brûlée", "Lentil soup"]);

  // A tag, in any case, once.
  const tags = page.getByRole("group", { name: "Tags" }).getByRole("button");
  await expect(tags).toHaveText(["All", "Dessert", "Dinner", "Vegan"]);
  await tags.filter({ hasText: "Dinner" }).click();
  await expect(cardTitles(page)).toHaveText(["Chilli", "Lentil soup"]);
  await expect(page.getByText("2 of 3 recipes")).toBeVisible();
  await tags.filter({ hasText: "All" }).click();

  // Search: titles without accents, ingredients, notes.
  const search = page.getByRole("searchbox", { name: "Search your recipes" });
  await search.fill("creme");
  await expect(cardTitles(page)).toHaveText(["Crème brûlée"]);
  await search.fill("lentils");
  await expect(cardTitles(page)).toHaveText(["Lentil soup"]);
  await search.fill("next day");
  await expect(cardTitles(page)).toHaveText(["Chilli"]);
  await search.fill("custard");
  await expect(page.getByText("No recipes match “custard”.")).toBeVisible();
  await page.getByRole("button", { name: "Show them all" }).click();
  await expect(search).toHaveValue("");

  await page.getByRole("combobox", { name: "Sort" }).selectOption("az");
  await expect(cardTitles(page)).toHaveText(["Chilli", "Crème brûlée", "Lentil soup"]);

  // No favourites: no heart on a card.
  await expect(page.getByRole("button", { name: "Favourite Chilli" })).toHaveCount(0);

  // Edit: a new title, and it serves 6.
  await cards(page)
    .getByRole("button", { name: /^Chilli/ })
    .click();
  const chilli = page.getByRole("dialog", { name: "Chilli" });
  await expect(chilli.getByRole("button", { name: "Favourite", exact: true })).toHaveCount(0);
  await chilli.getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit recipe" });
  await expect(form.getByLabel(/^Ingredients/)).toHaveValue("500 g beef");
  await form.getByLabel("Title").fill("Beef chilli");
  await form.getByLabel("Serves").fill("6");
  await form.getByRole("button", { name: "Remove the tag dinner" }).click();
  const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  const edited = page.getByRole("dialog", { name: "Beef chilli" });
  await expect(edited).toContainText("Serves 6");
  await expect(edited.getByRole("list", { name: "Tags" })).toHaveCount(0);
  expect((await saved).ok()).toBe(true);
  // On the server: a reload opens it from the URL as it is now.
  await page.reload();
  await expect(page.getByRole("dialog", { name: "Beef chilli" })).toContainText("Serves 6");
});

test("old links to Favourites and the shopping list open the recipes", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, {
    title: "Pancakes",
    servings: 2,
    ingredients: ["For the batter:", "100 g flour", "1 egg", "150 ml milk"],
  });
  for (const path of ["/recipes/favourites", "/recipes/shopping"]) {
    await page.goto(path);
    await expect(page).toHaveURL("/recipes");
    await expect(cardTitles(page)).toHaveText(["Pancakes"]);
  }
  await page.goto(`/recipes?p=recipe:${id}`);
  const recipe = page.getByRole("dialog", { name: "Pancakes" });
  await recipe.getByRole("button", { name: "More servings" }).click();
  await expect(recipe.getByText("150 g flour")).toBeVisible();
  await expect(recipe.getByRole("button", { name: "Add to shopping list" })).toHaveCount(0);
  // Nothing to buy on home.
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("link", { name: /^Planner/ })).not.toContainText("to buy");
});

test("deleting a recipe closes it with Undo, then puts it in the bin, to restore or delete for good; photos can be the cover or go", async ({
  page,
}) => {
  await openRecipes(page);
  const soup = await createRecipe(page.request, { title: "Soup" });
  for (const color of ["#c0392b", "#27ae60"]) expect((await addPhoto(page.request, soup.id, color)).status()).toBe(201);
  const photos = async () =>
    ((await (await page.request.get(`/api/recipes/${soup.id}`)).json()).data as Created).photos.map((p) => p.id);
  const [first, second] = await photos();
  const large = await page.request.get(`/api/recipes/photos/${first}`);
  expect(large.headers()["content-type"]).toBe("image/webp");
  expect(large.headers()["cache-control"]).toContain("immutable");
  expect((await page.request.get(`/api/recipes/photos/${first}?size=thumb`)).ok()).toBe(true);

  // The second one, made the cover; then the first one removed.
  await page.goto(`/recipes?p=recipe:${soup.id}`);
  const recipe = page.getByRole("dialog", { name: "Soup" });
  await recipe.getByRole("button", { name: "Photo 2" }).click();
  const covered = page.waitForResponse((r) => r.url().endsWith("/cover"));
  await recipe.getByRole("button", { name: "Make cover" }).click();
  expect((await covered).ok()).toBe(true);
  expect(await photos()).toEqual([second, first]);
  await recipe.getByRole("button", { name: "Photo 2" }).click();
  await expect(recipe.getByRole("img", { name: "Photo 2 of Soup" })).toBeVisible();
  const removed = page.waitForResponse((r) => r.request().method() === "DELETE");
  await recipe.getByRole("button", { name: "Remove photo" }).click();
  await expect(recipe.getByRole("button", { name: /^Photo \d/ })).toHaveCount(1);
  // Its Undo is in the recipe's page, which is modal.
  await expect(recipe.getByRole("status").filter({ hasText: "Photo removed." })).toBeVisible();
  // It waits while the pointer is on it, and it came up under the pointer.
  await page.mouse.move(0, 0);
  expect((await removed).ok()).toBe(true);
  expect(await photos()).toEqual([second]);
  expect((await page.request.get(`/api/recipes/photos/${first}`)).status()).toBe(404);

  // Delete recipe: closed, gone from the list, with Undo.
  await recipe.getByRole("button", { name: "Delete recipe" }).click();
  await expect(recipe).toBeHidden();
  const toast = page.getByRole("status").filter({ hasText: "Deleted “Soup”" });
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(cardTitles(page)).toHaveText(["Soup"]);
  await cards(page).getByRole("button", { name: /^Soup/ }).click();
  const deleted = page.waitForResponse((r) => r.request().method() === "DELETE");
  await recipe.getByRole("button", { name: "Delete recipe" }).click();
  await expect(page.getByRole("heading", { name: "Your recipes, in one place" })).toBeVisible();
  await page.mouse.move(0, 0);
  expect((await deleted).ok()).toBe(true);
  expect((await page.request.get(`/api/recipes/${soup.id}`)).status()).toBe(404);
  expect((await page.request.get(`/api/recipes/photos/${second}`)).status()).toBe(404);

  // In the bin: restored with its photo, then deleted again, for good.
  await page.getByRole("button", { name: "Bin", exact: true }).click();
  const bin = page.getByRole("dialog", { name: "Bin" });
  await expect(bin.getByRole("listitem")).toContainText("Goes in 30 days · 1 photo");
  await bin.getByRole("button", { name: "Restore Soup" }).click();
  await expect(bin.getByText("“Soup” is back in your recipes.")).toBeVisible();
  await expect(bin.getByText("The bin is empty.")).toBeVisible();
  expect(await photos()).toEqual([second]);
  expect((await page.request.delete(`/api/recipes/${soup.id}`)).ok()).toBe(true);
  await page.goto("/recipes?p=bin");
  await bin.getByRole("button", { name: "Delete for good: Soup" }).click();
  await bin.getByRole("button", { name: "Delete for good", exact: true }).click();
  await expect(bin.getByText("Deleted “Soup” for good.")).toBeVisible();
  await expect(bin.getByText("The bin is empty.")).toBeVisible();
});

test("two change the same ingredient: Save shows the other's, and nothing typed is lost", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, { title: "Chilli", ingredients: ["500 g beef", "1 onion"] });
  await page.goto(`/recipes?p=recipe:${id}`);
  await page.getByRole("dialog", { name: "Chilli" }).getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit recipe" });
  const ingredients = form.getByLabel(/^Ingredients/);
  await ingredients.fill("600 g beef\n1 onion\nSalt");
  const theirs = ["400 g beef", "1 onion", "2 tins beans"];
  expect((await page.request.patch(`/api/recipes/${id}`, { data: { ingredients: theirs } })).ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(form.getByRole("status")).toContainText("changed on another device");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByRole("alert")).toContainText("Someone else has changed the ingredients too.");
  await expect(form.getByText("400 g beef")).toBeVisible();
  await expect(ingredients).toHaveValue("600 g beef\n1 onion\nSalt");
  await ingredients.fill("600 g beef\n1 onion\n2 tins beans\nSalt");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect
    .poll(async () => (await (await page.request.get(`/api/recipes/${id}`)).json()).data.ingredients)
    .toEqual(["600 g beef", "1 onion", "2 tins beans", "Salt"]);
});

test("a recipe is imported from a link into the form, to check and save", async ({ page }) => {
  // A recipe site of the test's own: https://local-<port>.test (lib/safe-fetch.ts).
  const data = {
    "@type": "Recipe",
    name: "Mac &amp; cheese",
    recipeIngredient: ["200 g macaroni", "100 g cheese"],
    recipeInstructions: [{ "@type": "HowToStep", text: "Boil." }],
  };
  const site = createServer((_request, response) =>
    response.end(`<script type="application/ld+json">${JSON.stringify(data)}</script>`),
  );
  await new Promise<void>((done) => site.listen(0, "127.0.0.1", done));
  try {
    const link = `https://local-${(site.address() as AddressInfo).port}.test/mac`;
    await openRecipes(page);
    await page.getByRole("button", { name: "Add your first recipe" }).click();
    const form = page.getByRole("dialog", { name: "New recipe" });
    const importLink = form.getByLabel("Import from a link");
    await importLink.fill("https://127.0.0.1/mac");
    await importLink.press("Enter");
    await expect(form.getByRole("alert")).toContainText("can't be opened from here");
    await form.getByLabel("Title", { exact: true }).fill("Mine");
    await importLink.fill(link);
    await form.getByRole("button", { name: "Import" }).click();
    // Something is typed: asked first.
    await form.getByRole("button", { name: "Replace it" }).click();
    await expect(form.getByRole("status")).toContainText("The page doesn’t say how many it serves");
    await expect(form.getByLabel("Title", { exact: true })).toHaveValue("Mac & cheese");
    await expect(form.getByLabel(/^Ingredients/)).toHaveValue("200 g macaroni\n100 g cheese");
    await expect(form.getByLabel(/^Source link/)).toHaveValue(link);
    await form.getByLabel("Serves").fill("3");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog", { name: "Mac & cheese" })).toContainText("Serves 3");
  } finally {
    site.close();
  }
});

test("cooking: the ingredients are in sight on a phone, and their ticks and the servings stay", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, {
    title: "Pancakes",
    servings: 2,
    ingredients: ["100 g flour", "1 egg"],
  });
  expect((await addPhoto(page.request, id)).status()).toBe(201);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`/recipes?p=recipe:${id}`);
  const recipe = page.getByRole("dialog", { name: "Pancakes" });
  await expect(recipe.getByRole("checkbox", { name: "100 g flour" })).toBeInViewport({ ratio: 1 });

  await recipe.getByRole("button", { name: "More servings" }).click();
  await recipe.getByRole("checkbox", { name: "150 g flour" }).check();
  await page.reload();
  await expect(recipe.getByRole("checkbox", { name: "150 g flour" })).toBeChecked();
  await expect(recipe.getByRole("checkbox", { name: "1½ egg" })).not.toBeChecked();
  await recipe.getByRole("button", { name: "Untick all" }).click();
  await expect(recipe.getByRole("checkbox", { name: "150 g flour" })).not.toBeChecked();
});

test("ingredients go to a task list, those chosen and as scaled, with Undo", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, {
    title: "Pancakes",
    servings: 2,
    ingredients: ["For the batter:", "100 g flour", "1 egg", "Salt"],
  });
  const lists = async () =>
    (
      (await (await page.request.get("/api/planner/tasks")).json()).data as {
        name: string;
        tasks: { title: string }[];
      }[]
    )
      .filter(({ name }) => name === "Shopping")
      .map(({ tasks }) => tasks.map(({ title }) => title));
  await page.goto(`/recipes?p=recipe:${id}`);
  const recipe = page.getByRole("dialog", { name: "Pancakes" });
  await recipe.getByRole("button", { name: "More servings" }).click();
  await recipe.getByRole("button", { name: "More servings" }).click();
  // Ticked off: there is some already.
  await recipe.getByRole("checkbox", { name: "Salt" }).check();
  const send = async () => {
    await recipe.getByRole("button", { name: "Add to a task list" }).click();
    const dialog = page.getByRole("dialog", { name: "Add to a task list" });
    await dialog.getByRole("combobox", { name: "List" }).selectOption("New list…");
    await expect(dialog.getByLabel("The new list’s name")).toHaveValue("Shopping");
    await dialog.getByRole("button", { name: "Add 2 ingredients" }).click();
    await expect(dialog).toBeHidden();
  };
  await send();
  const sent = recipe.getByRole("status").filter({ hasText: "Added 2 ingredients to Shopping." });
  await expect(sent).toBeVisible();
  await expect.poll(lists).toEqual([["200 g flour", "2 egg"]]);
  await sent.getByRole("button", { name: "Undo" }).click();
  await expect(sent).toBeHidden();
  await expect.poll(lists).toEqual([]);

  await send();
  await expect.poll(lists).toEqual([["200 g flour", "2 egg"]]);
  await sent.getByRole("link", { name: "Shopping" }).click();
  await expect(page).toHaveURL("/tasks");
  await expect(page.getByRole("checkbox", { name: "200 g flour" })).toBeVisible();
});

test("the API: only your group's recipes and photos, and what it refuses @smoke", async ({
  page,
  browser,
  request,
}) => {
  await openRecipes(page);
  const mine = await createRecipe(page.request, { title: "Secret sauce", ingredients: ["1 tbsp miso"] });
  expect((await addPhoto(page.request, mine.id)).status()).toBe(201);
  const photoId = ((await (await page.request.get(`/api/recipes/${mine.id}`)).json()).data as Created).photos[0].id;

  // Sent twice (a change that waited offline), a new recipe is answered with what is there.
  const again = await page.request.post("/api/recipes", { data: { id: mine.id, title: "Secret sauce", servings: 4 } });
  expect(again.status()).toBe(201);
  expect((await again.json()).data.id).toBe(mine.id);

  // Download my data has the recipes, each naming its photos, which are in the file too.
  const files = await exportedFiles(page.request);
  const exported = JSON.parse(files.get("data.json")!.toString("utf8"));
  const photoFile = `photos/secret-sauce-${photoId}.webp`;
  expect([...files.keys()]).toEqual(["data.json", photoFile]);
  expect((await sharp(files.get(photoFile)!).metadata()).format).toBe("webp");
  expect(exported.recipes.recipes).toEqual([
    expect.objectContaining({
      title: "Secret sauce",
      ingredients: ["1 tbsp miso"],
      photos: [photoFile],
    }),
  ]);

  // Someone else sees none of it, and can't change it: without a group, Recipes needs one; in their own, it isn't there.
  const other = await otherPerson(browser);
  const theirs = other.page.request;
  const outside = await theirs.get("/api/recipes");
  expect(outside.status()).toBe(403);
  expect((await outside.json()).error).toBe("Join or create a group first.");
  expect((await theirs.get(`/api/recipes/photos/${photoId}`)).status()).toBe(404);
  expect((await theirs.post("/api/planner/spaces", { data: {} })).ok()).toBe(true);
  expect((await (await theirs.get("/api/recipes")).json()).data).toEqual([]);
  expect((await theirs.get(`/api/recipes/${mine.id}`)).status()).toBe(404);
  expect((await theirs.patch(`/api/recipes/${mine.id}`, { data: { title: "Mine now" } })).status()).toBe(404);
  expect((await theirs.delete(`/api/recipes/${mine.id}`)).status()).toBe(404);
  expect((await theirs.get(`/api/recipes/photos/${photoId}`)).status()).toBe(404);
  expect((await theirs.delete(`/api/recipes/photos/${photoId}`)).status()).toBe(404);
  expect((await addPhoto(theirs, mine.id)).status()).toBe(404);
  // Their id can't be taken over either.
  expect((await theirs.post("/api/recipes", { data: { id: mine.id, title: "Mine", servings: 4 } })).status()).toBe(409);
  await other.context.close();

  // What it refuses, and why.
  const refused = async (response: Promise<{ status(): number; json(): Promise<{ error: string }> }>) => {
    const r = await response;
    return [r.status(), (await r.json()).error];
  };
  expect(await refused(page.request.post("/api/recipes", { data: { servings: 4 } }))).toEqual([
    400,
    "Enter a title between 1 and 200 characters.",
  ]);
  expect(
    await refused(
      page.request.post("/api/recipes", { data: { title: "x", servings: 4, sourceUrl: "javascript:alert(1)" } }),
    ),
  ).toEqual([400, "Enter a web link, like https://example.com/recipe, or none."]);
  expect(await refused(page.request.patch(`/api/recipes/${mine.id}`, { data: { servings: 101 } }))).toEqual([
    400,
    "Enter how many it serves, from 1 to 100.",
  ]);
  expect(
    await refused(
      page.request.post(`/api/recipes/${mine.id}/photos`, {
        multipart: { photo: { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") } },
      }),
    ),
  ).toEqual([400, "That file isn't a photo that can be read. Try a JPEG, PNG or WebP."]);
  // Up to 10 photos.
  for (let i = 1; i < 10; i++) expect((await addPhoto(page.request, mine.id)).status()).toBe(201);
  expect(await refused(addPhoto(page.request, mine.id))).toEqual([409, "A recipe can have up to 10 photos."]);

  // Changes only from this site; logged out, nothing.
  const crossSite = await page.request.patch(`/api/recipes/${mine.id}`, {
    data: { title: "Hacked" },
    headers: { Origin: "https://evil.example" },
  });
  expect(crossSite.status()).toBe(403);
  expect((await request.get("/api/recipes")).status()).toBe(401);
});

test("a group's people share its recipes and their photos", async ({ page, browser }) => {
  await openRecipes(page);
  const soup = await createRecipe(page.request, { title: "Carrot soup", ingredients: ["4 carrots"] });
  expect((await addPhoto(page.request, soup.id)).status()).toBe(201);
  const photoId = ((await (await page.request.get(`/api/recipes/${soup.id}`)).json()).data as Created).photos[0].id;
  const { data: group } = await (await page.request.get("/api/planner/spaces")).json();
  const invite = await page.request.post(`/api/planner/spaces/${group.id}/invites`, { data: {} });
  const { code } = (await invite.json()).data;

  const partner = await otherPerson(browser);
  try {
    const theirs = partner.page.request;
    expect((await theirs.post("/api/planner/spaces/join", { data: { code } })).ok()).toBe(true);
    // The partner sees the recipe and its photo, and changes it for both.
    await partner.page.goto("/recipes");
    await expect(cardTitles(partner.page)).toHaveText(["Carrot soup"]);
    expect((await theirs.get(`/api/recipes/photos/${photoId}`)).status()).toBe(200);
    expect((await theirs.patch(`/api/recipes/${soup.id}`, { data: { title: "Carrot and ginger soup" } })).ok()).toBe(
      true,
    );
  } finally {
    await partner.context.close();
  }
  await page.reload();
  await expect(cardTitles(page)).toHaveText(["Carrot and ginger soup"]);
});
