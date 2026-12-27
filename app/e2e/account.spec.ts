import { type Locator, type Page } from "@playwright/test";
import sharp from "sharp";
import { initials } from "../lib/names";
import { rgb } from "./checks";
import { withDatabase } from "./db";
import { readZip } from "./zip";
import {
  accountButton,
  accountSetting,
  confirmEmail,
  confirmSubject,
  emailsTo,
  expect,
  formAlert,
  homeLink,
  linkNames,
  logIn,
  logOut,
  newUser,
  signUp,
  test,
} from "./fixtures";

/** Clicks what opens a popup on /account (a setting's row, the profile picture, Update password) and returns the popup. */
async function openPopup(page: Page, opener: Locator, name: string) {
  await opener.click();
  const dialog = page.getByRole("dialog", { name, exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}
const openSetting = (page: Page, name: string) => openPopup(page, accountSetting(page, name), name);
const profilePicture = (page: Page) =>
  page.getByRole("main").getByRole("button", { name: "Profile picture", exact: true });
/** What the last popup saved, said under the settings once it closes. */
const notice = (page: Page, text: string) => page.getByRole("main").getByRole("status").filter({ hasText: text });

test("Account settings on / opens the settings: only ‹ Home in the top bar, a row per setting, then Log out", async ({
  page,
}) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  // / has no tab bar: Account settings, under the profile, and the apps are the way on.
  await expect(page.getByRole("navigation")).toHaveCount(0);

  await page.getByRole("main").getByRole("link", { name: "Account settings", exact: true }).click();
  await expect(page).toHaveURL("/account");
  // The title in the middle of the page.
  const title = page.getByRole("heading", { level: 1, name: "account" });
  await expect(title).toBeVisible();
  await expect(title).toHaveCSS("text-align", "center");
  await expect(page.getByRole("link", { name: "Back to apps" })).toHaveCount(0);
  // Only ‹ Home, and no tabs: Account is the page itself.
  const bar = page.getByRole("banner");
  expect(await linkNames(bar)).toEqual(["Home"]);
  await expect(page.getByRole("navigation")).toHaveCount(0);

  // Who is logged in: their settings, each with what it is now.
  await expect(page.getByRole("main")).toContainText(user.email);
  await homeLink(page).click();
  await expect(page).toHaveURL("/");

  // Account: the profile picture in the middle, a row per setting with its
  // value (Data / Privacy page last), then Log out.
  await page.goto("/account");
  const main = page.getByRole("main");

  // The picture (the name's initials, without one), in the middle of the column, over the rows.
  const picture = profilePicture(page);
  await expect(picture).toContainText(initials(user.username, user.name));
  const list = main.getByRole("list").first();
  const [pictureBox, listBox] = [(await picture.boundingBox())!, (await list.boundingBox())!];
  expect(Math.abs(pictureBox.x + pictureBox.width / 2 - (listBox.x + listBox.width / 2))).toBeLessThanOrEqual(1);
  expect(pictureBox.y + pictureBox.height).toBeLessThan(listBox.y);

  await expect(list.getByRole("button")).toHaveText([
    new RegExp(`^Name.*${user.name}`),
    new RegExp(`^Username.*${user.username}`),
    new RegExp(`^Email.*${user.email}`),
    /^Theme.*Automatic/,
    /^Password.*Change/,
    /^Data \/ Privacy page.*Manage/,
  ]);
  // Nothing else to open on the page: no dropdowns.
  await expect(main.locator("details")).toHaveCount(0);
  // Log out on its own under the rows, as wide as they are, with its icon, in the accent; no About or Privacy by it.
  const update = accountSetting(page, "Password");
  const logOutButton = main.getByRole("button", { name: "Log out", exact: true });
  const logOutBox = (await logOutButton.boundingBox())!;
  expect(logOutBox.y).toBeGreaterThan(listBox.y + listBox.height);
  expect(Math.abs(logOutBox.width - listBox.width)).toBeLessThanOrEqual(1);
  await expect(logOutButton.locator("svg")).toHaveCount(1);
  // Between them, the way to the Add to Home Screen guide and Report a bug, which Home's footer has too.
  const help = main.getByRole("list", { name: "Help" }).getByRole("link");
  await expect(help).toHaveText(["Add to Home Screen", "Report a bug"]);
  await expect(help.first()).toHaveAttribute("href", "/home-screen");
  await expect(help.last()).toHaveAttribute("href", "/report-bug");
  const accent = await page
    .locator("[data-theme]")
    .evaluate((shell) => getComputedStyle(shell).getPropertyValue("--accent"));
  await expect(logOutButton).toHaveCSS("color", rgb(accent.trim()));
  // No Your data under Log out: it is the Data / Privacy page row, whose popup has the Privacy page,
  // Download my data and Delete my account.
  await expect(main.getByRole("region", { name: "Your data" })).toHaveCount(0);
  await expect(main.getByRole("link", { name: /privacy|download/i })).toHaveCount(0);
  const data = await openSetting(page, "Data / Privacy page");
  await expect(data.getByRole("listitem")).toHaveText([
    /^Privacy page.*What’s kept, and why/,
    /^Download my data.*All of it, photos too/,
    /^Delete my account/,
  ]);
  await expect(data.getByRole("link", { name: /^Privacy page/ })).toHaveAttribute("href", "/privacy");
  await expect(data.getByRole("link", { name: /^Download my data/ })).toHaveAttribute("href", "/api/account/export");
  await page.keyboard.press("Escape");
  await expect(data).toBeHidden();
  await expect(accountSetting(page, "Data / Privacy page")).toBeFocused();

  // Each opens a popup, which Escape, a click outside or its × closes, back on the button that opened it.
  for (const name of ["Name", "Username", "Email", "Theme"]) {
    const dialog = await openSetting(page, name);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(accountSetting(page, name)).toBeFocused();
  }
  const dialog = await openPopup(page, picture, "Profile picture");
  await page.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  const password = await openPopup(page, update, "Update password");
  await password.getByRole("button", { name: "Close" }).click();
  await expect(password).toBeHidden();

  await logOutButton.click();
  // Home, logged out: the website, Log in in its header.
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("banner").getByRole("link", { name: "Log in" })).toBeVisible();
});

