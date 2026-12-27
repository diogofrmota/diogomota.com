import { randomUUID } from "node:crypto";
import { mkdir, stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import sharp from "sharp";
import { afterAll, expect, it, vi } from "vitest";
import { getPool } from "../lib/db";
import { createGroup, groupContents, inGroup } from "../lib/groups";
import { HttpError } from "../lib/http";
import { importRecipe } from "../lib/recipe-import";
import { processPhoto } from "../lib/recipe-photos";
import { binDays, recipeLimits } from "../lib/recipe-types";
import {
  addPhoto,
  canSeePhoto,
  createRecipe,
  deleteFromBin,
  deleteRecipe,
  emptyOldBins,
  exportRecipes,
  listBin,
  listRecipes,
  readRecipe,
  restoreRecipe,
  updateRecipe,
} from "../lib/recipes";
import { recipeCreate } from "../lib/schemas";
import { assertTestIsolation } from "../e2e/isolation";

// The Recipes app's rules that need the database: nobody's change lost, the bin,
// the limits of a group, and a recipe read from a link.

assertTestIsolation();
const servers: Server[] = [];
afterAll(async () => {
  for (const server of servers) server.close();
  await getPool().end();
});

async function group() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return { id, groupId: (await createGroup(id)).id };
}
const recipe = (fields: object = {}) =>
  recipeCreate.parse({ title: "Soup", servings: 4, ingredients: ["1 onion", "1 l water"], ...fields });
const refusal = (done: Promise<unknown>) =>
  done.then(
    () => null,
    (error: HttpError) => ({ status: error.status, message: error.message }),
  );
const photoFile = (id: string) => path.join(process.env.RECIPE_PHOTO_DIR!, `${id}.webp`);
const exists = (file: string) =>
  stat(file).then(
    () => true,
    () => false,
  );
const smallPhoto = async () =>
  processPhoto(
    await sharp({ create: { width: 40, height: 30, channels: 3, background: "#c33" } })
      .png()
      .toBuffer(),
  );

it("a photo is only opened as what cameras and browsers save, whatever its name says", async () => {
  const picture = sharp({ create: { width: 40, height: 30, channels: 3, background: "#c33" } });
  for (const format of ["jpeg", "png", "webp", "gif", "avif"] as const)
    expect(await processPhoto(await picture.clone().toFormat(format).toBuffer())).toMatchObject({
      width: 40,
      height: 30,
    });
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="9" height="9"/></svg>',
  );
  for (const file of [svg, await picture.clone().tiff().toBuffer()])
    await expect(processPhoto(file)).rejects.toThrow("isn't a photo that can be read");
});

it("a new recipe says how many it serves", () => {
  expect(recipeCreate.safeParse({ title: "Soup" }).success).toBe(false);
});

it("two who add an ingredient at once both have theirs; the same line changed twice is refused, with nothing lost", async () => {
  const { id: user } = await group();
  const { id } = await createRecipe(user, recipe());
  const was = { ingredients: ["1 onion", "1 l water"], servings: 4 };
  await Promise.all(
    ["Salt", "Pepper"].map((more) => updateRecipe(user, id, { ingredients: ["1 onion", "1 l water", more], was })),
  );
  const both = (await readRecipe(user, id)).ingredients;
  expect(both.slice(0, 2)).toEqual(was.ingredients);
  expect(new Set(both.slice(2))).toEqual(new Set(["Salt", "Pepper"]));
  // Sent again, its answer lost.
  await updateRecipe(user, id, { ingredients: ["1 onion", "1 l water", "Salt"], was });
  expect((await readRecipe(user, id)).ingredients).toEqual(both);

  await updateRecipe(user, id, {
    ingredients: ["2 onions", ...both.slice(1)],
    was: { ingredients: both, servings: 4 },
  });
  expect(
    await refusal(updateRecipe(user, id, { title: "Broth", ingredients: ["3 onions", "1 l water"], was })),
  ).toEqual({ status: 409, message: "Someone else has changed the ingredients too." });
  expect(await readRecipe(user, id)).toMatchObject({ title: "Soup", ingredients: ["2 onions", ...both.slice(1)] });
  // From a release before this: as it was then.
  expect((await updateRecipe(user, id, { ingredients: ["Water"] })).ingredients).toEqual(["Water"]);
});

it("a deleted recipe is in its group's bin with its photos, and comes back whole", async () => {
  const { id: user, groupId } = await group();
  const other = await group();
  const { id } = await createRecipe(user, recipe());
  const photoId = (await addPhoto(user, id, await smallPhoto())).photos[0].id;
  await deleteRecipe(user, id);
  expect(await refusal(deleteRecipe(user, id))).toMatchObject({ status: 404 });
  expect(await listRecipes(user)).toEqual([]);
  expect(await refusal(readRecipe(user, id))).toMatchObject({ status: 404 });
  expect(await refusal(updateRecipe(user, id, { title: "x" }))).toMatchObject({
    status: 404,
    message: expect.stringContaining("bin"),
  });
  expect(await refusal(addPhoto(user, id, await smallPhoto()))).toMatchObject({ status: 404 });
  expect(await canSeePhoto(user, photoId)).toBe(false);
  expect(await groupContents(user, groupId)).toMatchObject({ recipes: 0 });
  expect(await listBin(user)).toMatchObject([{ id, title: "Soup", photos: 1 }]);
  // Download my data has it, saying it is deleted.
  expect(await inGroup(user, (db, { id }) => exportRecipes(db, user, id))).toMatchObject([
    { id, deletedAt: expect.any(Date), photos: [{ id: photoId }] },
  ]);
  // Nobody else's bin.
  expect(await listBin(other.id)).toEqual([]);
  expect(await refusal(restoreRecipe(other.id, id))).toMatchObject({ status: 404 });
  expect(await refusal(deleteFromBin(other.id, id))).toMatchObject({ status: 404 });

  expect(await restoreRecipe(user, id)).toMatchObject({ id, photos: [{ id: photoId }] });
  expect(await restoreRecipe(user, id)).toMatchObject({ id });
  expect(await canSeePhoto(user, photoId)).toBe(true);
  expect(await listBin(user)).toEqual([]);
  // Only what is in the bin can be deleted for good.
  expect(await refusal(deleteFromBin(user, id))).toMatchObject({ status: 404 });
});

