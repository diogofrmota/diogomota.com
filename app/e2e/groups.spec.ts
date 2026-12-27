import type { Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { expect, newUser, openGroupSettings, signUp, test } from "./fixtures";
import { withDatabase } from "./db";
import { initials } from "../lib/names";
import type { Group } from "../lib/group-types";

const base = "/api/planner/spaces";
const contextOptions = () => ({ extraHTTPHeaders: { "X-Forwarded-For": `10.${[...randomBytes(3)].join(".")}` } });
async function register(page: Page) {
  const user = newUser();
  await signUp(page, user, "/signup?next=/calendar");
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  return user;
}
/** The group Planner made as it first opened: of one's own, with no name. */
async function own(page: Page) {
  return (await (await page.request.get(base)).json()).data as Group;
}
/** The group's settings (/planner/settings). */
async function settings(page: Page) {
  await openGroupSettings(page);
  await expect(page.getByRole("region", { name: "Members" })).toBeVisible();
}
async function generate(page: Page, id: string) {
  const response = await page.request.post(`${base}/${id}/invites`, { data: {} });
  expect(response.ok()).toBe(true);
  return (await response.json()).data.code as string;
}
/** A part of the settings, unfolded in place. */
async function unfold(page: Page, name: string) {
  await page.getByRole("button", { name: new RegExp(`^${name}`), expanded: false }).click();
  return page.getByRole("region", { name });
}
/** Joins from the group's settings, which show again, for the group joined. */
async function join(page: Page, code: string) {
  await settings(page);
  const card = await unfold(page, "Your groups");
  await card.getByRole("button", { name: "Join with a code" }).click();
  await card.getByLabel("Invite code").fill(code);
  await card.getByRole("button", { name: "Join group" }).click();
}
/** Leaves the group from its settings, once it said what that takes away. Planner then opens on another. */
async function leave(page: Page, says: string | RegExp) {
  await settings(page);
  // Alone in it, leaving is deleting it, and says so.
  await page.getByRole("button", { name: /^(Leave the group|Delete this group and what’s in it)$/ }).click();
  const question = page.getByRole("region", { name: /^(Leave|Delete) .*\?$/ });
  await expect(question).toContainText(says);
  await question.getByRole("button", { name: /^(Leave the group|Delete)$/ }).click();
  await expect(page).toHaveURL("/calendar", { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
}

test("two users create, copy invite, join, transfer ownership and delete the last group @smoke", async ({
  page,
  browser,
}) => {
  const owner = await register(page);
  const group = await own(page);
  await settings(page);
  // Without the phone's share sheet (a desktop browser), the link is copied; and shown, with its code.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.evaluate(() => Object.defineProperty(Navigator.prototype, "share", { value: undefined }));
  // Inviting is under the members, while there is room for one more.
  const invite = page.getByRole("region", { name: "Members" });
  await invite.getByRole("button", { name: "Share invite link" }).click();
  await expect(invite.getByRole("status")).toHaveText("Link copied. It’s for one person, for 24 hours.");
  const linkInput = invite.getByLabel("Invite link");
  await expect(linkInput).toHaveValue(/\/join\/[A-HJ-NP-Z2-9]{8}$/);
  const link = await linkInput.inputValue();
  const code = link.slice(-8);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
  await expect(invite).toContainText(`Or the code ${code}`);
  const expiry = await invite.locator("time").getAttribute("datetime");
  expect(new Date(expiry!).getTime() - Date.now()).toBeGreaterThan(23.9 * 3600_000);
  await invite.getByRole("button", { name: "Copy link" }).click();
  await expect(invite.getByRole("status")).toHaveText("Link copied.");
  // Pressed again it is the same link; another, for someone else, leaves it working.
  await invite.getByRole("button", { name: "Share invite link" }).click();
  await expect(invite.getByRole("status")).toContainText("Link copied. It’s for one person");
  await expect(linkInput).toHaveValue(link);
  await invite.getByRole("button", { name: "Make a link for someone else" }).click();
  await expect(invite.getByRole("status")).toHaveText("Another link copied. The one before still works.");
  await expect(linkInput).not.toHaveValue(link);
  await expect(invite.getByRole("button", { name: "Make a link for someone else" })).toBeFocused();

  const context = await browser.newContext(contextOptions());
  const other = await context.newPage();
  try {
    const member = await register(other);
    await join(other, code.toLowerCase());
    await expect(other.getByRole("region", { name: "Members" }).getByRole("listitem")).toHaveCount(2);
    // There is room for more.
    await expect(other.getByRole("button", { name: "Share invite link" })).toBeVisible();
    // Each with their picture (or initials), name and @username.
    const members = other.getByRole("region", { name: "Members" });
    await expect(members.getByRole("listitem")).toHaveText([
      `${initials(owner.username, owner.name)}${owner.name}@${owner.username}Owner`,
      `${initials(member.username, member.name)}${member.name}@${member.username} · you`,
    ]);
    const data: Group = (await (await other.request.get(base)).json()).data;
    expect(new Set(data.members.map((member) => member.color)).size).toBe(2);
    // Any member can give it a name, which the others see.
    await other.getByRole("button", { name: "Name the group" }).click();
    await expect(other.getByLabel("Group name")).toBeFocused();
    await other.getByLabel("Group name").fill("Home");
    await other.getByRole("button", { name: "Save name" }).click();
    await expect(other.getByRole("heading", { name: "Home", exact: true })).toBeVisible();
    await expect(other.getByRole("button", { name: "Change the group’s name" })).toBeFocused();
    expect((await own(page)).name).toBe("Home");
    // An empty group of one's own went as they joined: this is the only one.
    await expect((await unfold(other, "Your groups")).getByRole("listitem")).toHaveText([/HomeOpen now$/]);

    expect((await page.request.post("/api/recipes", { data: { title: "Soup", servings: 4 } })).status()).toBe(201);
    // It says what is lost, who keeps it and who owns it then; Stay keeps everything.
    await settings(page);
    await page.getByRole("button", { name: "Leave the group", exact: true }).click();
    const question = page.getByRole("region", { name: "Leave Home?" });
    await expect(question).toContainText(`its 1 recipe, what you added too. They stay with ${member.name}.`);
    await expect(question).toContainText(`${member.name} becomes its owner`);
    await question.getByRole("button", { name: "Stay" }).click();
    await expect(question).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Leave the group", exact: true })).toBeFocused();
    expect((await own(page)).id).toBe(group.id);
    await leave(page, "You lose access");
    expect((await page.request.get(`${base}/${group.id}`)).status()).toBe(404);
    // Now the owner, once the page loads the group again; alone, they can invite again.
    await settings(other);
    await expect(
      other.getByRole("region", { name: "Members" }).getByRole("button", { name: "Share invite link" }),
    ).toBeVisible();
    await expect(other.getByRole("region", { name: "Members" })).toContainText("Owner");
    await leave(other, "this deletes its 1 recipe for good");
    await withDatabase(async (db) => {
      expect((await db.query("SELECT id FROM spaces WHERE id = $1", [group.id])).rowCount).toBe(0);
      expect((await db.query("SELECT id FROM invites WHERE space_id = $1", [group.id])).rowCount).toBe(0);
    });
  } finally {
    await context.close();
  }
});

test("invalid, expired and used invite codes show clear errors; a member can leave and rejoin", async ({
  page,
  browser,
}) => {
  await register(page);
  const group = await own(page);
  const context = await browser.newContext(contextOptions());
  const other = await context.newPage();
  try {
    await register(other);
    // Too short to be one: said without asking the server.
    await join(other, "ABC");
    await expect(other.getByRole("main").getByRole("alert")).toContainText("A code has 8 letters and numbers.");
    await join(other, "ZZZZZZZZ");
    await expect(other.getByRole("main").getByRole("alert")).toContainText("Invalid invite code");
    const expired = await generate(page, group.id);
    await withDatabase((db) =>
      db.query("UPDATE invites SET expires_at = now() - interval '1 second' WHERE code = $1", [expired]),
    );
    await join(other, expired);
    await expect(other.getByRole("main").getByRole("alert")).toContainText("has expired");
    const code = await generate(page, group.id);
    await join(other, code);
    await expect(other.getByRole("region", { name: "Members" }).getByRole("listitem")).toHaveCount(2);
    await leave(other, "There's nothing in it yet.");
    await join(other, code);
    await expect(other.getByRole("main").getByRole("alert")).toContainText("already been used");
    await join(other, await generate(page, group.id));
    await expect(other.getByRole("region", { name: "Members" }).getByRole("listitem")).toHaveCount(2);
  } finally {
    await context.close();
  }
});

test("another group's data and mutations are denied @smoke", async ({ page, browser }) => {
  await register(page);
  const secret = await own(page);
  const context = await browser.newContext(contextOptions());
  const other = await context.newPage();
  try {
    await register(other);
    const read = await other.request.get(`${base}/${secret.id}`);
    expect(read.status()).toBe(404);
    expect(await read.text()).not.toContain(secret.ownerId);
    for (const action of ["invites", "leave", "open"])
      expect((await other.request.post(`${base}/${secret.id}/${action}`, { data: {} })).status()).toBe(404);
    // Nor by saying it is the one the page shows.
    const headers = { "x-planner-group": secret.id };
    expect((await other.request.get("/api/planner/tasks", { headers })).status()).toBe(403);
    expect((await other.request.get("/api/recipes", { headers })).status()).toBe(403);
    expect((await (await page.request.get(base)).json()).data.id).toBe(secret.id);
    expect(
      (
        await page.request.post(`${base}/${secret.id}/invites`, {
          data: {},
          headers: { Origin: "https://untrusted.example" },
        })
      ).status(),
    ).toBe(403);
  } finally {
    await context.close();
  }
});

test("concurrent joins use an invite once", async ({ page, browser }) => {
  await register(page);
  const group: Group = (await (await page.request.get(base)).json()).data;
  const code = await generate(page, group.id);
  const context = await browser.newContext(contextOptions());
  const other = await context.newPage();
  try {
    await register(other);
    const results = await Promise.all([1, 2].map(() => other.request.post(`${base}/join`, { data: { code } })));
    expect(results.map((r) => r.status()).sort()).toEqual([200, 400]);
    expect((await (await page.request.get(base)).json()).data.members).toHaveLength(2);
  } finally {
    await context.close();
  }
});

test("one of two competing users gets in; who leaves needs a new invite, and the group is full at ten", async ({
  page,
  browser,
}) => {
  await register(page);
  const group = await own(page);
  // Both made while the owner is alone: one for the race, one kept for later.
  const code = await generate(page, group.id);
  const outstandingCode = await generate(page, group.id);
  const firstContext = await browser.newContext(contextOptions());
  const secondContext = await browser.newContext(contextOptions());
  try {
    const first = await firstContext.newPage();
    const second = await secondContext.newPage();
    await register(first);
    await register(second);
    const pages = [first, second];
    const responses = await Promise.all(pages.map((p) => p.request.post(`${base}/join`, { data: { code } })));
    expect(responses.map((r) => r.status()).sort()).toEqual([200, 400]);
    const winner = responses.findIndex((r) => r.status() === 200);
    const loser = pages[1 - winner];
    expect((await responses[1 - winner].json()).error).toContain("already been used");
    const joined: Group = (await responses[winner].json()).data;
    const partner = joined.members.find((m) => m.id !== group.ownerId)!;

    // Full, with eight more: the other code is refused (and stays unused), and so is a new one.
    await withDatabase((db) =>
      db.query(
        `WITH filler AS (INSERT INTO users (id, username, email)
           SELECT id, 'e2e_' || left(replace(id::text, '-', ''), 12), id || '@example.test'
           FROM (SELECT gen_random_uuid() AS id FROM generate_series(1, 8)) ids RETURNING id)
         INSERT INTO space_members (space_id, user_id, color) SELECT $1, id, '#BBBBBB' FROM filler`,
        [group.id],
      ),
    );
    const full = { status: 409, error: "This group is full (10 people)." };
    const late = await loser.request.post(`${base}/join`, { data: { code: outstandingCode } });
    expect({ status: late.status(), error: (await late.json()).error }).toEqual(full);
    const invite = await page.request.post(`${base}/${group.id}/invites`, { data: {} });
    expect({ status: invite.status(), error: (await invite.json()).error }).toEqual(full);
    // Its link says so.
    await loser.goto(`/join/${outstandingCode}`);
    await expect(loser.getByRole("heading", { level: 1 })).toHaveText("This invite doesn’t work");
    await expect(loser.getByRole("main")).toContainText("This group is full: it has 10 people.");
    await withDatabase((db) =>
      db.query(
        "DELETE FROM users WHERE id IN (SELECT user_id FROM space_members WHERE space_id = $1 AND color = '#BBBBBB')",
        [group.id],
      ),
    );

    // The owner leaves: their partner owns it. The code made before no longer works, for the one who
    // left or anyone: only a new one lets them back in.
    expect((await page.request.post(`${base}/${group.id}/leave`, { data: {} })).ok()).toBe(true);
    const transferred: Group = (await (await pages[winner].request.get(base)).json()).data;
    expect(transferred.ownerId).toBe(partner.id);
    const old = await page.request.post(`${base}/join`, { data: { code: outstandingCode } });
    expect({ status: old.status(), error: (await old.json()).error }).toEqual({
      status: 400,
      error: expect.stringContaining("Invalid invite code"),
    });
    const rejoin = await page.request.post(`${base}/join`, {
      data: { code: await generate(pages[winner], group.id) },
    });
    expect(rejoin.status()).toBe(200);
    const back: Group = (await rejoin.json()).data;
    expect(back.members.map((m) => m.role)).toEqual(["owner", "member"]);
    expect(new Set(back.members.map((m) => m.color)).size).toBe(2);
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});

test("an invite link shows who sent it, and joins once logged in (never by itself)", async ({ page, browser }) => {
  const owner = await register(page);
  const group = await own(page);
  const code = await generate(page, group.id);
  const context = await browser.newContext(contextOptions());
  const other = await context.newPage();
  try {
    // Logged out: who sent it, then Sign up and Log in, which come back to it.
    await other.goto(`/join/${code}`);
    await expect(other.getByRole("heading", { level: 1 })).toHaveText(`${owner.name} invited you to their group`);
    await expect(other.getByRole("main")).toContainText(
      "You’ll share one calendar, task lists and recipes. 1 person is in it now.",
    );
    await other.getByRole("main").getByRole("link", { name: "Sign up" }).click();
    const member = newUser();
    await other.getByLabel("Name", { exact: true }).fill(member.name);
    await other.getByLabel("Username").fill(member.username);
    await other.getByLabel("Email").fill(member.email);
    await other.getByLabel("Password").fill(member.password);
    await other.getByRole("button", { name: "Sign up" }).click();
    await expect(other).toHaveURL(`/join/${code}`);
    // Opening it joined nothing: the button does.
    expect((await (await other.request.get(base)).json()).data?.id).not.toBe(group.id);
    await other.getByRole("button", { name: `Join ${owner.name.split(" ")[0]}’s group` }).click();
    // It says where they are, and with whom, once.
    await expect(other.getByRole("status").filter({ hasText: "You’re in, with" })).toBeVisible();
    // Planner, on Calendar: its apps as tabs, and the way to the group's settings before Account.
    await expect(other).toHaveURL("/calendar");
    await expect(
      other.getByRole("navigation", { name: "Planner", exact: true }).getByRole("link", { name: "Calendar" }),
    ).toHaveAttribute("aria-current", "page");
    await expect(other.getByRole("banner").getByRole("link", { name: "Group settings" })).toHaveAttribute(
      "href",
      "/planner/settings",
    );
    expect((await (await other.request.get(base)).json()).data.id).toBe(group.id);
    // Opened again, by who joined with it: they are in.
    await other.goto(`/join/${code}`);
    await expect(other.getByRole("heading", { level: 1 })).toHaveText(/^You’re in the group with /);
    await other.getByRole("link", { name: "Open Planner" }).click();
    await expect(other).toHaveURL("/calendar");
    // By anyone else: it is used, and who to ask.
    await other.context().clearCookies();
    await other.goto(`/join/${code}`);
    await expect(other.getByRole("heading", { level: 1 })).toHaveText("This invite doesn’t work");
    await expect(other.getByRole("main")).toContainText("Someone already joined with it");
    await expect(other.getByRole("main")).toContainText(`Ask ${owner.name.split(" ")[0]} for a new one.`);
  } finally {
    await context.close();
  }
});

test("someone with a group of their own joins another: theirs stays, or comes along when they say so", async ({
  page,
  browser,
}) => {
  await register(page);
  const group = await own(page);
  // Your own invite is for someone else.
  await page.goto(`/join/${await generate(page, group.id)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This is your own group");
  await expect(page.getByRole("main")).toContainText("send its link to someone else");
  for (const bring of [false, true]) {
    const context = await browser.newContext(contextOptions());
    const other = await context.newPage();
    try {
      await register(other);
      const mine = await own(other);
      expect((await other.request.post("/api/recipes", { data: { title: "Arroz doce", servings: 4 } })).status()).toBe(
        201,
      );
      await other.goto(`/join/${await generate(page, group.id)}`);
      const box = other.getByRole("checkbox", { name: /^Move my 1 recipe there too\./ });
      await expect(box).not.toBeChecked();
      if (bring) await box.check();
      await other.getByRole("button", { name: /^Join / }).click();
      await expect(other).toHaveURL("/calendar");
      // What stayed behind is said to be there, and where.
      const hello = other.getByRole("status").filter({ hasText: "You’re in, with" });
      await expect(hello).toBeVisible();
      if (bring) await expect(hello).not.toContainText("Your other things");
      else await expect(hello).toContainText("Your other things: tap the name at the top.");
      expect((await own(other)).id).toBe(group.id);
      expect((await other.request.get(`${base}/${mine.id}`)).status()).toBe(bring ? 404 : 200);
      await page.goto("/recipes");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const recipes = (await (await page.request.get("/api/recipes")).json()).data as { title: string }[];
      expect(recipes.map((recipe) => recipe.title)).toEqual(bring ? ["Arroz doce"] : []);
    } finally {
      await context.close();
    }
  }
});

test("someone in two groups goes from one to the other in the top bar, and a page left open stays about its own @smoke", async ({
  page,
}) => {
  await register(page);
  const first = await own(page);
  expect((await page.request.post("/api/planner/tasks/lists", { data: { name: "Mine" } })).ok()).toBe(true);
  // With one, the bar says Planner.
  await expect(page.getByRole("banner").getByRole("combobox")).toHaveCount(0);
  await settings(page);
  const card = await unfold(page, "Your groups");
  await card.getByRole("button", { name: "New group" }).click();
  await card.getByLabel("Name of the new group").fill("Flat");
  await card.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("heading", { name: "Flat", exact: true })).toBeVisible();
  await unfold(page, "Your groups");
  await expect(card.getByRole("listitem")).toHaveText([/Just youOpen$/, /FlatOpen now$/]);

  await page.goto("/tasks");
  const chosen = page.getByRole("banner").getByRole("combobox", { name: "Group" });
  await expect(chosen.locator("option:checked")).toHaveText("Flat");
  await expect(page.getByRole("heading", { name: "Start your first list" })).toBeVisible();
  // The list ends with making one more, which opens the settings on it.
  await chosen.selectOption({ label: "New group…" });
  await expect(page).toHaveURL("/planner/settings");
  await expect(page.getByLabel("Name of the new group")).toBeFocused();
  await page.goto("/tasks");
  // Another tab goes to the other group: what is added here is still this one's.
  const tab = await page.context().newPage();
  await tab.goto("/tasks");
  await tab.getByRole("banner").getByRole("combobox", { name: "Group" }).selectOption({ label: "Just you" });
  await expect(tab.getByRole("heading", { name: /^Mine/ })).toBeVisible();
  await page.getByLabel("List name").fill("Cleaning");
  await page.getByRole("button", { name: "Create list" }).click();
  await expect(page.getByRole("heading", { name: /^Cleaning/ })).toBeVisible();
  const names = async (id: string) =>
    (
      (await (await page.request.get("/api/planner/tasks", { headers: { "x-planner-group": id } })).json()).data as {
        name: string;
      }[]
    ).map((list) => list.name);
  await expect.poll(() => names(first.id)).toEqual(["Mine"]);
  const { rows } = await withDatabase((db) =>
    db.query("SELECT id FROM spaces WHERE name = 'Flat' AND created_by = $1", [first.ownerId]),
  );
  await expect.poll(() => names(rows[0].id)).toEqual(["Cleaning"]);
  await tab.reload();
  await expect(tab.getByRole("heading", { name: /^Mine/ })).toBeVisible();
  await expect(tab.getByText("Cleaning")).toHaveCount(0);
  // A notification's link opens the group it is about.
  await tab.goto(`/tasks?group=${rows[0].id}`);
  await expect(tab.getByRole("heading", { name: /^Cleaning/ })).toBeVisible();
  await expect(tab).toHaveURL("/tasks");
});

test("the bell counts what the others changed, and its page says what @smoke", async ({ page, browser }) => {
  await register(page);
  const group = await own(page);
  const context = await browser.newContext(contextOptions());
  const other = await context.newPage();
  try {
    const { name } = await register(other);
    const code = await generate(page, group.id);
    expect((await other.request.post(`${base}/join`, { data: { code } })).ok()).toBe(true);
    const event = { title: "Dinner", allDay: false, isGroup: true, assigneeIds: [] };
    const made = await other.request.post("/api/planner/events", {
      data: { ...event, startsAt: "2027-01-15T20:00:00.000Z", endsAt: "2027-01-15T21:00:00.000Z" },
    });
    const { id } = (await made.json()).data;
    await page.goto("/calendar");
    // They joined, and added it.
    await page.getByRole("banner").getByRole("link", { name: "Notifications (2 new)" }).click();
    const changes = page.getByRole("region", { name: "What the others changed" });
    await expect(changes.getByRole("listitem").first()).toContainText(`${name} added Dinner`);
    await expect(changes.getByRole("listitem").first()).toContainText("(Fri), 20:00");
    await expect(changes.getByRole("heading", { name: "New" })).toBeVisible();
    // The line opens it.
    await changes.getByRole("link", { name: /added Dinner/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Dinner");
    await page.goto("/calendar");
    // Seen now: moved, it is told again, with where it was.
    await expect(page.getByRole("banner").getByRole("link", { name: "Notifications", exact: true })).toBeVisible();
    await other.request.patch(`/api/planner/events/${id}`, {
      data: { ...event, startsAt: "2027-01-16T20:00:00.000Z", endsAt: "2027-01-16T21:00:00.000Z" },
    });
    await page.reload();
    await page.getByRole("banner").getByRole("link", { name: "Notifications (1 new)" }).click();
    await expect(changes.getByRole("listitem").first()).toContainText(`${name} moved Dinner`);
    await expect(changes.getByRole("listitem").first()).toContainText(/\(Fri\), 20:00 to .*\(Sat\), 20:00/);
    // Deleted, its line stays, and leads nowhere.
    await other.request.delete(`/api/planner/events/${id}`);
    await page.reload();
    await expect(changes.getByRole("listitem").first()).toContainText("deleted Dinner");
    await expect(changes.getByRole("link", { name: /Dinner/ })).toHaveCount(0);

    // What to be told is kept.
    const settingsCard = page.getByRole("region", { name: "What to tell you" });
    const saved = page.waitForResponse((response) => response.request().method() === "PATCH");
    await settingsCard.getByLabel("Remind me of events").selectOption("1 hour before");
    expect((await saved).ok()).toBe(true);
    await page.reload();
    await expect(settingsCard.getByLabel("Remind me of events")).toHaveValue("60");
  } finally {
    await context.close();
  }
});