test("change username", async ({ page }) => {
  const taken = newUser();
  await signUp(page, taken);
  await expect(page).toHaveURL("/");
  await logOut(page, taken.username);

  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await page.goto("/account");

  const form = await openSetting(page, "Username");
  const field = form.getByLabel("Username");
  const save = form.getByRole("button", { name: "Save username" });
  await expect(field).toHaveValue(user.username);
  await expect(field).toBeFocused();

  await field.fill("not valid!");
  await expect(form.getByText("Use 3-20 characters: a-z, 0-9 and _.")).toBeVisible();

  await field.fill(taken.username.toUpperCase());
  await expect(form.getByText("That username is taken.")).toBeVisible();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await save.click();
  await expect(save).toBeEnabled();
  await expect(form.getByText("That username is taken.")).toBeVisible();

  await field.fill(user.username.toUpperCase());
  await expect(form.getByRole("status")).toHaveText("3-20 characters: a-z, 0-9 and _.");
  await expect(field).not.toHaveAttribute("aria-invalid", "true");

  const renamed = newUser().username;
  await field.fill(renamed);
  await expect(form.getByRole("status")).toHaveText("That username is available.");
  await save.click();
  // Saved, the popup closes, and the row has the new one.
  await expect(form).toBeHidden();
  await expect(notice(page, "Username changed.")).toBeVisible();
  await expect(accountSetting(page, "Username")).toContainText(renamed);
  // The session has the new name too.
  await page.goto("/privacy");
  await expect(accountButton(page, renamed)).toBeVisible();
  await page.goto("/shows");
  await expect(homeLink(page)).toBeVisible();

  await logOut(page, renamed);
  await logIn(page, user.username, user.password);
  await expect(formAlert(page)).toHaveText("Wrong username/email or password.");
  await logIn(page, renamed, user.password);
  await expect(page).toHaveURL("/");
  await expect(accountButton(page, renamed)).toBeVisible();
});