it("a recipe leaves the bin for good after 30 days, or when told to, its photos' files too", async () => {
  const { id: user } = await group();
  await mkdir(process.env.RECIPE_PHOTO_DIR!, { recursive: true });
  const [old, recent, told] = await Promise.all(
    ["Old", "Recent", "Told"].map(async (title) => {
      const { id } = await createRecipe(user, recipe({ title }));
      const photo = (await addPhoto(user, id, await smallPhoto())).photos[0].id;
      await deleteRecipe(user, id);
      return { id, photo };
    }),
  );
  const daysAgo = (id: string, days: number) =>
    getPool().query("UPDATE recipes SET deleted_at = now() - make_interval(days => $2, hours => 1) WHERE id = $1", [
      id,
      days,
    ]);
  await daysAgo(old.id, binDays);
  await daysAgo(recent.id, binDays - 1);
  // Not shown in its last hour before the clean-up either.
  expect((await listBin(user)).map(({ title }) => title)).toEqual(["Told", "Recent"]);
  expect(await emptyOldBins()).toBe(1);
  await deleteFromBin(user, told.id);
  expect(await Promise.all([old, recent, told].map(({ photo }) => exists(photoFile(photo))))).toEqual([
    false,
    true,
    false,
  ]);
  expect((await listBin(user)).map(({ id }) => id)).toEqual([recent.id]);
});

it("a group's recipes and photos have a limit, the bin's counted, which two at once can't both pass", async () => {
  const { id: user, groupId } = await group();
  await getPool().query(
    `INSERT INTO recipes (user_id, space_id, title, deleted_at)
     SELECT $1, $2, 'Many', CASE WHEN n = 1 THEN now() END FROM generate_series(1, $3) n`,
    [user, groupId, recipeLimits.groupRecipes - 1],
  );
  const added = await Promise.all([1, 2, 3].map(() => refusal(createRecipe(user, recipe({ id: randomUUID() })))));
  expect(added.filter((error) => !error)).toHaveLength(1);
  expect(added.find(Boolean)).toEqual({ status: 409, message: expect.stringContaining("2,000 recipes") });

  const mine = (await listRecipes(user)).find(({ title }) => title === "Soup")!;
  // One that is there, sent again, isn't one more.
  expect(await createRecipe(user, recipe({ id: mine.id }))).toMatchObject({ id: mine.id });
  await getPool().query(
    `INSERT INTO recipe_photos (recipe_id, position, width, height)
     SELECT (SELECT id FROM recipes WHERE space_id = $1 AND deleted_at IS NOT NULL), n, 1, 1 FROM generate_series(1, $2) n`,
    [groupId, recipeLimits.groupPhotos - 1],
  );
  const photo = await smallPhoto();
  const photos = await Promise.all([1, 2, 3].map(() => refusal(addPhoto(user, mine.id, photo))));
  expect(photos.filter((error) => !error)).toHaveLength(1);
  expect(photos.find(Boolean)).toEqual({ status: 409, message: expect.stringContaining("1,000 photos") });
});

it("a recipe is read from a link, or says why it can't be", async () => {
  // https://local-<port>.test is this test's own server (lib/safe-fetch.ts).
  vi.stubEnv("E2E_TEST_HOOKS", "1");
  vi.stubEnv("AUTH_URL", "http://localhost:3000");
  const server = createServer((request, response) => {
    if (request.url === "/blocked") return response.writeHead(403).end();
    if (request.url === "/gone") return response.writeHead(404).end();
    if (request.url === "/inside") return response.writeHead(302, { Location: "https://169.254.169.254/" }).end();
    if (request.url !== "/soup") return response.end("<p>Hello");
    response.setHeader("Content-Type", "text/html; charset=iso-8859-1");
    const data = { "@type": "Recipe", name: "Feijão", recipeYield: "6", recipeIngredient: ["1 kg feijão"] };
    response.end(Buffer.from(`<script type="application/ld+json">${JSON.stringify(data)}</script>`, "latin1"));
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const site = `https://local-${(server.address() as AddressInfo).port}.test`;
  expect(await importRecipe(`${site}/soup`)).toEqual({
    title: "Feijão",
    servings: 6,
    ingredients: ["1 kg feijão"],
    steps: [],
    notes: "",
    tags: [],
    sourceUrl: `${site}/soup`,
  });
  for (const [page, message] of [
    ["blocked", "didn't let"],
    ["gone", "no page"],
    ["inside", "can't be opened"],
    ["hello", "No recipe"],
  ])
    expect(await refusal(importRecipe(`${site}/${page}`))).toEqual({
      status: 422,
      message: expect.stringContaining(message),
    });
  expect(await refusal(importRecipe("https://127.0.0.1/"))).toMatchObject({ status: 422 });
});
