import { siteTagline } from "../lib/site";
import { withDatabase } from "./db";
import {
  accountButton,
  expect,
  formAlert,
  homeLink,
  logIn,
  logOut,
  newUser,
  openFromHome,
  signUp,
  test,
} from "./fixtures";

const wrongCredentials = "Wrong username/email or password.";
const usernameTaken = "That username is taken. Try another one.";
const emailTaken = "An account already uses that email. Log in, or reset its password.";
const next = (path: string) => new URLSearchParams({ next: path }).toString();

test("sign up logs the new user in, home, whose icons go straight into the apps; /login and /signup then go on @smoke", async ({
  page,
}) => {
  const user = newUser();
  // Usernames are saved in lowercase.
  await signUp(page, { ...user, username: user.username.toUpperCase() });

  await expect(page).toHaveURL("/");
  await expect(accountButton(page, user.username)).toBeVisible();
  // Logged in, no front page (the website's): the profile and the apps, with no header or tab bar.
  await expect(page.getByRole("region", { name: siteTagline })).toHaveCount(0);
  await expect(page.getByRole("banner")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);

  await openFromHome(page, "Movies & TV Shows");
  await expect(page).toHaveURL("/shows");
  await expect(homeLink(page)).toBeVisible();
  // With a session the groups endpoint returns the user's current group.
  expect(await (await page.request.get("/api/planner/spaces")).json()).toEqual({ data: null });

  // Logged in, /login and /signup go on home or to next.
  await page.goto("/login");
  await expect(page).toHaveURL("/");
  await page.goto(`/signup?${next("/shows")}`);
  await expect(page).toHaveURL("/shows");
});

test("sign up explains what is wrong with each field, and which of the username and the email is taken, keeping what was typed", async ({
  page,
}) => {
  await signUp(page, { username: "ab", email: "not-an-email", password: "short" });
  await expect(page).toHaveURL("/signup");
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByText("Use 3-20 characters: a-z, 0-9 and _.")).toBeVisible();
  await expect(page.getByText("Enter a valid email, like name@example.com.")).toBeVisible();
  await expect(page.getByText("Use at least 10 characters.")).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  // What was typed stays, the password too.
  await expect(page.getByLabel("Username")).toHaveValue("ab");
  await expect(page.getByLabel("Email")).toHaveValue("not-an-email");
  await expect(page.getByLabel("Password")).toHaveValue("short");

  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await logOut(page, user.username);
  const other = newUser();
  await signUp(page, { ...other, username: user.username });
  await expect(page.getByText(usernameTaken)).toBeVisible();
  await expect(page.getByText(emailTaken)).toHaveCount(0);
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  await signUp(page, { ...other, email: user.email.toUpperCase() });
  await expect(page.getByText(emailTaken)).toBeVisible();
  await expect(page.getByText(usernameTaken)).toHaveCount(0);
  // Only that to change, and it's sent.
  await expect(page.getByLabel("Password")).toHaveValue(other.password);
  await page.getByLabel("Email").fill(other.email);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL("/");
});

test("the page between logging in and the next one says when it can't clear the device, with a way on", async ({
  page,
}) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await logOut(page, user.username);
  // A browser that keeps nothing: the first step of clearing the device fails.
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "diogomota-session-transition") throw new Error("No storage");
      return set.call(this, key, value);
    };
  });
  await logIn(page, user.username, user.password);
  await expect(page).toHaveURL(/\/session-transition/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Couldn’t clear this device");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(formAlert(page)).toBeVisible();
  await page.getByRole("link", { name: "Go on anyway" }).click();
  await expect(page).toHaveURL("/");
  await expect(accountButton(page, user.username)).toBeVisible();
});

