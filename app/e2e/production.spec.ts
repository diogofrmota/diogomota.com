import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import sharp from "sharp";
import { checkView } from "./checks";
import { withDatabase } from "./db";
import { expect, test, newUser, signUp, logIn, accountSetting } from "./fixtures";
import { mockBase, userId } from "./shows";
import { isolatedNginx, photoMultipart } from "./nginx";
import { seedLargeDataset } from "./large-dataset";

test.skip(process.env.E2E_PRODUCTION !== "1", "Requires an isolated production build and service worker.");
// The only tests that let the service worker register (playwright.config.ts blocks it for the rest).
test.use({ serviceWorkers: "allow" });

async function controlled(page: import("@playwright/test").Page, route: string) {
  await page.goto(route);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect
    .poll(() => page.evaluate(async (pathname) => !!(await caches.match(location.origin + pathname)), route))
    .toBe(true);
}

test("offline Fitness edits survive Books switching, another app tab, reload and replay once @smoke", async ({
  page,
  context,
}) => {
  const user = newUser();
  await signUp(page, user, "/signup?next=/books");
  await expect(page).toHaveURL("/books");
  const book = await page.request.post("/api/books", { data: { title: "Offline shelf A", author: "Test" } });
  expect(book.status()).toBe(201);
  await controlled(page, "/books");
  await expect(page.getByText("Offline shelf A", { exact: true })).toBeVisible();
  await controlled(page, "/books/library");
  await controlled(page, "/fitness");
  await expect(page.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "250 ml", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter((key) => key.endsWith(":pending"))
          .some((key) => JSON.parse(localStorage.getItem(key)!).mutations.length > 0),
      ),
    )
    .toBe(true);
  await page.goto("/books/library");
  await expect(page.getByText("Offline shelf A", { exact: true })).toBeVisible();
  const another = await context.newPage();
  await another.goto("/fitness");
  await expect(another.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  const simultaneous = await context.newPage();
  await simultaneous.goto("/fitness");
  await expect(simultaneous.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  await simultaneous.close();
  let patches = 0;
  context.on("request", (request) => {
    if (request.method() === "PATCH" && request.url().includes("/api/fitness/days/")) patches++;
  });
  await another.reload();
  await context.setOffline(false);
  await expect
    .poll(async () =>
      // Retrying this read's ECONNRESET never retries the counted mutation.
      (await (await another.request.get("/api/fitness", { maxRetries: 2 })).json()).data.days.some(
        (day: { waterMl: number }) => day.waterMl === 250,
      ),
    )
    .toBe(true);
  expect(patches).toBe(1);
  await context.setOffline(true);
  await page.goto("/books/discover");
  await expect(page.getByRole("heading", { name: "This page isn't available offline" })).toBeVisible();
  // In the site's colors, with a way on: the page again, and home, kept if it was opened.
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(230, 230, 230)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(31, 32, 35)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("href", "/");
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL("/books/discover");
  await expect(page.getByRole("heading", { name: "This page isn't available offline" })).toBeVisible();
  await context.setOffline(false);
  await another.close();
  await page.goto("/fitness");
  await expect(page.locator('data[value="250"]')).toBeVisible();
  expect(patches).toBe(1);
});

test("a change made as the connection goes, the app closed after it, is sent from home once it is back @smoke", async ({
  page,
  context,
}) => {
  await signUp(page, newUser(), "/signup?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  await controlled(page, "/");
  await controlled(page, "/fitness");
  await expect(page.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "250 ml", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 change waiting to be sent." })).toBeVisible();
  await page.goto("/");
  const waiting = page.getByRole("status").filter({ hasText: "1 change in Fitness waiting to be sent." });
  await expect(waiting).toBeVisible();
  await context.setOffline(false);
  await expect(waiting).toBeHidden();
  const days = (await (await page.request.get("/api/fitness")).json()).data.days as { waterMl: number }[];
  expect(days.map((day) => day.waterMl)).toEqual([250]);
});

test("offline, Calendar takes a new event and says it waits, once; home sends it", async ({ page, context }) => {
  await signUp(page, newUser(), "/signup?next=/calendar");
  await expect(page).toHaveURL("/calendar");
  await controlled(page, "/");
  await controlled(page, "/calendar");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Add event", exact: true }).click();
  const form = page.getByRole("dialog", { name: "New Event" });
  await form.getByLabel("Event title", { exact: true }).fill("Dentist");
  // At no time: over by now, it would be folded in the agenda.
  await form.getByRole("switch", { name: "All day" }).check();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const event = page.getByRole("button", { name: /^(\d\d:\d\d )?Dentist,/ });
  await expect(event).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "1 change waiting to be sent." })).toHaveCount(1);
  await page.reload();
  await expect(event).toBeVisible();
  await page.goto("/");
  const waiting = page.getByRole("status").filter({ hasText: "1 change in Planner waiting to be sent." });
  await expect(waiting).toBeVisible();
  await context.setOffline(false);
  await expect(waiting).toBeHidden();
  const events = (await (await page.request.get("/api/planner/events")).json()).data as { title: string }[];
  expect(events.map(({ title }) => title)).toEqual(["Dentist"]);
});

