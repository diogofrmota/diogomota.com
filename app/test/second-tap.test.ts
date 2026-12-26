import { afterAll, beforeAll, expect, test, vi } from "vitest";

// Enough of a page for the listener: a label, and its checkbox.
class FakeElement {
  control: FakeElement | null = null;
  label: FakeElement | null = null;
  closest = () => this.label;
  contains = (other: unknown) => other === this;
}
let click: (event: object) => void;
let popupChanged: () => void;

beforeAll(async () => {
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("window", {
    addEventListener: (name: string, run: typeof click) => {
      if (name === "click") click = run;
    },
  });
  ({ popupChanged } = await import("@/components/common/second-tap"));
});
afterAll(() => vi.unstubAllGlobals());

const press = (target: FakeElement, at: number, x = 100) => {
  const event = { target, isTrusted: true, clientX: x, clientY: 50, timeStamp: at, stopPropagation() {} };
  const preventDefault = vi.fn();
  click({ ...event, preventDefault });
  return preventDefault.mock.calls.length === 0;
};

test("a tap on a label ticks its box, though a popup changed since it began; a real second tap is left out", async () => {
  const [label, box] = [new FakeElement(), new FakeElement()];
  Object.assign(label, { control: box, label });
  box.label = label;
  const at = performance.now();
  popupChanged();
  expect(press(label, at - 50)).toBe(true);
  // The browser's own click on the box, at once.
  expect(press(box, at - 50)).toBe(true);
  // A second tap there, a moment later.
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(press(box, at + 100)).toBe(false);
  expect(press(box, at + 2000)).toBe(true);
});