test("username checks ignore old responses and recover after a network failure", async ({ page }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await page.goto("/account");
  const form = await openSetting(page, "Username");
  const field = form.getByLabel("Username");
  const status = form.getByRole("status");
  const endpoint = "**/api/account/username?*";
  let releaseOld!: () => void;
  const oldResponse = new Promise<void>((resolve) => {
    releaseOld = resolve;
  });
  let oldStarted!: () => void;
  const started = new Promise<void>((resolve) => {
    oldStarted = resolve;
  });
  let oldFinished!: () => void;
  const finished = new Promise<void>((resolve) => {
    oldFinished = resolve;
  });
  await page.route(endpoint, async (route) => {
    if (new URL(route.request().url()).searchParams.get("username") === "e2e_slow") {
      oldStarted();
      await oldResponse;
      await route.fulfill({ json: { data: { available: false } } });
      oldFinished();
    } else {
      await route.fulfill({ json: { data: { available: true } } });
    }
  });
  await field.fill("e2e_slow");
  await started;
  await expect(status).toHaveText("Checking availability…");
  await field.fill("e2e_fast");
  await expect(status).toHaveText("That username is available.");
  releaseOld();
  await finished;
  await expect(status).toHaveText("That username is available.");

  await page.unroute(endpoint);
  await page.route(endpoint, (route) => route.abort());
  await field.fill(newUser().username);
  await expect(status).toHaveText("Could not reach the server. Check your connection.");
  await page.unroute(endpoint);
  await field.fill(newUser().username);
  await expect(status).toHaveText("That username is available.");
});

test("username availability requires login, validates input and limits checks", async ({
  page,
  playwright,
  baseURL,
}) => {
  const endpoint = "/api/account/username";
  const anonymous = await playwright.request.newContext({ baseURL });
  expect((await anonymous.get(`${endpoint}?username=someone`)).status()).toBe(401);
  await anonymous.dispose();
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  expect((await page.request.get(`${endpoint}?username=ab`)).status()).toBe(400);
  const own = await page.request.get(`${endpoint}?username=${user.username.toUpperCase()}`);
  expect(await own.json()).toEqual({ data: { available: true } });
  expect(own.headers()["cache-control"]).toContain("no-store");
  for (let i = 1; i < 60; i++) {
    expect((await page.request.get(`${endpoint}?username=${user.username}`)).status()).toBe(200);
  }
  expect((await page.request.get(`${endpoint}?username=${user.username}`)).status()).toBe(429);
});

test("Name sets the name, one word or more, which the Shows profile shows over the @username", async ({ page }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await page.goto("/account");
  // The one given at sign-up, on its row.
  const nameRow = accountSetting(page, "Name");
  await expect(nameRow).toContainText(user.name);
  let name = await openSetting(page, "Name");
  // One field, for the whole name.
  await expect(name.getByRole("textbox")).toHaveCount(1);
  const field = name.getByLabel("Name", { exact: true });
  await expect(field).toHaveValue(user.name);
  await expect(field).toBeFocused();

  // A name is needed, one word is enough. Spaces around and between words are tidied.
  await field.fill("   ");
  await name.getByRole("button", { name: "Save name" }).click();
  await expect(name.getByText("Enter your name.")).toBeVisible();
  await field.fill("  Ana  ");
  await name.getByRole("button", { name: "Save name" }).click();
  await expect(name).toBeHidden();
  await expect(notice(page, "Name saved.")).toBeVisible();
  await expect(nameRow).toContainText("Ana");
  name = await openSetting(page, "Name");
  // The message goes when another popup opens.
  await expect(notice(page, "Name saved.")).toHaveCount(0);
  await field.fill("  Ana   Sofia  Reis ");
  await name.getByRole("button", { name: "Save name" }).click();
  await expect(nameRow).toContainText("Ana Sofia Reis");
  await openSetting(page, "Name");
  await expect(field).toHaveValue("Ana Sofia Reis");

  await page.goto("/shows/profile");
  const main = page.getByRole("main");
  await expect(main.getByText("Ana Sofia Reis", { exact: true })).toBeVisible();
  await expect(main.getByText(`@${user.username}`, { exact: true })).toBeVisible();
});