test("multi-year data measurements and quota failure keep pending operations recoverable @smoke", async ({
  page,
  context,
}, testInfo) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  const id = await userId(user.username);
  await seedLargeDataset(id);
  // The recipes are a group's (docs/decisions/0023): creating one brings in the ones kept before it.
  expect((await page.request.post("/api/planner/spaces", { data: {} })).ok()).toBe(true);
  const metrics: Record<string, unknown> = {};
  for (const app of ["fitness", "recipes"]) {
    const measurements = await page.evaluate(async (app) => {
      const start = performance.now();
      const data = await (await fetch(`/api/${app}`)).json();
      const responseMs = performance.now() - start;
      const stringifyStart = performance.now();
      const serialized = JSON.stringify(data);
      return {
        responseMs,
        serializationMs: performance.now() - stringifyStart,
        bytes: new TextEncoder().encode(serialized).byteLength,
      };
    }, app);
    const started = performance.now();
    await controlled(page, `/${app}`);
    if (app === "fitness") await expect(page.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
    // Only the first cards are drawn, the newest: any of them says the list is there.
    else await expect(page.getByRole("button", { name: /^Measured recipe \d+/ }).first()).toBeVisible();
    metrics[app] = { ...measurements, documentAndRenderMs: performance.now() - started };
  }
  // This snapshot exceeded localStorage in the initial measurement. Verify
  // the larger view is now kept in IndexedDB, then inject a real browser
  // quota exception to exercise the independent durable pending journal.
  await expect
    .poll(() =>
      page.evaluate(async (id) => {
        const db = await new Promise<IDBDatabase>((resolve) => {
          const request = indexedDB.open("diogomota-offline-queries-v1", 1);
          request.onsuccess = () => resolve(request.result);
        });
        return new Promise<boolean>((resolve) => {
          const request = db.transaction("snapshots").objectStore("snapshots").get(`diogomota-cache:${id}:recipes:v1`);
          request.onsuccess = () => {
            resolve(
              request.result?.clientState.queries.some(
                (query: { state: { data?: unknown[] } }) => query.state.data?.length === 1000,
              ) ?? false,
            );
            db.close();
          };
        });
      }, id),
    )
    .toBe(true);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException("Injected cache quota failure", "QuotaExceededError");
    };
  });
  await context.setOffline(true);
  await page.getByLabel("Sort", { exact: true }).selectOption({ label: "A–Z" });
  await page.getByRole("button", { name: /^Measured recipe 1(?!\d)/ }).click();
  await page.getByRole("dialog", { name: "Measured recipe 1" }).getByRole("button", { name: "Edit" }).click();
  const form = page.getByRole("dialog", { name: "Edit recipe" });
  await form.getByLabel("Title").fill("Measured recipe one");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter((key) => key.includes(":recipes:") && key.endsWith(":pending"))
          .some((key) => JSON.parse(localStorage.getItem(key)!).mutations.length === 1),
      ),
    )
    .toBe(true);
  await expect(page.getByRole("alert").filter({ hasText: "Offline views could not be saved" })).toBeVisible();
  const storage = await page.evaluate(() => {
    const start = performance.now();
    const bytes = Object.keys(localStorage).reduce(
      (sum, key) => sum + new TextEncoder().encode(localStorage.getItem(key)!).byteLength,
      0,
    );
    return { storedUtf8Bytes: bytes, readAndCountMs: performance.now() - start };
  });
  metrics.storage = storage;
  console.log("S04 measurements", JSON.stringify(metrics));
  await testInfo.attach("S04-measurements.json", {
    body: JSON.stringify(metrics, null, 2),
    contentType: "application/json",
  });
  await page.reload();
  // The change waiting offline, after a reload: on the recipe's card.
  await page.getByLabel("Search your recipes").fill("recipe one");
  await expect(page.getByRole("button", { name: /^Measured recipe one/ })).toBeVisible();
  await context.setOffline(false);
  await expect
    .poll(async () =>
      (await (await page.request.get("/api/recipes")).json()).data.some(
        (recipe: { title: string }) => recipe.title === "Measured recipe one",
      ),
    )
    .toBe(true);
});

