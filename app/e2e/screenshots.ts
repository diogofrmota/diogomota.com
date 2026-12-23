import { randomUUID } from "node:crypto";
import path from "node:path";
import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";
import sharp from "sharp";
import { expect, newUser, signUp, test } from "./fixtures";
import { withDatabase } from "./db";
import { mockBase, otherPerson, userId } from "./shows";
import { allDayInstants, datePlus, localInstants, localParts } from "../lib/calendar";

// The front page's pictures of the apps (components/site/screenshots): the real
// apps, on a phone, in Light, with a made-up couple's things in them. Not a
// test: `npm run screenshots` takes them again, after the apps' look changes.
// Everything in them is made up or in the public domain, and the posters,
// covers and photos are drawn here, so nobody else's artwork is on the site.

const folder = path.join(__dirname, "..", "components", "site", "screenshots");
const size = { width: 390, height: 600 };

// As a visitor's phone: sharp, and without a test's grey posters.
test.use({ viewport: size, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

const today = localParts(new Date()).date;
const at = (days: number, time: string) => localInstants(datePlus(today, days), time)[0];

async function post<T = { id: string }>(request: APIRequestContext, url: string, data: object): Promise<T> {
  const response = await request.post(url, { data });
  expect(response.status(), `${url} ${JSON.stringify(data)} ${await response.text()}`).toBeLessThan(300);
  return (await response.json()).data;
}

async function shoot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId("skeleton").filter({ visible: true })).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  // Nothing focused, and no toast over it.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await sharp(await page.screenshot())
    .webp({ quality: 82 })
    .toFile(path.join(folder, `${name}.webp`));
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** Words in lines of at most `length` letters. */
function lines(text: string, length: number) {
  return text.split(" ").reduce<string[]>((all, word) => {
    const last = all.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= length) all[all.length - 1] = `${last} ${word}`;
    else all.push(word);
    return all;
  }, []);
}

type Art = { title: string; by?: string; colors: [string, string, string]; shape: "sun" | "hills" | "rings" | "bars" };

