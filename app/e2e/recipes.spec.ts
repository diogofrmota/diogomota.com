import type { APIRequestContext, Locator, Page } from "@playwright/test";
import sharp from "sharp";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, newUser, signUp, test } from "./fixtures";
import { exportedFiles } from "./export";
import { otherPerson } from "./shows";

// The Recipes app (/recipes): a recipe's form and page, its ingredients scaled
// to the servings chosen, photos, tags and search, all on one page, cooking it a
// step at a time with timers, and the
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

/** The form's tags, source and notes, folded away in a new recipe. */
const openMore = (form: Locator) => form.getByRole("button", { name: "More: tags, source and notes" }).click();
const servings = (recipe: Locator) => recipe.getByRole("group", { name: "Servings" }).getByRole("status");

/** Two quick taps in the same place, as a thumb does: what the first closes or opens isn't there for the second. */
async function doubleTap(page: Page, button: Locator, gap = 200) {
  const box = (await button.boundingBox())!;
  const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.mouse.click(...at);
  await page.waitForTimeout(gap);
  await page.mouse.click(...at);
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
  await openMore(form);
  await form.getByLabel("New tag").fill("Soup");
  // A tap outside doesn't close it; Back does, and it opens again as it was.
  await page.mouse.click(5, 5);
  await expect(title).toHaveValue("Caldo verde");
  await page.goBack();
  await expect(form).toBeHidden();
  await page.getByRole("button", { name: "Add your first recipe" }).click();
  await expect(form.getByRole("status")).toContainText("Kept from before, not saved yet.");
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
  // Its tag is in there: open already.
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
  await expect(edit.getByRole("status")).toContainText("It was changed somewhere else since");
  await expect(edit.getByLabel("Title", { exact: true })).toHaveValue("Green soup");
  await expect(edit.getByLabel("Notes")).toHaveValue("Better with chouriço");
  await edit.getByRole("button", { name: "Start over" }).click();
  await expect(edit.getByLabel("Notes")).toHaveValue("");
  await expect(edit.getByRole("status")).toHaveCount(0);
});

test("a new recipe: its form, then its page, with the ingredients scaled and a photo added", async ({ page }) => {
  await openRecipes(page);
  await expect(page.getByRole("heading", { name: "Your recipes, in one place" })).toBeVisible();
  // In the middle of the page: as far from its left edge as from its right.
  const welcome = (await page
    .getByRole("heading", { name: "Your recipes, in one place" })
    .locator("..")
    .boundingBox())!;
  const main = (await page.getByRole("main").boundingBox())!;
  expect(Math.abs(welcome.x - main.x - (main.x + main.width - welcome.x - welcome.width))).toBeLessThanOrEqual(2);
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
  await openMore(form);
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
  await expect(servings(recipe)).toHaveText("4");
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
});

test("two quick taps on Save make one recipe, and don't reach what opens under them", async ({ page }) => {
  await openRecipes(page);
  for (const [i, gap] of [80, 200, 300].entries()) {
    await page.goto("/recipes?p=new");
    const form = page.getByRole("dialog", { name: "New recipe" });
    await form.getByLabel("Title").fill(`Toast ${i + 1}`);
    await form.getByLabel("Serves").fill("2");
    await form.getByLabel(/^Method/).fill("Toast the bread.");
    await doubleTap(page, form.getByRole("button", { name: "Save" }), gap);
    await expect(page.getByRole("dialog", { name: `Toast ${i + 1}` })).toBeVisible();
    // Neither deleted nor being cooked.
    await expect(page).toHaveURL(/\/recipes\?p=recipe%3A[0-9a-f-]{36}$/);
    await expect
      .poll(async () => (await (await page.request.get("/api/recipes")).json()).data.length, { message: `${gap} ms` })
      .toBe(i + 1);
  }
});

test("a whole recipe pasted in the ingredients goes to its boxes, with Undo", async ({ page }) => {
  await openRecipes(page);
  await page.getByRole("button", { name: "Add your first recipe" }).click();
  const form = page.getByRole("dialog", { name: "New recipe" });
  const ingredients = form.getByLabel(/^Ingredients/);
  await ingredients.evaluate((box) => {
    const data = new DataTransfer();
    data.setData(
      "text/plain",
      "Arroz doce\nServe 6\n\nIngredientes\n200 g arroz\n1 l leite\n\nPreparação\nCoza 20 minutos.",
    );
    box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(form.getByLabel("Title")).toHaveValue("Arroz doce");
  await expect(ingredients).toHaveValue("Serve 6\n200 g arroz\n1 l leite");
  await expect(form.getByLabel(/^Method/)).toHaveValue("Coza 20 minutos.");
  await form.getByRole("button", { name: "Undo" }).click();
  await expect(form.getByLabel(/^Method/)).toHaveValue("");
  // All of it, where it was pasted.
  await expect(ingredients).toHaveValue(/^Arroz doce\nServe 6\n[^]*Coza 20 minutos\.$/);
});

/** As the page is looked at again: what others have changed meanwhile loads. */
const lookAgain = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));