test("logging out clears other tabs and private documents; changing the password, or failing to, clears nothing @smoke", async ({
  page,
  context,
}) => {
  const user = newUser();
  await signUp(page, user, "/signup?next=/books");
  await expect(page).toHaveURL("/books");
  await page.request.post("/api/books", { data: { title: "PRIVATE_A_SHOULD_DISAPPEAR" } });
  await controlled(page, "/books");
  const other = await context.newPage();
  await other.goto("/fitness");
  await expect(other.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  await page.goto("/account");
  await page.evaluate(() => localStorage.setItem("diogomota-cache:recovery-sentinel", "pending-work"));
  // A navigation or forged link is not authorization to delete pending work.
  await page.goto("/session-transition?next=/&login=0");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("diogomota-cache:recovery-sentinel"))).toBe("pending-work");
  await page.goto("/account");
  await accountSetting(page, "Password").click();
  const form = page.getByRole("dialog", { name: "Update password" });
  await form.getByLabel("Current password").fill("incorrect password");
  await form.getByLabel("New password", { exact: true }).fill("new correct horse password");
  await form.getByLabel("Confirm new password").fill("new correct horse password");
  await form.getByRole("button", { name: "Change password" }).click();
  await expect(form.getByText("That isn't your current password.")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("diogomota-cache:recovery-sentinel"))).toBe("pending-work");
  await form.getByLabel("Current password").fill(user.password);
  await form.getByLabel("New password", { exact: true }).fill("new correct horse password");
  await form.getByLabel("Confirm new password").fill("new correct horse password");
  await form.getByRole("button", { name: "Change password" }).click();
  // This device stays logged in, with what it kept.
  await expect(form).toBeHidden();
  await expect(page.getByRole("main").getByRole("status").filter({ hasText: "Password changed." })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("diogomota-cache:recovery-sentinel"))).toBe("pending-work");
  await page.getByRole("main").getByRole("button", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(other).toHaveURL("/login");
  expect(await page.evaluate(() => Object.keys(localStorage).some((key) => key.startsWith("diogomota-cache:")))).toBe(
    false,
  );
  expect(await page.evaluate(async () => !!(await caches.match(location.origin + "/books")))).toBe(false);
  await context.setOffline(true);
  await page.goto("/books").catch(() => {});
  await expect(page.getByText("PRIVATE_A_SHOULD_DISAPPEAR")).toHaveCount(0);
  await context.setOffline(false);
  const next = newUser();
  await signUp(page, next, "/signup?next=/books");
  await expect(page).toHaveURL("/books");
  await controlled(page, "/books");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("PRIVATE_A_SHOULD_DISAPPEAR")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Books", exact: true })).toBeVisible();
});