test("Email changes with the current password, once the link sent to the new one is opened, and logs in after", async ({
  page,
}) => {
  const taken = newUser();
  await signUp(page, taken);
  await expect(page).toHaveURL("/");
  await logOut(page, taken.username);
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await page.goto("/account");

  const emailRow = accountSetting(page, "Email");
  await expect(emailRow).toContainText(user.email);
  const form = await openSetting(page, "Email");
  const field = form.getByLabel("Email", { exact: true });
  const password = form.getByLabel("Current password");
  const save = form.getByRole("button", { name: "Save email" });
  await expect(field).toHaveValue(user.email);
  await expect(field).toBeFocused();

  await field.fill("not an email");
  await save.click();
  await expect(form.getByText("Enter a valid email, like name@example.com.")).toBeVisible();
  await expect(form.getByText("Enter your current password.")).toBeVisible();

  const email = `${newUser().username}@example.test`;
  await field.fill(email);
  await password.fill("not the password");
  await save.click();
  await expect(form.getByText("That isn't your current password.")).toBeVisible();

  // One another account has: the same answer (it says nothing of who has an account), and nothing changes.
  await field.fill(taken.email.toUpperCase());
  await password.fill(user.password);
  await save.click();
  await expect(form).toBeHidden();
  await expect(
    notice(page, `We sent a link to ${taken.email.toUpperCase()}. Your email changes once you open it.`),
  ).toBeVisible();
  expect(await emailsTo(page.request, taken.email, confirmSubject)).toHaveLength(1);

  await openSetting(page, "Email");
  await field.fill(email);
  await password.fill(user.password);
  await save.click();
  await expect(form).toBeHidden();
  await expect(notice(page, `We sent a link to ${email}. Your email changes once you open it.`)).toBeVisible();
  // Not until the link is opened.
  await expect(emailRow).toContainText(user.email);
  await confirmEmail(page, email, "Your email is changed.");
  // The old address, never confirmed here, isn't told (integration/email-change.test.ts has one that was).
  expect(await emailsTo(page.request, user.email, "Your diogomota.com email was changed")).toEqual([]);
  await expect(emailRow).toContainText(email);
  await expect(emailRow).not.toContainText("not confirmed");

  // Logs in with the new one, not the old one.
  await logOut(page, user.username);
  await logIn(page, user.email, user.password);
  await expect(formAlert(page)).toHaveText("Wrong username/email or password.");
  await logIn(page, email, user.password);
  await expect(page).toHaveURL("/");
});