test("of two edits made offline and refused, Edit opens with the last", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, { title: "Chilli", notes: "Hot." });
  await page.goto(`/recipes?p=recipe:${id}`);
  const recipe = page.getByRole("dialog", { name: "Chilli" });
  const form = page.getByRole("dialog", { name: "Edit recipe" });
  await expect(recipe.getByText("Hot.")).toBeVisible();
  await page.context().setOffline(true);
  for (const notes of ["Hot. First.", "Hot. First. And the second."]) {
    await recipe.getByRole("button", { name: "Edit" }).click();
    await form.getByLabel("Notes").fill(notes);
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form).toBeHidden();
  }
  const data = { notes: "Mild.", was: { notes: "Hot." } };
  expect((await page.request.patch(`/api/recipes/${id}`, { data })).ok()).toBe(true);
  await page.context().setOffline(false);
  await expect(recipe.getByRole("alert")).toContainText("Edit opens with what you typed.");
  await expect(recipe.getByText("Mild.")).toBeVisible();
  await recipe.getByRole("button", { name: "Edit" }).click();
  await expect(form.getByLabel("Notes")).toHaveValue("Hot. First. And the second.");
  await expect(form.getByText("Mild.")).toBeVisible();
});

test("a recipe deleted while it is edited: the form is over its page after a reload, and puts it back", async ({
  page,
}) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, { title: "Chilli", ingredients: ["500 g beef"] });
  await page.goto(`/recipes?p=recipe:${id}&p=edit:${id}`);
  const form = page.getByRole("dialog", { name: "Edit recipe" });
  const ingredients = form.getByLabel(/^Ingredients/);
  await ingredients.fill("500 g beef\n1 onion");
  await page.reload();
  await expect(ingredients).toHaveValue("500 g beef\n1 onion");
  // A real tap: nothing covers it.
  await ingredients.click();

  expect((await page.request.delete(`/api/recipes/${id}`)).ok()).toBe(true);
  await lookAgain(page);
  await expect(form.getByText("This recipe has been deleted.")).toBeVisible();
  await expect(ingredients).toHaveValue("500 g beef\n1 onion");
  await form.getByRole("button", { name: "Put it back and save" }).click();
  await expect(form).toBeHidden();
  await expect
    .poll(async () => (await (await page.request.get(`/api/recipes/${id}`)).json()).data?.ingredients)
    .toEqual(["500 g beef", "1 onion"]);
});

test("a recipe deleted while it is cooked can be restored there, also after a reload", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, { title: "Chilli", steps: ["Chop.", "Fry."] });
  await page.goto(`/recipes?p=cook:${id}`);
  const cook = page.getByRole("dialog", { name: "Chilli" });
  await cook.getByRole("button", { name: "Next" }).click();
  const remove = async () => expect((await page.request.delete(`/api/recipes/${id}`)).ok()).toBe(true);
  await remove();
  await lookAgain(page);
  await expect(cook.getByText("This recipe has just been deleted.")).toBeVisible();
  await cook.getByRole("button", { name: "Restore" }).click();
  await expect(cook.getByText("This recipe has just been deleted.")).toBeHidden();

  await remove();
  await page.reload();
  // As kept on this device, still to be cooked from, or gone where nothing was: either way it can be restored.
  await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
  await expect(cook.getByText("Fry.")).toBeVisible();
  await expect(cook.getByText("This recipe has just been deleted.")).toBeHidden();
});