test("a device logged out from another one forgets what it kept, once it reaches the site @smoke", async ({
  page,
  context,
}) => {
  const user = newUser();
  await signUp(page, user, "/signup?next=/books");
  await expect(page).toHaveURL("/books");
  await page.request.post("/api/books", { data: { title: "KEPT_ON_THE_LOST_PHONE" } });
  await controlled(page, "/books");
  await expect(page.getByText("KEPT_ON_THE_LOST_PHONE")).toBeVisible();
  const kept = () =>
    page.evaluate(async () => ({
      page: !!(await caches.match(`${location.origin}/books`)),
      views: Object.keys(localStorage).filter((key) => key.startsWith("diogomota-cache:")).length,
      databases: await new Promise<number>((resolve, reject) => {
        // Every entry of every database of the site's.
        void indexedDB.databases().then(async (all) => {
          let entries = 0;
          for (const { name } of all) {
            const db = await new Promise<IDBDatabase>((opened, failed) => {
              const request = indexedDB.open(name!);
              request.onsuccess = () => opened(request.result);
              request.onerror = () => failed(request.error);
            });
            for (const store of db.objectStoreNames)
              entries += await new Promise<number>((counted, failed) => {
                const request = db.transaction(store).objectStore(store).count();
                request.onsuccess = () => counted(request.result);
                request.onerror = () => failed(request.error);
              });
            db.close();
          }
          resolve(entries);
        }, reject);
      }),
    }));
  expect((await kept()).page).toBe(true);
  await expect.poll(async () => (await kept()).databases).toBeGreaterThan(0);

  await page.goto("about:blank");
  // What changing the password on another device does to this one's login.
  await withDatabase((db) =>
    db.query("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = $1)", [user.username]),
  );
  await page.goto("/books");
  await expect(page).toHaveURL("/?next=%2Fbooks");
  await expect.poll(kept).toEqual({ page: false, views: 0, databases: 0 });
  await context.setOffline(true);
  await page.goto("/books").catch(() => {});
  await expect(page.getByText("KEPT_ON_THE_LOST_PHONE")).toHaveCount(0);
  await context.setOffline(false);
});

test("an app open when its device is logged out from another one goes to log in, and forgets what it kept @smoke", async ({
  page,
}) => {
  const user = newUser();
  await signUp(page, user, "/signup?next=/books");
  await expect(page).toHaveURL("/books");
  await page.request.post("/api/books", { data: { title: "KEPT_ON_THE_LOST_PHONE" } });
  await controlled(page, "/books");
  await expect(page.getByText("KEPT_ON_THE_LOST_PHONE")).toBeVisible();
  await withDatabase((db) =>
    db.query("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE username = $1)", [user.username]),
  );
  // The server hears of this device again with the book's page or, at the latest, a change to its shelf:
  // or before either, with a refresh, when the page is on its way to log in already.
  await page
    .getByText("KEPT_ON_THE_LOST_PHONE")
    .click({ timeout: 5000 })
    .catch(() => {});
  await page
    .getByRole("group", { name: "Shelf" })
    .locator('button[aria-pressed="false"]')
    .first()
    .click({ timeout: 5000 })
    .catch(() => {});
  await expect(page).toHaveURL(/\/login\?/);
  await expect(page.getByLabel("Username or email")).toBeVisible();
  await expect.poll(() => page.evaluate(async () => !!(await caches.match(`${location.origin}/books`)))).toBe(false);
});

