const kept = new WeakMap<object, Map<string, unknown>>();

/**
 * Something worked out from the data once for as long as that data is the same,
 * also when the part of Progress that shows it goes and comes back: with years
 * logged, the records and the milestones take longer than a tap should.
 * `name` says what it is, with what else it depends on (the day, the period).
 */
export function remember<T>(from: object, name: string, make: () => T): T {
  let known = kept.get(from);
  if (!known) kept.set(from, (known = new Map()));
  if (!known.has(name)) known.set(name, make());
  return known.get(name) as T;
}
