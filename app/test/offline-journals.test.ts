import { expect, test } from "vitest";
import { clearKeptViews, unsentChanges } from "@/lib/offline-journals";

const journal = (count: number) =>
  JSON.stringify({ format: "operations-v1", mutations: Array.from({ length: count }, (_, i) => ({ i })) });

/** Storage whose keys are listed by Object.keys, as a browser's is. */
function storageOf(entries: Record<string, string>) {
  const storage = { ...entries } as Record<string, string>;
  Object.defineProperties(storage, {
    getItem: { value: (key: string) => storage[key] ?? null },
    removeItem: { value: (key: string) => void delete storage[key] },
  });
  return storage as unknown as Storage;
}
const kept = () => ({
  "diogomota-cache:ana:fitness:v1:pending": journal(2),
  "diogomota-cache:ana:shared:v1:tab:x:pending": journal(1),
  "diogomota-cache:ana:recipes:v1:pending": journal(0),
  "diogomota-cache:ana:recipes:v1": JSON.stringify({ clientState: { mutations: [], queries: ["private"] } }),
  "diogomota-cache:bia:shows:v1:pending": '{"format":"future"}',
  "diogomota-cache:bia:fitness:v1:pending": journal(1),
  "planner-view": "month",
});

test("ending a session deletes the kept views and empty journals, and nobody's unsent changes", () => {
  const storage = storageOf(kept());
  clearKeptViews(storage);
  expect(Object.keys(storage).sort()).toEqual([
    "diogomota-cache:ana:fitness:v1:pending",
    "diogomota-cache:ana:shared:v1:tab:x:pending",
    "diogomota-cache:bia:fitness:v1:pending",
    "diogomota-cache:bia:shows:v1:pending",
    "planner-view",
  ]);
});

test("one user's changes are deleted when they ask, and only theirs", () => {
  const storage = storageOf(kept());
  clearKeptViews(storage, "ana");
  expect(Object.keys(storage).sort()).toEqual([
    "diogomota-cache:bia:fitness:v1:pending",
    "diogomota-cache:bia:shows:v1:pending",
    "planner-view",
  ]);
});

test("what is waiting is counted by user, an unreadable journal too", () => {
  const storage = storageOf(kept());
  expect(unsentChanges(storage, "ana")).toEqual({
    count: 3,
    apps: ["Fitness", "Planner"],
    journals: ["fitness", "shared"],
  });
  expect(unsentChanges(storage, "bia")).toEqual({
    count: 2,
    apps: ["Fitness", "Trackers"],
    journals: ["fitness", "shows"],
  });
  expect(unsentChanges(storage, "carla")).toEqual({ count: 0, apps: [], journals: [] });
});