test("the built files nginx keeps are the app's own, compressed or not, and a missing one is not found @smoke", async ({
  page,
}) => {
  const html = await (await page.request.get("/")).text();
  const script = html.match(/\/_next\/static\/[^"?]+\.js/)![0];
  const own = await (await page.request.get(script)).body();
  const nginx = await isolatedNginx("");
  try {
    // Each twice: the second is the one kept.
    for (const encoding of ["gzip", "identity", "gzip", "identity"]) {
      const kept = await nginx.get(script, encoding);
      expect(kept.status).toBe(200);
      expect(kept.headers["content-encoding"]).toBe(encoding === "gzip" ? "gzip" : undefined);
      expect(kept.headers["cache-control"]).toContain("immutable");
      expect(kept.headers["strict-transport-security"]).toBeTruthy();
      expect((encoding === "gzip" ? gunzipSync(kept.body) : kept.body).equals(own)).toBe(true);
    }
    expect((await nginx.get("/_next/static/chunks/missing.js", "gzip")).status).toBe(404);
  } finally {
    await nginx.cleanup();
  }
});

test("production nginx and Next accept bounded photos; reject oversized, chunked and malformed bodies @smoke", async ({
  page,
  context,
}) => {
  await signUp(page, newUser(), "/signup?next=/recipes");
  await expect(page).toHaveURL("/recipes");
  expect((await page.request.post("/api/planner/spaces", { data: {} })).ok()).toBe(true);
  const recipe = (
    await (await page.request.post("/api/recipes", { data: { title: "Upload boundaries", servings: 4 } })).json()
  ).data;
  const cookie = (await context.cookies()).map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
  const nginx = await isolatedNginx(cookie);
  try {
    for (const side of [2048, 2600]) {
      const png = await sharp(randomBytes(side * side * 3), { raw: { width: side, height: side, channels: 3 } })
        .png({ compressionLevel: 0 })
        .toBuffer();
      expect(png.length).toBeGreaterThan(10 * 1024 * 1024);
      expect(png.length).toBeLessThan(20 * 1024 * 1024);
      const response = await page.request.post(`/api/recipes/${recipe.id}/photos`, {
        multipart: { photo: { name: "large.png", mimeType: "image/png", buffer: png } },
      });
      expect(response.status(), await response.text()).toBe(201);
      const multipart = photoMultipart(png);
      const proxied = await nginx.request(`/api/recipes/${recipe.id}/photos`, multipart.body, multipart.contentType);
      expect(proxied.status, proxied.body).toBe(201);
    }
    const oversized = await page.request.post(`/api/recipes/${recipe.id}/photos`, {
      multipart: { photo: { name: "huge.png", mimeType: "image/png", buffer: Buffer.alloc(20 * 1024 * 1024 + 1) } },
    });
    expect(oversized.status()).toBe(413);
    const malformed = await page.request.post(`/api/recipes/${recipe.id}/photos`, {
      headers: { "content-type": "multipart/form-data; boundary=broken" },
      data: "not multipart",
    });
    expect(malformed.status()).toBe(400);
    const multipart = photoMultipart(Buffer.alloc(20 * 1024 * 1024 + 1));
    expect(
      (await nginx.request(`/api/recipes/${recipe.id}/photos`, multipart.body, multipart.contentType)).status,
    ).toBe(413);
    expect(
      (await nginx.request(`/api/recipes/${recipe.id}/photos`, multipart.body, multipart.contentType, true)).status,
    ).toBe(413);
    expect(
      (
        await nginx.request(
          `/api/recipes/${recipe.id}/photos`,
          Buffer.from("broken"),
          "multipart/form-data; boundary=broken",
        )
      ).status,
    ).toBe(400);
  } finally {
    await nginx.cleanup();
  }
});

// What Fitness itself does with a journal it can't use, so without the service worker: when a request
// of its fails, it answers with a page of its own ("isn't available offline"), and a test that only
// waits for Fitness then says nothing of why.
test.describe("a journal that can't be used", () => {
  test.use({ serviceWorkers: "block" });

  test("unsupported journals remain unchanged, pause editing, and can be downloaded for recovery @smoke", async ({
    page,
  }) => {
    const user = newUser();
    await signUp(page, user);
    await expect(page).toHaveURL("/");
    const id = await userId(user.username);
    const raw = JSON.stringify({
      format: "future-format-v99",
      mutations: [
        { mutationKey: ["fitness", "unknown-operation"], state: { variables: { privatePendingValue: "recover-me" } } },
      ],
    });
    const key = `diogomota-cache:${id}:fitness:v1:pending`;
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key, raw });
    await page.goto("/fitness");
    await expect(page.getByRole("alert").filter({ hasText: "queue needs recovery" })).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(raw);
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download pending changes" }).click();
    const download = await downloaded;
    expect(download.suggestedFilename()).toBe("diogomota-pending-changes.json");
    const recovered = JSON.parse(await readFile((await download.path())!, "utf8"));
    expect(recovered.entries[key]).toBe(raw);
    expect((await (await page.request.get("/api/fitness")).json()).data.days).toEqual([]);
  });

  test("offline journal discovery failure pauses editing and offers the retained changes for download @smoke", async ({
    page,
  }) => {
    const user = newUser();
    await signUp(page, user);
    await expect(page).toHaveURL("/");
    const id = await userId(user.username);
    const key = `diogomota-cache:${id}:fitness:v1:pending`;
    const raw = JSON.stringify({
      format: "operations-v1",
      mutations: [
        { mutationKey: ["fitness", "change"], state: { status: "pending", variables: { privateValue: "recover-me" } } },
      ],
    });
    // Fail before a journal is claimed, in the outer initialization catch. The
    // warning starts "Editing is paused"; recovery must not depend on its case.
    await page.addInitScript(
      ({ key, raw }) => {
        // Put there as Fitness loads: home, still starting, would send it.
        localStorage.setItem(key, raw);
        // Only the first look for the journals fails: the download looks for them too.
        const keys = Object.keys;
        let failed = false;
        Object.keys = (of: object) => {
          if (of === localStorage && !failed) {
            failed = true;
            throw new DOMException("Local storage unavailable", "SecurityError");
          }
          return keys(of);
        };
      },
      { key, raw },
    );
    await page.goto("/fitness");
    await expect(page.getByRole("alert").filter({ hasText: "Offline storage is unavailable" })).toHaveText(
      "Offline storage is unavailable. Editing is paused to protect your changes.",
    );
    await expect(page.getByRole("button", { name: "250 ml", exact: true })).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBe(raw);
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download pending changes" }).click();
    const download = await downloaded;
    const recovered = JSON.parse(await readFile((await download.path())!, "utf8"));
    expect(recovered.entries[key]).toBe(raw);
    expect((await (await page.request.get("/api/fitness")).json()).data.days).toEqual([]);
  });
});

