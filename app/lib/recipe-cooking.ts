// What is kept of a recipe being cooked (components/recipes/useCooking.ts).

export type Cooking = {
  /** The servings chosen; none: as it is written. */
  servings?: number;
  /** How many it was written for as they were chosen. */
  written?: number;
  /** The ingredients ticked off (lineKeys). */
  done: string[];
  /** When it last changed. */
  at: number;
};

/** Ticks this old are from the last time it was cooked: it starts again without them. The servings stay. */
const ticksLast = 36 * 60 * 60_000;

/**
 * What tells each ingredient from the others: its line, and which of them when it is
 * there twice. So a tick stays on its ingredient when another is added above it.
 */
export function lineKeys(lines: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const n = (seen.get(line) ?? 0) + 1;
    seen.set(line, n);
    return n === 1 ? line : `${line}#${n}`;
  });
}

/** What was kept, for a recipe now `written` for so many: the servings chosen go when that has changed. */
export function readCooking(text: string | null, written: number, now = Date.now()): Cooking {
  const none: Cooking = { done: [], at: 0 };
  try {
    const kept = JSON.parse(text ?? "null") as Partial<Cooking> | null;
    if (!kept || typeof kept.at !== "number") return none;
    const { servings, done } = kept;
    return {
      ...(kept.written === written && Number.isInteger(servings) && servings! >= 1 && servings! <= 100 && { servings }),
      done: now - kept.at < ticksLast && Array.isArray(done) ? done.filter((key) => typeof key === "string") : [],
      at: kept.at,
    };
  } catch {
    return none;
  }
}
