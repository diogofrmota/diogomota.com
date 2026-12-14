import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { remember } from "@/lib/server-cache";

// The server's memory of TMDB's and Open Library's answers (lib/server-cache.ts).
describe("remember", () => {
  const hour = 60 * 60_000;
  let key = 0;
  const next = () => `test/${++key}`;
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks once while fresh, and again once it's too old", async () => {
    const id = next();
    const load = vi.fn(async () => load.mock.calls.length);
    expect(await remember(id, hour, load)).toBe(1);
    expect(await remember(id, hour, load)).toBe(1);
    vi.advanceTimersByTime(hour + 1);
    expect(await remember(id, hour, load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("past fresh, gives the kept answer at once and loads a new one behind it, once", async () => {
    const id = next();
    let finish!: (value: string) => void;
    const load = vi.fn(() =>
      load.mock.calls.length === 1 ? Promise.resolve("old") : new Promise<string>((resolve) => (finish = resolve)),
    );
    expect(await remember(id, hour, load, 24 * hour)).toBe("old");
    vi.advanceTimersByTime(2 * hour);
    // Old, still kept: the old answer, without waiting; one new load, however many ask.
    expect(await remember(id, hour, load, 24 * hour)).toBe("old");
    expect(await remember(id, hour, load, 24 * hour)).toBe("old");
    expect(load).toHaveBeenCalledTimes(2);
    // Once it has loaded, it takes the old one's place, fresh again.
    finish("new");
    await vi.waitFor(async () => expect(await remember(id, hour, load, 24 * hour)).toBe("new"));
    expect(load).toHaveBeenCalledTimes(2);
    // Past what is kept: waited for, as the first time.
    vi.advanceTimersByTime(25 * hour);
    const waited = remember(id, hour, load, 24 * hour);
    finish("newest");
    expect(await waited).toBe("newest");
  });

  it("keeps the old answer when loading it again fails, and never keeps a failure", async () => {
    const id = next();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let fail = false;
    const load = vi.fn(async () => {
      if (fail) throw new Error("TMDB is down");
      return "list";
    });
    expect(await remember(id, hour, load, 24 * hour)).toBe("list");
    vi.advanceTimersByTime(2 * hour);
    fail = true;
    expect(await remember(id, hour, load, 24 * hour)).toBe("list");
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
    // Still the old one, and tried again.
    expect(await remember(id, hour, load, 24 * hour)).toBe("list");
    expect(load).toHaveBeenCalledTimes(3);

    const other = next();
    await expect(remember(other, hour, load)).rejects.toThrow("TMDB is down");
    fail = false;
    expect(await remember(other, hour, load)).toBe("list");
  });
});