test("browsers without Web Locks retain connected use and explicitly reject offline edits @smoke", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "locks", { value: undefined }));
  await signUp(page, newUser(), "/signup?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  await expect(page.getByRole("alert").filter({ hasText: "Offline saving is unavailable" })).toBeVisible();
  await expect(page.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "250 ml", exact: true }).click();
  await expect
    .poll(async () =>
      (await (await page.request.get("/api/fitness")).json()).data.days.some(
        (day: { waterMl: number }) => day.waterMl === 250,
      ),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.getByRole("button", { name: "250 ml", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Reconnect before changing data" })).toBeVisible();
  await expect(page.locator('data[value="250"]')).toBeVisible();
});

test("an acknowledged write leaving its view is drained before another journal owner replays it @smoke", async ({
  page,
  context,
}) => {
  await signUp(page, newUser(), "/signup?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  await expect(page.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  let sent!: () => void;
  let release!: () => void;
  let calls = 0;
  const received = new Promise<void>((resolve) => {
    sent = resolve;
  });
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await context.route("**/api/fitness/days/*", async (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    calls++;
    const response = await route.fetch();
    sent();
    await released;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: "250 ml", exact: true }).click();
  await received;
  await page.getByRole("banner").getByRole("link", { name: "Home", exact: true }).click();
  // Books is one of Trackers' tabs: Trackers on home opens on TV Shows.
  await page.getByRole("main").getByRole("link", { name: "Trackers", exact: true }).click();
  await expect(page).toHaveURL("/shows");
  await page.locator('main a[href="/books"]').click();
  await expect(page).toHaveURL("/books");
  release();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage)
          .filter((key) => key.includes(":fitness:") && key.endsWith(":pending"))
          .every((key) => JSON.parse(localStorage.getItem(key)!).mutations.length === 0),
      ),
    )
    .toBe(true);
  await page.goto("/fitness");
  await expect(page.locator('data[value="250"]')).toBeVisible();
  expect(calls).toBe(1);
});

type Network = "up" | "slow" | "hangs" | "proxy only";

/**
 * What the network does with Fitness' page and home's (their data for links
 * too): as usual, slowly, never answering (until `release`), or only nginx
 * answering, as while a deploy restarts the app. The service worker's requests
 * pass here. Each slow answer has its number (x-answer), kept with a page's copy.
 */
async function badNetwork(context: import("@playwright/test").BrowserContext) {
  let network: Network = "up";
  let answers = 0;
  let waiting: (() => void)[] = [];
  await context.route(
    (url) => url.hostname === "localhost" && ["/", "/fitness"].includes(url.pathname),
    async (route) => {
      if (network === "up") return route.continue();
      if (network === "proxy only")
        return route.fulfill({ status: 502, contentType: "text/html", body: "<h1>502 Bad Gateway</h1>" });
      if (network === "hangs") {
        await new Promise<void>((resolve) => waiting.push(resolve));
        return route.continue().catch(() => {});
      }
      const response = await route.fetch();
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.fulfill({ response, headers: { ...response.headers(), "x-answer": String(++answers) } });
    },
  );
  return {
    set: (next: Network) => {
      network = next;
    },
    release: () => {
      for (const resolve of waiting) resolve();
      waiting = [];
    },
  };
}

