import { globSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("server actions are whole files, so none closes over a variable: next.config.ts's key has nothing to keep secret", () => {
  const files = globSync("{app,components,hooks,lib}/**/*.{ts,tsx}").map((file) => readFileSync(file, "utf8"));
  const withActions = files.filter((source) => /^\s*["']use server["'];?/m.test(source));
  expect(withActions.length).toBeGreaterThan(3);
  for (const source of withActions) {
    expect(source).toMatch(/^["']use server["'];/);
    expect(source.match(/["']use server["']/g)).toHaveLength(1);
  }
});