test("change password, which logs out every other device and stays logged in here", async ({ page, browser }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  const otherDevice = await browser.newContext();
  const other = await otherDevice.newPage();
  await logIn(other, user.username, user.password);
  await expect(other).toHaveURL("/");
  await page.goto("/account");

  const form = await openPopup(page, accountSetting(page, "Password"), "Update password");
  await expect(form.getByLabel("Current password")).toBeFocused();
  // Without the current one, a reset by email.
  await expect(form).toContainText("Don't know your current password?");
  await expect(form.getByRole("link", { name: "Reset it by email" })).toHaveAttribute("href", "/forgot-password");
  const newPassword = "a whole new password";
  async function submit(current: string, password: string, confirm: string) {
    await form.getByLabel("Current password").fill(current);
    await form.getByLabel("New password", { exact: true }).fill(password);
    await form.getByLabel("Confirm new password").fill(confirm);
    await form.getByRole("button", { name: "Change password" }).click();
  }

  await submit("not the password", newPassword, newPassword);
  await expect(form.getByText("That isn't your current password.")).toBeVisible();

  await submit(user.password, newPassword, "something else entirely");
  await expect(form.getByText("The new passwords don't match.")).toBeVisible();

  await submit(user.password, "short", "short");
  await expect(form.getByText("Use at least 10 characters.")).toBeVisible();

  await submit(user.password, newPassword, newPassword);
  await expect(form).toBeHidden();
  await expect(notice(page, "Password changed. Your other devices were logged out.")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL("/account");
  // The email was never confirmed, so it could be someone else's: it isn't told (integration/accounts.test.ts).
  expect(await emailsTo(page.request, user.email, "Your diogomota.com password was changed")).toEqual([]);
  await other.goto("/calendar");
  await expect(other).toHaveURL("/?next=%2Fcalendar");
  await otherDevice.close();

  await logOut(page, user.username);
  await logIn(page, user.username, user.password);
  await expect(formAlert(page)).toHaveText("Wrong username/email or password.");
  // Back to account settings.
  await logIn(page, user.username, newPassword, "/login?next=%2Faccount");
  await expect(page).toHaveURL("/account");
  // A link that would go on to another site, once its dots are read, stays on this one.
  await page.goto("/login?next=/.//elsewhere.example");
  await expect(page).toHaveURL("/");
});

test("a profile picture, chosen or dropped, is adjusted, made small and shows in the tab bars; Remove picture takes it away", async ({
  page,
  request,
}) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await page.goto("/account");
  const picture = await openPopup(page, profilePicture(page), "Profile picture");
  // The page's own picture (its tab bar has no Account: that is in the other pages' tab bars).
  const pagePicture = profilePicture(page).locator("img");
  await expect(pagePicture).toHaveCount(0);

  // A landscape phone photo, with metadata that mustn't be kept: blue on the left, orange on the right.
  const half = { width: 800, height: 1200, channels: 3 } as const;
  const photo = await sharp({ create: { ...half, width: 1600, background: "#3366cc" } })
    .composite([
      {
        input: await sharp({ create: { ...half, background: "#ff8800" } })
          .png()
          .toBuffer(),
        left: 800,
        top: 0,
      },
    ])
    .withExif({ IFD0: { Copyright: "Where it was taken" } })
    .jpeg()
    .toBuffer();
  await picture.locator('input[type="file"]').setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: photo });

  // Nothing is sent yet: first, which part of it to show, over the popup. Cancel keeps what there was.
  const crop = page.getByRole("dialog", { name: "Adjust your picture" });
  await expect(crop.getByRole("button", { name: "Save picture" })).toBeEnabled();
  await crop.getByRole("button", { name: "Cancel" }).click();
  await expect(crop).toBeHidden();
  await expect(picture).toBeVisible();
  await expect(pagePicture).toHaveCount(0);
  await picture.locator('input[type="file"]').setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: photo });

  // Zoomed all the way in (the slider, from the keyboard), then dragged to the photo's right edge: all orange.
  const zoom = crop.getByRole("slider", { name: "Zoom" });
  await zoom.focus();
  await page.keyboard.press("End");
  await expect(zoom).toHaveValue("4");
  await expect(crop.getByRole("button", { name: "Zoom in" })).toBeDisabled();
  const stage = crop.getByRole("application", { name: "Picture position" });
  const box = (await stage.boundingBox())!;
  for (let i = 0; i < 3; i++) {
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
  }
  await crop.getByRole("button", { name: "Save picture" }).click();
  await expect(crop).toBeHidden();
  // Saved: the popup closes, and the page has it, in the middle.
  await expect(picture).toBeHidden();
  await expect(notice(page, "Profile picture saved.")).toBeVisible();
  await expect(pagePicture).toHaveAttribute("src", /^\/api\/avatars\/[0-9a-f-]{36}\?v=\d+$/);
  const url = (await pagePicture.getAttribute("src"))!;

  // Saved square, 512 px, as WebP without the photo's metadata, and only for those logged in.
  const saved = await page.request.get(url);
  expect(saved.headers()["content-type"]).toBe("image/webp");
  const info = await sharp(await saved.body()).metadata();
  expect({ format: info.format, width: info.width, height: info.height, exif: info.exif }).toEqual({
    format: "webp",
    width: 512,
    height: 512,
    exif: undefined,
  });
  // The part chosen: the orange right.
  const [red, green, blue] = (await sharp(await saved.body()).stats()).channels.map((channel) => channel.mean);
  expect(red).toBeGreaterThan(230);
  expect(green).toBeGreaterThan(110);
  expect(green).toBeLessThan(160);
  expect(blue).toBeLessThan(30);
  expect((await request.get(url)).status()).toBe(401);

  // Shown on the other pages too, as Account's picture in their tab bar.
  await page.goto("/privacy");
  await expect(accountButton(page, user.username).locator("img")).toHaveAttribute("src", url);
  await page.goto("/account");
  await openPopup(page, profilePicture(page), "Profile picture");
  await expect(picture.locator(`img[src="${url}"]`)).toHaveCount(1);

  // Dropped on the drop zone: a new picture, at a new URL.
  const dropped = await page.evaluateHandle(
    async (base64) => {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      transfer.items.add(new File([bytes], "dropped.png", { type: "image/png" }));
      return transfer;
    },
    (
      await sharp({ create: { width: 300, height: 500, channels: 4, background: "#ff8800" } })
        .png()
        .toBuffer()
    ).toString("base64"),
  );
  await picture.locator("label").dispatchEvent("drop", { dataTransfer: dropped });
  await crop.getByRole("button", { name: "Save picture" }).click();
  await expect(notice(page, "Profile picture saved.")).toBeVisible();
  await expect(pagePicture).not.toHaveAttribute("src", url);

  // What isn't a picture says so, here or (pretending to be one, which the browser can't show, so it goes as it is) from the server.
  await openPopup(page, profilePicture(page), "Profile picture");
  await picture
    .locator('input[type="file"]')
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(picture.getByRole("alert")).toHaveText("That isn't a picture. Choose a JPEG, PNG or WebP.");
  await picture
    .locator('input[type="file"]')
    .setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really a png") });
  await expect(picture.getByRole("alert")).toHaveText(
    "That file isn't a picture that can be read. Try a JPEG, PNG or WebP.",
  );
  await expect(pagePicture).toHaveCount(1);

  // Removed: the initial again, and the picture is gone.
  const current = (await pagePicture.getAttribute("src"))!;
  await picture.getByRole("button", { name: "Remove picture" }).click();
  await expect(picture).toBeHidden();
  await expect(notice(page, "Profile picture removed.")).toBeVisible();
  await expect(pagePicture).toHaveCount(0);
  await expect(profilePicture(page)).toContainText(initials(user.username, user.name));
  expect((await page.request.get(current)).status()).toBe(404);
  await page.goto("/privacy");
  await expect(accountButton(page, user.username).locator("img")).toHaveCount(0);
  await expect(accountButton(page, user.username)).toContainText(initials(user.username, user.name));
});