test("a kept page shows when the network hangs or only the proxy answers, and never instead of an answer @smoke", async ({
  page,
  context,
}) => {
  const user = newUser();
  await signUp(page, user, "/signup?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  await controlled(page, "/fitness");
  await controlled(page, "/");
  const network = await badNetwork(context);
  const answer = async (path: string) => Number((await page.goto(path))!.headers()["x-answer"]);
  const water = page.getByRole("button", { name: "250 ml", exact: true });
  const fitness = page.getByRole("main").getByRole("link", { name: /^Fitness(,|$)/ });

  // Slow is still an answer: the page is the server's each time, and the last one is kept.
  network.set("slow");
  const before = await answer("/fitness");
  const kept = await answer("/fitness");
  expect(kept).toBeGreaterThan(before);
  const keptHome = await answer("/");
  expect(keptHome).toBeGreaterThan(kept);

  network.set("hangs");
  expect(await answer("/fitness")).toBe(kept);
  await expect(water).toBeVisible();
  // The server's answer to that, too late to show, isn't kept.
  network.release();
  expect(await answer("/")).toBe(keptHome);
  await fitness.click();
  await expect(page).toHaveURL("/fitness");
  await expect(water).toBeVisible();

  network.set("proxy only");
  expect(await answer("/")).toBe(keptHome);
  await fitness.click();
  await expect(page).toHaveURL("/fitness");
  await expect(water).toBeVisible();
  expect(await answer("/fitness")).toBe(kept);
  // Nothing kept: what there is.
  expect((await page.goto("/fitness/stats"))!.status()).toBe(200);
  await page.evaluate(async () => {
    for (const name of await caches.keys()) await (await caches.open(name)).delete(`${location.origin}/fitness`);
  });
  expect((await page.goto("/fitness"))!.status()).toBe(502);

  // The network is back: at once, and a session that ended goes to log in, whatever is kept.
  network.set("slow");
  expect(await answer("/fitness")).toBeGreaterThan(keptHome);
  network.set("up");
  await context.clearCookies();
  await page.goto("/fitness");
  await expect(page).toHaveURL("/?next=%2Ffitness");
});

test("a page kept for an account isn't shown once the account is cleared while the network hangs @smoke", async ({
  page,
  context,
}) => {
  await signUp(page, newUser(), "/signup?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  await controlled(page, "/fitness");
  const network = await badNetwork(context);
  const other = await context.newPage();
  await other.goto("/about");
  network.set("hangs");
  const asked = context.waitForEvent("request", (request) => new URL(request.url()).pathname === "/fitness");
  const opening = page.goto("/fitness");
  await asked;
  // As logging out does (QueryProvider, clearOfflineData).
  await other.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => resolve();
        navigator.serviceWorker.controller!.postMessage({ type: "CLEAR_ACCOUNT" }, [channel.port2]);
      }),
  );
  await context.clearCookies();
  // Past the worker's patience: still waiting, with nothing of that account's on screen.
  await other.waitForTimeout(6000);
  expect(await other.evaluate(async () => !!(await caches.match(`${location.origin}/fitness`)))).toBe(false);
  network.set("up");
  network.release();
  await opening;
  await expect(page).toHaveURL("/?next=%2Ffitness");
});

test("an app opened by tapping it on home, and never loaded by its address, opens offline @smoke", async ({
  page,
  context,
}) => {
  await signUp(page, newUser());
  await expect(page).toHaveURL("/");
  await controlled(page, "/");
  await page
    .getByRole("main")
    .getByRole("link", { name: /^Fitness(,|$)/ })
    .click();
  await expect(page).toHaveURL("/fitness");
  const water = page.getByRole("button", { name: "250 ml", exact: true });
  await expect(water).toBeVisible();
  await expect.poll(() => page.evaluate(async () => !!(await caches.match(location.origin + "/fitness")))).toBe(true);
  // Its scripts are kept along with it: the page works, not only shows.
  await page.waitForLoadState("networkidle");
  await context.setOffline(true);
  await page.goto("/fitness");
  await expect(water).toBeVisible();
  await water.click();
  await expect(page.locator('data[value="250"]')).toBeVisible();
});

