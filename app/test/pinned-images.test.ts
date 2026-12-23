import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { nginxImage, postgresImage } from "../scripts/images.mjs";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");

test("Postgres, nginx and Node are pinned to an exact version and build, the same everywhere", () => {
  // Another major can't read the database's files: it needs a dump and restore (docs/operations.md).
  expect(postgresImage).toMatch(/^postgres:16\.\d+@sha256:/);
  expect(nginxImage).toMatch(/^nginx:\d+\.\d+\.\d+-alpine@sha256:/);
  expect(read("docker-compose.yml")).toContain(`image: ${postgresImage}\n`);

  const node = read("app/Dockerfile").match(/^FROM node:(\d+\.\d+\.\d+)-alpine@sha256:[0-9a-f]{64} AS base$/m)?.[1];
  expect(node).toBeDefined();
  const inCi = [...read(".github/workflows/ci.yml").matchAll(/node-version: (.*)/g)].map((match) => match[1]);
  expect(new Set(inCi)).toEqual(new Set([node]));
});
