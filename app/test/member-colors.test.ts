import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { contrast, memberTones, pages, peopleOf, type Member } from "@/components/planner/parts/member-color";
import { benficaCalendar, calendarColors } from "@/lib/calendar";
import { memberColors } from "@/lib/group-types";

const mix = (color: string, share: number, page: string) =>
  `#${[1, 3, 5]
    .map((at) => {
      const of = (hex: string) => parseInt(hex.slice(at, at + 2), 16);
      return Math.round(of(color) * share + of(page) * (1 - share))
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;

describe("people's colors, as they are drawn", () => {
  test("are worked out for the pages the themes have", () => {
    const css = readFileSync(new URL("../components/common/themes.module.css", import.meta.url), "utf8");
    for (const [bg, surface] of Object.values(pages)) expect(css).toContain(`--bg: ${bg};\n  --surface: ${surface};`);
  });

  test.each([...memberColors, ...calendarColors, { hex: benficaCalendar.color, name: benficaCalendar.name }])(
    "$name: a bar at 3:1, and a fill that shows, with text on it",
    ({ hex }) => {
      const tones = memberTones(hex);
      for (const [theme, text] of [
        ["light", "#101014"],
        ["dark", "#ececee"],
      ] as const) {
        const [bg, surface] = pages[theme];
        expect(contrast(tones[theme], bg)).toBeGreaterThanOrEqual(3);
        expect(contrast(tones[theme], surface)).toBeGreaterThanOrEqual(3);
        // member.module.css, .fill
        const fill = mix(tones[theme], 0.26, surface);
        expect(contrast(fill, surface), "seen on a card").toBeGreaterThanOrEqual(1.2);
        expect(contrast(fill, text), "text on it").toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  test("no two people's look the same", () => {
    for (const theme of ["light", "dark"] as const)
      expect(new Set(memberColors.map(({ hex }) => memberTones(hex)[theme])).size).toBe(memberColors.length);
  });
});

describe("who a thing is for", () => {
  const member = (id: string) => ({ id }) as Member;
  const group = { members: [member("a"), member("b")] };

  test("the whole group and each of its people are the same: Together", () => {
    expect(peopleOf([], group, true)).toEqual({ members: group.members, together: true });
    expect(peopleOf(["b", "a"], group).together).toBe(true);
  });

  test("some of them, without who has left", () => {
    expect(peopleOf(["b", "gone"], group)).toEqual({ members: [group.members[1]], together: false });
    expect(peopleOf(["a"], { members: [member("a")] }).together).toBe(false);
  });
});