test("Log out says which changes aren't saved yet, and keeps them for the next login or deletes them", async ({
  page,
  context,
}) => {
  const user = newUser();
  await signUp(page, user, "/signup?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  const waiting = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.endsWith(":pending"))
        .reduce((all, key) => all + JSON.parse(localStorage.getItem(key)!).mutations.length, 0),
    );
  // The server can't be reached for changes, only for pages.
  const unreachable = async () => {
    await context.route("**/api/fitness/days/**", (route) => route.abort("internetdisconnected"));
    await page.goto("/fitness");
    await page.getByRole("button", { name: "250 ml", exact: true }).click();
    await expect.poll(waiting).toBe(1);
    await page.goto("/account");
    await page.getByRole("button", { name: "Log out", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Changes not saved yet" });
    await expect(dialog).toContainText("1 change in Fitness is only on this device.");
    return dialog;
  };
  const water = async () =>
    (await (await page.request.get("/api/fitness")).json()).data.days.reduce(
      (all: number, day: { waterMl: number }) => all + day.waterMl,
      0,
    );

  await (await unreachable()).getByRole("button", { name: "Log out and keep" }).click();
  await expect(page).toHaveURL("/");
  expect(await waiting()).toBe(1);
  await context.unroute("**/api/fitness/days/**");
  await logIn(page, user.username, user.password, "/login?next=/fitness");
  await expect(page).toHaveURL("/fitness");
  await expect.poll(water).toBe(250);
  await expect.poll(waiting).toBe(0);

  await (await unreachable()).getByRole("button", { name: "Log out and delete" }).click();
  await expect(page).toHaveURL("/");
  expect(await waiting()).toBe(0);
  await context.unroute("**/api/fitness/days/**");
  await logIn(page, user.username, user.password, "/login?next=/fitness");
  await expect(page.getByRole("button", { name: "250 ml", exact: true })).toBeVisible();
  expect(await water()).toBe(250);
});

test("the Library offers alerts of new episodes, with a show being watched and notifications off, and turns them on", async ({
  page,
  context,
}) => {
  // A browser that hasn't been asked yet, and says yes: the tests' own refuses them.
  await page.addInitScript(() => {
    let permission = "default";
    Object.defineProperty(Notification, "permission", { get: () => permission });
    Notification.requestPermission = async () => (permission = "granted") as NotificationPermission;
    const device = { endpoint: "https://fcm.googleapis.com/fcm/send/e2e", keys: { p256dh: "key", auth: "auth" } };
    PushManager.prototype.getSubscription = async () => null;
    PushManager.prototype.subscribe = async () =>
      ({ toJSON: () => device, unsubscribe: async () => true }) as unknown as PushSubscription;
  });
  // Not to the server, which would send its first message to Google.
  const devices: unknown[] = [];
  await context.route("**/api/planner/notifications/devices", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    devices.push(route.request().postDataJSON());
    return route.fulfill({ json: { data: null } });
  });
  await signUp(page, newUser(), "/signup?next=/shows");
  await expect(page).toHaveURL("/shows");
  await controlled(page, "/shows");
  const alerts = page.getByRole("region", { name: "New episode alerts" });
  const add = { type: "tv", tmdbId: mockBase + 101 };
  await page.request.post("/api/shows/library", { data: { ...add, status: "planned" } });
  await page.reload();
  await expect(page.getByRole("button", { name: /^Harbor Lights,/ })).toBeVisible();
  await expect(alerts).toHaveCount(0);

  await page.request.patch(`/api/shows/library/tv/${add.tmdbId}`, { data: { status: "watching" } });
  await page.reload();
  await expect(alerts).toContainText("Know when a new episode is out");
  await checkView(page, "the Library, with alerts to turn on");
  await alerts.getByRole("button", { name: "Turn on" }).click();
  await expect(alerts).toContainText("You’ll be told of new episodes on this device.");
  expect(devices).toEqual([
    { endpoint: "https://fcm.googleapis.com/fcm/send/e2e", keys: { p256dh: "key", auth: "auth" } },
  ]);
});
