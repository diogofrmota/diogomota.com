import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { assertTestIsolation } from "../e2e/isolation";
import { getPool } from "../lib/db";
import { findUserById, updateThemePreference } from "../lib/users";

assertTestIsolation();
afterAll(() => getPool().end());

async function account(): Promise<string> {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}

it("a new account's theme is Automatic, and the one it picks is kept", async () => {
  const id = await account();
  expect((await findUserById(id))?.themePreference).toBe("automatic");
  await updateThemePreference(id, "minimal-neutrals");
  expect((await findUserById(id))?.themePreference).toBe("minimal-neutrals");
});