test("what is typed while a link is read stays: the import fills in the rest, and asks", async ({ page }) => {
  await openRecipes(page);
  let answer = () => {};
  const answered = new Promise<void>((done) => (answer = done));
  await page.route("**/api/recipes/import", async (route) => {
    await answered;
    const found = { title: "Mac", servings: 4, ingredients: ["1 egg"], steps: ["Boil."], notes: "", tags: [] };
    await route.fulfill({ json: { data: { ...found, sourceUrl: "https://example.com/mac" } } });
  });
  await page.goto("/recipes?p=new");
  const form = page.getByRole("dialog", { name: "New recipe" });
  await form.getByLabel("Import from a link").fill("example.com/mac");
  await form.getByRole("button", { name: "Import" }).click();
  await form.getByLabel(/^Ingredients/).fill("2 eggs");
  answer();
  await expect(form.getByLabel("Title", { exact: true })).toHaveValue("Mac");
  await expect(form.getByLabel(/^Ingredients/)).toHaveValue("2 eggs");
  await form.getByRole("button", { name: "Keep mine" }).click();
  await expect(form.getByRole("button", { name: "Replace it" })).toBeHidden();
  await expect(form.getByLabel(/^Ingredients/)).toHaveValue("2 eggs");
  await expect(form.getByLabel("Serves")).toHaveValue("4");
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
  await openMore(form);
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
  // The newest first.
  await expect(cardTitles(page)).toHaveText(["Chilli", "Crème brûlée", "Lentil soup"]);

  // A tag, in any case, once; the ones most recipes have first.
  const tags = page.getByRole("group", { name: "Tags" }).getByRole("button");
  await expect(tags).toHaveText(["All", "Dinner", "Dessert", "Vegan"]);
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
  // Every word, wherever it is; the search stays while the app is used.
  await search.fill("beef, chilli");
  await expect(cardTitles(page)).toHaveText(["Chilli"]);
  await page.reload();
  await expect(search).toHaveValue("beef, chilli");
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
  await expect(servings(edited)).toHaveText("6");
  await expect(edited.getByRole("list", { name: "Tags" })).toHaveCount(0);
  expect((await saved).ok()).toBe(true);
  // On the server: a reload opens it from the URL as it is now.
  await page.reload();
  await expect(servings(edited)).toHaveText("6");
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
    // Something is typed: only the rest is filled in, and it asks.
    await form.getByRole("button", { name: "Replace it" }).click();
    await expect(form.getByRole("status")).toContainText("The page doesn’t say how many it serves");
    await expect(form.getByLabel("Title", { exact: true })).toHaveValue("Mac & cheese");
    await expect(form.getByLabel(/^Ingredients/)).toHaveValue("200 g macaroni\n100 g cheese");
    await expect(form.getByLabel(/^Source link/)).toHaveValue(link);
    await form.getByLabel("Serves").fill("3");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(servings(page.getByRole("dialog", { name: "Mac & cheese" }))).toHaveText("3");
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

test("cook mode: a step at a time, kept through a reload and someone's change to the method, and Done with Undo", async ({
  page,
}) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, {
    title: "Bread",
    ingredients: ["500 g flour"],
    steps: ["Mix it all.", "Rest for 30 minutes.", "Bake at 220 °C for 40 minutes."],
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/recipes?p=recipe:${id}`);
  const recipe = page.getByRole("dialog", { name: "Bread" });
  await recipe.getByRole("button", { name: "Cook", exact: true }).click();
  const cook = page.locator("dialog[data-kind='full']");
  const next = cook.getByRole("button", { name: "Next", exact: true });
  const at = (step: string) => expect(cook.getByText(step, { exact: true }).first()).toBeAttached();
  await expect(page).toHaveURL(/cook%3A/);
  await at("Step 1 of 3");
  await expect(cook).toContainText("Mix it all.");
  expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(72);
  // A knuckle that bounces is one step.
  await doubleTap(page, next, 60);
  await at("Step 2 of 3");
  await page.reload();
  await at("Step 2 of 3");

  // A step put in before it: still on the same one, and told so.
  const steps = ["Mix it all.", "Knead it.", "Rest for 30 minutes.", "Bake at 220 °C for 40 minutes."];
  expect((await page.request.patch(`/api/recipes/${id}`, { data: { steps } })).ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await at("Step 3 of 4");
  await expect(cook.getByRole("status").filter({ hasText: "The method has been changed." })).toBeVisible();
  await cook.getByRole("button", { name: "OK" }).click();

  // The ingredients are a tap away, with the step still in sight.
  await cook.getByRole("button", { name: "Ingredients" }).click();
  await expect(cook.getByRole("checkbox", { name: "500 g flour" })).toBeInViewport();
  await expect(cook.getByRole("button", { name: /30 minutes/ })).toBeInViewport();
  await cook.getByRole("button", { name: "Ingredients" }).click();

  // Closed, the list has it first; a key goes on, but never finishes.
  await page.goto("/recipes");
  const now = page.getByRole("region", { name: "Cooking now: Bread" });
  await expect(now).toContainText("Step 3 of 4");
  await now.getByRole("button", { name: "Continue" }).click();
  // Open, so the key is its own.
  await at("Step 3 of 4");
  await page.keyboard.press("ArrowRight");
  await at("Step 4 of 4");
  await page.waitForTimeout(500);
  await page.keyboard.press("ArrowRight");
  await cook.getByRole("button", { name: "Done" }).click();
  await expect(cook).toBeHidden();
  await expect(now).toBeHidden();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(now).toContainText("Step 4 of 4");
});

test("a time in a step starts a timer, which goes on through a reload and says when it is over", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, {
    title: "Eggs",
    steps: ["Boil at 100 °C for 10 minutes.", "Peel."],
  });
  await page.goto(`/recipes?p=cook:${id}`);
  const cook = page.locator("dialog[data-kind='full']");
  // The temperature isn't one.
  await expect(cook.getByRole("button", { name: /start a timer/ })).toHaveCount(1);
  await cook.getByRole("button", { name: /10 minutes/ }).click();
  const timers = cook.getByRole("list", { name: "Timers" });
  await expect(timers).toContainText(/10:00|9:5\d/);
  await expect(cook.getByText("Keep this open to hear it.")).toBeVisible();
  await page.reload();
  await expect(timers).toContainText(/9:[45]\d/);
  await timers.getByRole("button", { name: /^\+1 min/ }).click();
  await expect(timers).toContainText(/10:[345]\d/);
  await timers.getByRole("button", { name: /^Stop/ }).click();
  await expect(timers).toBeHidden();
  await cook.getByRole("button", { name: "Undo" }).click();
  await expect(timers).toBeVisible();

  // Its end is a time of day: brought to now, it is over.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith(":recipe-timers"))!;
    localStorage.setItem(key, localStorage.getItem(key)!.replace(/"endsAt":\d+/, `"endsAt":${Date.now() - 1000}`));
  });
  await page.reload();
  await expect(timers).toContainText("Time’s up");
  await timers.getByRole("button", { name: /^OK/ }).click();
  await expect(timers).toBeHidden();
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
    // Two quick taps: added once.
    await doubleTap(page, dialog.getByRole("button", { name: "Add 2 ingredients" }), 100);
    await expect(dialog).toBeHidden();
  };
  await send();
  const sent = recipe.getByRole("status").filter({ hasText: "Added 2 ingredients to Shopping." });
  await expect(sent).toBeVisible();
  await expect.poll(lists).toEqual([["200 g flour", "2 egg"]]);
  await sent.getByRole("button", { name: "Undo" }).click();
  await expect(sent).toBeHidden();
  await expect.poll(lists).toEqual([]);

  // One that somebody has ticked meanwhile isn't Undo's to take off.
  await send();
  await expect.poll(lists).toEqual([["200 g flour", "2 egg"]]);
  const all = (await (await page.request.get("/api/planner/tasks")).json()).data as { tasks: Created[] }[];
  const flour = all.flatMap(({ tasks }) => tasks).find(({ title }) => title === "200 g flour")!;
  expect((await page.request.patch(`/api/planner/tasks/${flour.id}`, { data: { isComplete: true } })).ok()).toBe(true);
  await sent.getByRole("button", { name: "Undo" }).click();
  await expect.poll(lists).toEqual([["200 g flour"]]);
  await page.request.delete(`/api/planner/tasks/${flour.id}`);

  await send();
  await expect.poll(async () => (await lists()).at(-1)).toEqual(["200 g flour", "2 egg"]);
  // The very list, not the one Tasks was left on.
  await page.evaluate(() => localStorage.setItem("shared-tasks-list", "another"));
  await sent.getByRole("link", { name: "Shopping" }).click();
  await expect(page).toHaveURL(/\/tasks/);
  await expect(page.getByRole("heading", { name: "Shopping" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "200 g flour" })).toBeVisible();
});

test("without a connection, the task lists are there to send ingredients to", async ({ page }) => {
  await openRecipes(page);
  const { id } = await createRecipe(page.request, { title: "Toast", ingredients: ["2 slices of bread"] });
  expect((await page.request.post("/api/planner/tasks/lists", { data: { name: "Groceries" } })).ok()).toBe(true);
  const loaded = page.waitForResponse((r) => r.url().endsWith("/api/planner/tasks") && r.ok());
  await page.goto(`/recipes?p=recipe:${id}`);
  await loaded;
  const recipe = page.getByRole("dialog", { name: "Toast" });
  await expect(recipe).toBeVisible();
  await page.context().setOffline(true);
  await recipe.getByRole("button", { name: "Add to a task list" }).click();
  const list = page.getByRole("dialog", { name: "Add to a task list" }).getByRole("combobox", { name: "List" });
  await expect(list.getByRole("option", { name: "Groceries" })).toBeAttached();
  await page.context().setOffline(false);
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