/** A poster or a book's cover: its title over a shape, in its colors. */
function poster({ title, by = "", colors: [back, front, ink], shape }: Art) {
  const shapes = {
    sun: `<circle cx="171" cy="300" r="105" fill="${front}"/><rect y="330" width="342" height="183" fill="${back}"/><path d="M0 345h342M0 375h342M0 405h342" stroke="${front}" stroke-width="6"/>`,
    hills: `<circle cx="250" cy="215" r="38" fill="${ink}" opacity=".85"/><path d="M0 400 90 270l70 85 80-120 102 165v113H0z" fill="${front}"/><path d="M0 450l120-90 100 70 122-60v143H0z" fill="${front}" opacity=".55"/>`,
    rings: [130, 100, 70, 40]
      .map((r) => `<circle cx="171" cy="330" r="${r}" fill="none" stroke="${front}" stroke-width="14"/>`)
      .join(""),
    bars: [0, 1, 2, 3, 4, 5]
      .map(
        (i) =>
          `<rect x="${24 + i * 50}" y="${430 - [120, 200, 150, 240, 170, 100][i]}" width="36" height="${[120, 200, 150, 240, 170, 100][i]}" fill="${front}"/>`,
      )
      .join(""),
  };
  const words = lines(title.toUpperCase(), 11)
    .map((line, i) => `<text x="26" y="${66 + i * 44}">${escape(line)}</text>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513" viewBox="0 0 342 513"><rect width="342" height="513" fill="${back}"/>${shapes[shape]}<g fill="${ink}" font-family="Arial, sans-serif" font-weight="800" font-size="${title.split(" ").some((word) => word.length > 9) ? 34 : 38}">${words}</g><text x="26" y="485" fill="${ink}" font-family="Arial, sans-serif" font-size="22">${escape(by)}</text></svg>`;
}

/** A dish from above, on its plate. */
function dish(table: string, plate: string, food: string, bits: string[]) {
  const pieces = Array.from({ length: 34 }, (_, i) => {
    const angle = i * 2.4;
    const far = 26 * Math.sqrt(i);
    const color = bits[i % bits.length];
    return `<ellipse cx="${600 + far * Math.cos(angle)}" cy="${450 + far * Math.sin(angle)}" rx="${26 + (i % 3) * 6}" ry="${15 + (i % 4) * 4}" fill="${color}" transform="rotate(${(i * 47) % 180} ${600 + far * Math.cos(angle)} ${450 + far * Math.sin(angle)})"/>`;
  }).join("");
  return sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="${table}"/><ellipse cx="612" cy="470" rx="370" ry="370" opacity=".18"/><circle cx="600" cy="450" r="360" fill="${plate}"/><circle cx="600" cy="450" r="285" fill="none" stroke="#000" stroke-opacity=".08" stroke-width="6"/><circle cx="600" cy="450" r="235" fill="${food}"/>${pieces}</svg>`,
    ),
  )
    .jpeg({ quality: 90 })
    .toBuffer();
}

const svg = (body: string) => ({
  contentType: "image/svg+xml",
  headers: { "Access-Control-Allow-Origin": "*" },
  body,
});

test("Planner", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const ana = { ...newUser(), name: "Ana" };
  await signUp(page, ana, "/signup?next=/calendar");
  await page.getByRole("button", { name: "Create a group" }).click();
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  const space = (await (await page.request.get("/api/planner/spaces")).json()).data;
  const rui = await otherPerson(browser);
  await withDatabase((db) => db.query("UPDATE users SET name = 'Rui' WHERE id = $1", [rui.id]));
  const { code } = await post<{ code: string }>(page.request, `/api/planner/spaces/${space.id}/invites`, {});
  await post(rui.page.request, "/api/planner/spaces/join", { code });
  await rui.context.close();
  const anaId = await userId(ana.username);

  const events: [number, string, string, string, string[]][] = [
    [-9, "19:00", "20:00", "Yoga", [anaId]],
    [-7, "20:30", "22:30", "Dinner with Marta", []],
    [-5, "18:30", "19:30", "Football", [rui.id]],
    [-3, "09:00", "10:00", "Dentist", [rui.id]],
    [-2, "19:00", "20:00", "Yoga", [anaId]],
    [0, "13:00", "14:00", "Lunch with mum", [anaId]],
    [0, "20:30", "22:30", "Cinema", []],
    [1, "18:30", "19:30", "Football", [rui.id]],
    [3, "11:00", "12:30", "Farmers' market", []],
    [5, "19:00", "20:00", "Yoga", [anaId]],
    [6, "21:00", "23:00", "Concert", []],
  ];
  for (const [day, from, to, title, assigneeIds] of events)
    await post(page.request, "/api/planner/events", {
      title,
      startsAt: at(day, from),
      endsAt: at(day, to),
      isGroup: assigneeIds.length === 0,
      assigneeIds,
    });
  await post(page.request, "/api/planner/events", {
    title: "Weekend in Porto",
    ...allDayInstants(datePlus(today, 7), datePlus(today, 9)),
    allDay: true,
    isGroup: true,
  });
  await page.goto("/calendar");
  await expect(page.getByText("Cinema").first()).toBeVisible();
  await shoot(page, "calendar");

  const home = await post(page.request, "/api/planner/tasks/lists", { name: "Home" });
  for (const name of ["Trip to Porto", "Garden"]) await post(page.request, "/api/planner/tasks/lists", { name });
  for (const task of [
    { title: "Water the plants", dueDate: today, repeat: "weekly", assigneeIds: [anaId] },
    { title: "Pay the electricity bill", dueDate: today, repeat: "monthly", assigneeIds: [rui.id] },
    { title: "Book the train to Porto", dueDate: datePlus(today, 2), assigneeIds: [anaId, rui.id] },
    { title: "Fix the kitchen tap", assigneeIds: [rui.id] },
    { title: "Choose a paint for the bedroom", assigneeIds: [] },
    { title: "Call the vet about Mia", dueDate: datePlus(today, 4), assigneeIds: [anaId] },
  ])
    await post(page.request, `/api/planner/tasks/lists/${home.id}/tasks`, task);
  await page.goto("/tasks");
  await expect(page.getByRole("checkbox", { name: "Water the plants" })).toBeVisible();
  await shoot(page, "tasks");

  const recipes: [string, string[], Promise<Buffer>][] = [
    ["Caldo verde", ["Soup"], dish("#7a4f35", "#f7f1e6", "#d9c98a", ["#4d7a3a", "#6b9a4b", "#a5432e", "#8fb465"])],
    ["Tomato risotto", ["Dinner"], dish("#dfe5ea", "#ffffff", "#e2682f", ["#f0a04b", "#c93a22", "#f6c886", "#4f8a3d"])],
    [
      "Lemon and pea pasta",
      ["Quick"],
      dish("#3f5d56", "#f4f1ea", "#f3dc83", ["#f8e9a9", "#7fae4a", "#eecb55", "#5e943b"]),
    ],
    [
      "Blueberry pancakes",
      ["Breakfast"],
      dish("#e9d8c4", "#ffffff", "#dba55a", ["#e9bd78", "#3e4a86", "#c98a3c", "#565fa6"]),
    ],
  ];
  for (const [title, tags, photo] of recipes) {
    const recipe = await post(page.request, "/api/recipes", {
      title,
      tags,
      servings: 2,
      ingredients: ["200 g rice"],
      steps: ["Cook it."],
      isFavourite: title === "Caldo verde",
    });
    const added = await page.request.post(`/api/recipes/${recipe.id}/photos`, {
      multipart: { photo: { name: "dish.jpg", mimeType: "image/jpeg", buffer: await photo } },
    });
    expect(added.status()).toBe(201);
  }
  await page.goto("/recipes");
  await expect(page.getByText("Blueberry pancakes").first()).toBeVisible();
  await shoot(page, "recipes");
});

test("Trackers", async ({ page, context }) => {
  test.setTimeout(120_000);
  const user = { ...newUser(), name: "Ana" };
  await signUp(page, user, "/signup?next=/movies");
  await expect(page).toHaveURL("/movies");

  // Films in the public domain, over the fake TMDB's.
  type Film = Art & { year: number; status: "watching" | "planned" | "completed" };
  const films: Film[] = [
    { title: "Metropolis", year: 1927, status: "watching", colors: ["#1f2a44", "#d9a441", "#f7e9c8"], shape: "bars" },
    {
      title: "A Trip to the Moon",
      year: 1902,
      status: "watching",
      colors: ["#123a4a", "#e9e2c4", "#f5f0dc"],
      shape: "sun",
    },
    { title: "Nosferatu", year: 1922, status: "planned", colors: ["#2b1b2e", "#a63d40", "#f3d9c9"], shape: "hills" },
    { title: "The General", year: 1926, status: "planned", colors: ["#c9583a", "#7e2f22", "#fff0dc"], shape: "rings" },
    { title: "Safety Last!", year: 1923, status: "planned", colors: ["#e8c25a", "#2f4858", "#22313c"], shape: "bars" },
    { title: "The Kid", year: 1921, status: "watching", colors: ["#7fa99b", "#f2ead3", "#1d3530"], shape: "sun" },
  ];
  const id = (i: number) => mockBase + 301 + i;
  await drawPosters(context, new Map(films.map((film, i) => [`${id(i)}`, { ...film, by: String(film.year) }])));
  for (const [i, film] of films.entries())
    await post(page.request, "/api/shows/library", { type: "movie", tmdbId: id(i), status: film.status });
  await withDatabase(async (db) => {
    for (const [i, film] of films.entries())
      await db.query("UPDATE shows SET title = $1, year = $2, poster_url = $3 WHERE type = 'movie' AND tmdb_id = $4", [
        film.title,
        film.year,
        `/${id(i)}.jpg`,
        id(i),
      ]);
  });
  await page.goto("/movies");
  await expect(page.getByText("Metropolis").first()).toBeVisible();
  await shoot(page, "shows");

  // Books in the public domain too.
  type Read = Art & { shelf: string; totalPages: number; pagesRead: number };
  const books: Read[] = [
    {
      title: "Emma",
      by: "Jane Austen",
      shelf: "currently-reading",
      totalPages: 474,
      pagesRead: 212,
      colors: ["#e7b7a5", "#8c3b3b", "#4a1f24"],
      shape: "rings",
    },
    {
      title: "The Time Machine",
      by: "H. G. Wells",
      shelf: "currently-reading",
      totalPages: 118,
      pagesRead: 95,
      colors: ["#18324a", "#e08e45", "#fbe8c8"],
      shape: "sun",
    },
    {
      title: "Dracula",
      by: "Bram Stoker",
      shelf: "want-to-read",
      totalPages: 418,
      pagesRead: 0,
      colors: ["#231f2e", "#b23a48", "#f1dfd1"],
      shape: "hills",
    },
    {
      title: "Treasure Island",
      by: "R. L. Stevenson",
      shelf: "want-to-read",
      totalPages: 292,
      pagesRead: 0,
      colors: ["#2d7f86", "#f0cf7b", "#fdf4dc"],
      shape: "hills",
    },
    {
      title: "Frankenstein",
      by: "Mary Shelley",
      shelf: "want-to-read",
      totalPages: 280,
      pagesRead: 0,
      colors: ["#4b5d43", "#c8d18b", "#f3f3dc"],
      shape: "bars",
    },
    {
      title: "Walden",
      by: "H. D. Thoreau",
      shelf: "currently-reading",
      totalPages: 352,
      pagesRead: 60,
      colors: ["#cfe0d4", "#3d6b57", "#21392f"],
      shape: "sun",
    },
  ];
  await context.route("https://covers.openlibrary.org/**", (route) => {
    const cover = Number(
      route
        .request()
        .url()
        .match(/id\/(\d+)-/)?.[1],
    );
    return route.fulfill(svg(poster(books[cover - 1])));
  });
  for (const [i, { title, by, shelf, totalPages, pagesRead }] of books.entries())
    await post(page.request, "/api/books", {
      catalogId: `OL${i + 1}W`,
      title,
      author: by,
      coverId: i + 1,
      totalPages,
      pagesRead,
      shelf,
    });
  await page.goto("/books");
  await expect(page.getByText("Emma").first()).toBeVisible();
  await shoot(page, "books");
});

/** TMDB's posters, drawn: by the number in their address. */
async function drawPosters(context: BrowserContext, art: Map<string, Art>) {
  await context.route("https://image.tmdb.org/**", (route) => {
    const film = art.get(
      route
        .request()
        .url()
        .match(/(\d+)\.jpg/)?.[1] ?? "",
    );
    return film ? route.fulfill(svg(poster(film))) : route.fallback();
  });
}

test("Fitness", async ({ page }) => {
  await signUp(page, { ...newUser(), name: "Ana" }, "/signup?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  const routine = await post(page.request, "/api/fitness/routines", {
    name: "Push day",
    exercises: [
      { name: "Bench press", sets: 3, reps: 8 },
      { name: "Shoulder press", sets: 3, reps: 10 },
      { name: "Dips", sets: 2, reps: 12 },
    ],
  });
  const sets = (weightKg: number, reps: number, count = 3, done = count) =>
    Array.from({ length: count }, (_, i) => ({ reps, weightKg, done: i < done }));
  for (const ago of [14, 7])
    await post(page.request, "/api/fitness/workouts", {
      date: datePlus(today, -ago),
      name: "Push day",
      routineId: routine.id,
      exercises: [
        { id: randomUUID(), name: "Bench press", sets: sets(ago === 7 ? 42.5 : 40, 8) },
        { id: randomUUID(), name: "Shoulder press", sets: sets(22.5, 10) },
      ],
    });
  for (const [ago, distanceM, durationS] of [
    [1, 5200, 1640],
    [4, 6100, 1985],
  ])
    await post(page.request, "/api/fitness/runs", { date: datePlus(today, -ago), distanceM, durationS });
  const allowed = await page.request.patch("/api/fitness/health-consent", { data: { allowed: true } });
  expect(allowed.ok(), await allowed.text()).toBe(true);
  const supplement = await post(page.request, "/api/fitness/supplements", { name: "Vitamin D" });
  await post(page.request, "/api/fitness/supplements", { name: "Creatine" });
  for (let ago = 0; ago < 14; ago++) {
    const day = await page.request.patch(`/api/fitness/days/${datePlus(today, -ago)}`, {
      data: {
        steps: [7450, 9120, 10480, 6230, 11200, 8740, 9900][ago % 7],
        waterMl: [1500, 2000, 2250, 1750, 2000, 2500, 1750][ago % 7],
        weightKg: 64 + ago * 0.1,
        taken: [supplement.id],
      },
    });
    expect(day.ok(), await day.text()).toBe(true);
  }
  await page.goto("/fitness/workouts");
  await expect(page.getByText("Push day").first()).toBeVisible();
  await shoot(page, "fitness");
});