test("Back closes a popup and stays on Account, with what was typed still there when it opens again", async ({
  page,
}) => {
  await signUp(page, newUser());
  await expect(page).toHaveURL("/");
  await page.getByRole("main").getByRole("link", { name: "Account settings", exact: true }).click();
  await expect(page).toHaveURL("/account");

  const name = await openSetting(page, "Name");
  await expect(page).toHaveURL("/account?p=name");
  await name.getByLabel("Name", { exact: true }).fill("Half typed");
  await page.goBack();
  await expect(name).toBeHidden();
  await expect(page).toHaveURL("/account");
  // At the same place, and not the second tap of a double tap (second-tap.ts).
  await page.waitForTimeout(400);
  await openSetting(page, "Name");
  await expect(name.getByLabel("Name", { exact: true })).toHaveValue("Half typed");
  // A password isn't kept.
  await page.keyboard.press("Escape");
  const email = await openSetting(page, "Email");
  await email.getByLabel("Email", { exact: true }).fill("half@typed");
  await email.getByLabel("Current password").fill("secret");
  await page.goBack();
  await expect(email).toBeHidden();
  await page.waitForTimeout(400);
  await openSetting(page, "Email");
  await expect(email.getByLabel("Email", { exact: true })).toHaveValue("half@typed");
  await expect(email.getByLabel("Current password")).toHaveValue("");
  // Closed another way, Back doesn't open it again: it leaves the page.
  await page.keyboard.press("Escape");
  await expect(email).toBeHidden();
  await expect(page).toHaveURL("/account");
  await page.goBack();
  await expect(page).toHaveURL("/");
});