test("log out from Account; log in with the username or the email, in any case, never sent off the site; a wrong password and an unknown account get the same message @smoke", async ({
  page,
}) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  // Not on / (which has no tab bar): only on Account.
  await expect(page.getByRole("button", { name: "Log out" })).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "Account settings", exact: true }).click();
  await expect(page).toHaveURL("/account");
  await page.getByRole("main").getByRole("button", { name: "Log out", exact: true }).click();
  // Logged out, home is the website: Log in and Sign up in its header.
  await expect(page).toHaveURL("/");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(header.getByRole("link", { name: "Sign Up" })).toBeVisible();
  await page.goto("/calendar");
  await expect(page).toHaveURL(`/?${next("/calendar")}`);

  await logIn(page, user.username, user.password);
  await expect(page).toHaveURL("/");
  await expect(accountButton(page, user.username)).toBeVisible();
  await logOut(page, user.username);
  await logIn(page, user.email.toUpperCase(), user.password);
  await expect(page).toHaveURL("/");
  await expect(accountButton(page, user.username)).toBeVisible();

  // next is only ever a path of this site.
  for (const target of ["//evil.example/x", "https://evil.example/", "/\\evil.example"]) {
    await logOut(page, user.username);
    await logIn(page, user.username, user.password, `/login?${next(target)}`);
    await expect(page).toHaveURL("/");
  }
  await logOut(page, user.username);

  await logIn(page, user.username, "not the password");
  await expect(formAlert(page)).toHaveText(wrongCredentials);
  await expect(page).toHaveURL("/login");
  await expect(page.getByLabel("Username or email")).toHaveValue(user.username);
  await logIn(page, newUser().email, user.password);
  await expect(formAlert(page)).toHaveText(wrongCredentials);
});

