// The exact Postgres and nginx images production runs, read from
// docker-compose.prod.yml, so that the tests run on the same ones.

import { readFileSync } from "node:fs";

const compose = readFileSync(new URL("../../docker-compose.prod.yml", import.meta.url), "utf8");

/** @param {"postgres" | "nginx"} name */
function pinned(name) {
  const image = compose.match(new RegExp(`\\b${name}:[\\w.-]+@sha256:[0-9a-f]{64}`))?.[0];
  if (!image) throw new Error(`docker-compose.prod.yml pins no ${name} image`);
  return image;
}

export const postgresImage = pinned("postgres");
export const nginxImage = pinned("nginx");
