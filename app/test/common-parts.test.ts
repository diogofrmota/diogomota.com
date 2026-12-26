import { describe, expect, test } from "vitest";
import { isSecondTap } from "@/components/common/second-tap";
import { shortened } from "@/components/common/Undo";

describe("the second tap of a double tap", () => {
  const first = { x: 100, y: 200, at: 1000 };

  test("is left out where the first one opened or closed a popup", () => {
    expect(isSecondTap({ x: 104, y: 198, at: 1300 }, first, 1010)).toBe(true);
  });

  test("goes through anywhere else, later, or with no popup changed", () => {
    expect(isSecondTap({ x: 140, y: 200, at: 1300 }, first, 1010)).toBe(false);
    expect(isSecondTap({ x: 100, y: 200, at: 1600 }, first, 1010)).toBe(false);
    expect(isSecondTap({ x: 100, y: 200, at: 1100 }, first, 900)).toBe(false);
    expect(isSecondTap(first, null, 1000)).toBe(false);
  });
});

describe("the Undo message's words", () => {
  test("a long name is cut short, and how the message ends is kept", () => {
    expect(shortened("Moved “Dinner with everyone from the old office” to Fri 25 Dec")).toBe(
      "Moved “Dinner with everyone from th…” to Fri 25 Dec",
    );
  });

  test("a name of up to 32 letters is whole", () => {
    expect(shortened("Deleted “Christmas dinner at Ana’s place”")).toBe("Deleted “Christmas dinner at Ana’s place”");
  });
});