test("the link to a new email, opened where nobody is logged in, says what it did over Log in", async ({
  page,
  browser,
}) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await page.goto("/account");
  const form = await openSetting(page, "Email");
  const email = `${newUser().username}@example.test`;
  await form.getByLabel("Email", { exact: true }).fill(email);
  await form.getByLabel("Current password").fill(user.password);
  await form.getByRole("button", { name: "Save email" }).click();
  await expect(form).toBeHidden();
  await expect.poll(async () => (await emailsTo(page.request, email, confirmSubject)).length).toBe(1);
  const [{ text }] = await emailsTo(page.request, email, confirmSubject);
  const link = new URL(text.match(/^https?:\/\/\S+\/api\/auth\/verify-email\?\S+$/m)![0]);

  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await other.goto(`${link.pathname}${link.search}`);
  await expect(other).toHaveURL(/\/login\?/);
  await expect(other.getByRole("main")).toContainText("Your email is changed.");
  // One that doesn't work says so too.
  await other.goto("/api/auth/verify-email?token=not-a-token&callbackURL=%2Faccount%3Femail%3Dchanged");
  await expect(other).toHaveURL(/\/login\?/);
  await expect(other.getByRole("main")).toContainText("expired or was already used");
  await elsewhere.close();
});

test("an email not confirmed yet says so, and the link can be sent again", async ({ page }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await page.goto("/account");
  await expect(accountSetting(page, "Email")).toContainText("(not confirmed)");
  await page.getByRole("button", { name: "Send the link again" }).click();
  await expect(
    page
      .getByRole("main")
      .getByRole("status")
      .filter({ hasText: `We sent a new link to ${user.email}.` }),
  ).toBeVisible();
  await expect.poll(async () => (await emailsTo(page.request, user.email, confirmSubject)).length).toBe(2);
  await confirmEmail(page, user.email);
  await expect(accountSetting(page, "Email")).not.toContainText("not confirmed");
  await expect(page.getByRole("button", { name: "Send the link again" })).toHaveCount(0);
});

test("Download my data has the account, library and group; Delete my account takes the password and deletes it all @smoke", async ({
  page,
}) => {
  const user = newUser();
  await signUp(page, user, "/signup?next=%2Fcalendar");
  await expect(page.getByRole("heading", { name: "Calendar", exact: true })).toBeVisible();
  const { data: group } = await (await page.request.get("/api/planner/spaces")).json();
  await page.goto("/account");

  // A file with what the site keeps about them, from Data / Privacy page.
  const options = await openSetting(page, "Data / Privacy page");
  const downloading = page.waitForEvent("download");
  await options.getByRole("link", { name: /^Download my data/ }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/^diogomota-data-\d{4}-\d{2}-\d{2}\.zip$/);
  const files = readZip(await (await import("node:fs/promises")).readFile((await file.path())!));
  expect([...files.keys()]).toEqual(["data.json"]);
  const data = JSON.parse(files.get("data.json")!.toString("utf8"));
  expect(data.account).toMatchObject({ username: user.username, email: user.email, name: user.name });
  expect(data.planner.groups[0].members).toEqual([{ username: user.username, name: user.name, role: "owner" }]);
  expect(data.shows.library).toEqual([]);
  expect(data.devicesLoggedIn).toHaveLength(1);
  expect(JSON.stringify(data)).not.toContain("password");

  // Deleting: from Data / Privacy page, whose popup gives way to Delete my account's; Close goes back to the row.
  await options.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete my account" });
  await expect(options).toBeHidden();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
  await expect(accountSetting(page, "Data / Privacy page")).toBeFocused();
  await (await openSetting(page, "Data / Privacy page")).getByRole("button", { name: "Delete my account" }).click();
  // The password first.
  await dialog.getByLabel("Password").fill("not the password");
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(dialog.getByText("That isn't your password.")).toBeVisible();
  await dialog.getByLabel("Password").fill(user.password);
  await dialog.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL("/?account=deleted");
  await expect(page.getByRole("main").getByRole("status")).toHaveText(
    "Your account and everything it had here were deleted.",
  );
  await withDatabase(async (db) => {
    expect((await db.query("SELECT 1 FROM users WHERE username = $1", [user.username])).rowCount).toBe(0);
    // The group went with its last member.
    expect((await db.query("SELECT 1 FROM spaces WHERE id = $1", [group.id])).rowCount).toBe(0);
  });
  await logIn(page, user.username, user.password);
  await expect(formAlert(page)).toHaveText("Wrong username/email or password.");
});
