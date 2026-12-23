import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, it } from "vitest";
import { postgresImage } from "../scripts/images.mjs";

/** A script of infra/, in a container of its own with a stub for docker. */
function run(script: string) {
  const root = path.resolve("..");
  return execFileSync(
    "docker",
    ["run", "--rm", "-v", `${root}:/repo:ro`, postgresImage, "bash", `/repo/infra/${script}`],
    { encoding: "utf8", timeout: 120000, windowsHide: true },
  );
}

it("a backup says what it couldn't back up, and prunes only what it did", () => {
  expect(run("test-backup.sh")).toContain("PASS:");
}, 120000);

it("a deploy that fails leaves or brings back a version that works", () => {
  expect(run("test-deploy.sh")).toContain("PASS:");
}, 120000);