test("logged out, the apps and Account send home, with the app's login prompt, and logging in goes back; their APIs answer 401 @smoke", async ({
  page,
}) => {
  for (const path of ["/api/planner/spaces", "/api/shows/library", "/api/books", "/api/recipes", "/api/fitness"]) {
    const response = await page.request.get(path);
    expect(response.status(), path).toBe(401);
    expect(await response.json(), path).toEqual({ error: "Unauthorized" });
  }

  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await logOut(page, user.username);
  for (const path of ["/calendar", "/shows", "/shows/anything?x=1", "/account"]) {
    await page.goto(path);
    await expect(page).toHaveURL(`/?${next(path)}`);
  }

  // Account has no prompt: home's Log in and Sign up come back to it.
  await expect(page.getByRole("dialog")).toBeHidden();
  const hero = page.getByRole("main").getByRole("region", { name: siteTagline });
  const header = page.getByRole("banner");
  const back = next("/account");
  await expect(header.getByRole("link", { name: "Log in" })).toHaveAttribute("href", `/login?${back}`);
  await expect(header.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", `/signup?${back}`);
  await expect(hero.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", `/signup?${back}`);
  await expect(hero.getByRole("link", { name: "Log in", exact: true })).toHaveAttribute("href", `/login?${back}`);

  // An app's view: home, with that app's login prompt open.
  for (const [path, app] of [
    ["/shows/discover", "Movies & TV Shows"],
    ["/fitness/progress", "Fitness"],
    ["/recipes", "Recipes"],
    ["/movies/discover", "Movies & TV Shows"],
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(`/?${next(path)}`);
    await expect(page.getByRole("dialog", { name: `Log in to open ${app}` })).toBeVisible();
  }

  await page.goto("/shows");
  const prompt = page.getByRole("dialog", { name: "Log in to open Movies & TV Shows" });
  await expect(prompt).toBeVisible();
  await prompt.getByRole("link", { name: "Log in" }).click();
  await expect(page).toHaveURL(`/login?${next("/shows")}`);
  await page.getByLabel("Username or email").fill(user.username);
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/shows");
  await expect(homeLink(page)).toBeVisible();
});

test("Remember me, on to start with, keeps the session for 30 days; off, its cookie ends when the browser closes", async ({
  page,
}) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await logOut(page, user.username);
  const sessionCookie = async () =>
    (await page.context().cookies()).find((cookie) => cookie.name.endsWith("session_token"))!;

  await page.goto("/login");
  const remember = page.getByRole("checkbox", { name: "Remember me" });
  await expect(remember).toBeChecked();
  // Unticked, it stays so after a wrong password.
  await remember.uncheck();
  await page.getByLabel("Username or email").fill(user.username);
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(formAlert(page)).toHaveText(wrongCredentials);
  await expect(remember).not.toBeChecked();
  await page.getByLabel("Password", { exact: true }).fill(user.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");
  await expect(accountButton(page, user.username)).toBeVisible();
  // A cookie for this browser session only: no expiry.
  expect((await sessionCookie()).expires).toBe(-1);

  await logOut(page, user.username);
  await logIn(page, user.username, user.password);
  await expect(page).toHaveURL("/");
  await expect(accountButton(page, user.username)).toBeVisible();
  const days = ((await sessionCookie()).expires * 1000 - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(29);
});

test("opening the site on home extends the session, once a day, and its cookie with it", async ({ page }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  const cookie = async () =>
    (await page.context().cookies()).find((candidate) => candidate.name.endsWith("session_token"))!;
  const daysLeft = async () => ({
    row: await withDatabase(async (db) => {
      const { rows } = await db.query(
        `SELECT extract(epoch FROM expires_at - now()) / 86400 AS days FROM sessions
         WHERE user_id = (SELECT id FROM users WHERE username = $1)`,
        [user.username],
      );
      return Number(rows[0].days);
    }),
    cookie: ((await cookie()).expires * 1000 - Date.now()) / 86_400_000,
  });

  // As if last opened ten days ago.
  const aged = await cookie();
  await page.context().addCookies([{ ...aged, expires: Math.floor(Date.now() / 1000) + 20 * 86_400 }]);
  await withDatabase((db) =>
    db.query(
      `UPDATE sessions SET expires_at = now() + interval '20 days'
       WHERE user_id = (SELECT id FROM users WHERE username = $1)`,
      [user.username],
    ),
  );
  await page.goto("/");
  await expect(accountButton(page, user.username)).toBeVisible();
  const left = await daysLeft();
  expect(left.row).toBeGreaterThan(29);
  expect(left.cookie).toBeGreaterThan(29);
});

test("sign-up, password reset requests and login are each rate limited per client address", async ({ page }) => {
  const user = newUser();
  await signUp(page, user);
  await expect(page).toHaveURL("/");
  await logOut(page, user.username);
  // Finding a free username doesn't count, only the accounts made: five an hour.
  for (let i = 0; i < 6; i++) {
    await signUp(page, { ...newUser(), username: user.username });
    await expect(page.getByText(usernameTaken)).toBeVisible();
  }
  for (let i = 0; i < 4; i++) {
    const another = newUser();
    await signUp(page, another);
    await expect(page).toHaveURL("/");
    await logOut(page, another.username);
  }
  await signUp(page, newUser());
  await expect(formAlert(page)).toHaveText("Too many sign-ups from your network. Try again in an hour.");

  const requestReset = async (email: string) => {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
  };
  for (let i = 0; i < 5; i++) {
    await requestReset(newUser().email);
    await expect(page.getByRole("main").getByRole("status")).toContainText("we've sent it a link");
  }
  await requestReset(newUser().email);
  await expect(formAlert(page)).toHaveText("Too many reset requests from your network. Try again in an hour.");

  for (let i = 0; i < 10; i++) {
    await logIn(page, "e2e_nobody", "not the password");
    await expect(formAlert(page)).toHaveText(wrongCredentials);
  }
  await logIn(page, "e2e_nobody", "not the password");
  await expect(formAlert(page)).toHaveText("Too many login attempts. Wait 15 minutes and try again.");
});

test("a form that can't reach the site says so and keeps what was typed", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill("Ana Test");
  await page.getByLabel("Username").fill("ana_test");
  await page.getByLabel("Email").fill("ana@example.test");
  await page.getByLabel("Password").fill("correct horse battery");
  // As while a deploy restarts the app: only nginx answers.
  await page.route("**/signup", (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 502, body: "Bad Gateway" }) : route.fallback(),
  );
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(formAlert(page)).toHaveText("Couldn't reach the site, so this wasn't sent. Try again in a moment.");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Ana Test");
  await expect(page.getByLabel("Username")).toHaveValue("ana_test");
  await expect(page.getByLabel("Email")).toHaveValue("ana@example.test");

  // An action the server doesn't know, as from a page older than the site.
  await page.unroute("**/signup");
  await page.route("**/signup", (route) =>
    route.request().method() === "POST"
      ? route.fallback({ headers: { ...route.request().headers(), "next-action": "0".repeat(42) } })
      : route.fallback(),
  );
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(formAlert(page)).toHaveText(
    "The site was updated since you opened this page. Copy what you typed, load the page again and send it.",
  );
  await expect(page.getByLabel("Email")).toHaveValue("ana@example.test");
});
