import type { CSSProperties } from "react";
import { calendarColors } from "@/lib/calendar";
import { memberColors, type Group } from "@/lib/group-types";

// People's colors, as they are drawn. The one kept (lib/group-types.ts) is in the
// middle of light and dark: gold, cyan and silver hardly show on a light page, and
// purple on a dark one. Where a color is all there is to see (a bar, a dot, a
// ring), it has 3:1 on the page and on a card: as it is where it has that, a
// step darker or lighter at a time where it hasn't (test/member-colors.test.ts).

export type Member = Group["members"][number];

/** --bg and --surface of the two themes (themes.module.css): what a color is seen on. */
export const pages = { light: ["#e6e6e6", "#f4f4f4"], dark: ["#1f2023", "#28292d"] } as const;

const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = parts(hex)
    .map((value) => value / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG's contrast ratio of two colors. */
export function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** `hex` with `share` (0 to 1) of it replaced by black (0) or white (255). */
const towards = (hex: string, end: 0 | 255, share: number) =>
  `#${parts(hex)
    .map((value) =>
      Math.round(value + (end - value) * share)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

/** `hex` as it is drawn on a theme's page: 3:1 on both what is there. */
function seenOn(hex: string, theme: keyof typeof pages): string {
  for (let share = 0; share < 1; share += 0.04) {
    const color = towards(hex, theme === "light" ? 0 : 255, share);
    if (pages[theme].every((page) => contrast(color, page) >= 3.05)) return color;
  }
  return theme === "light" ? "#000000" : "#ffffff";
}

const drawn = new Map<string, { light: string; dark: string }>();
/** A person's or a followed calendar's color in Light and in Dark. */
export function memberTones(hex: string): { light: string; dark: string } {
  let tones = drawn.get(hex);
  if (!tones) drawn.set(hex, (tones = { light: seenOn(hex, "light"), dark: seenOn(hex, "dark") }));
  return tones;
}
// Worked out once for the ones there are.
for (const { hex } of [...memberColors, ...calendarColors]) memberTones(hex);

const tone = (hex: string) => {
  const { light, dark } = memberTones(hex);
  return light === dark ? light : `light-dark(${light}, ${dark})`;
};

/** The variables member.module.css draws a color with: one person's (or a followed calendar's), or two for a thing of two people. */
export function memberStyle(first: string, second?: string): CSSProperties {
  return {
    "--member": tone(first),
    ...(second && { "--member-2": tone(second) }),
  } as CSSProperties;
}

/** The color of what is for everyone, whether as the whole group or with each of them chosen: the accent, with two people on it. */
export const togetherStyle = { "--member": "var(--accent)" } as CSSProperties;

export type People = {
  /** The ones it is for, who are still members. */
  members: Member[];
  /** For everyone in the group (of two or more): one look, Together, in place of each of them. */
  together: boolean;
};

/** Who a thing is for: `isGroup`, the whole group, is the same as each of its people chosen. */
export function peopleOf(ids: readonly string[], group: Pick<Group, "members">, isGroup = false): People {
  const members = isGroup
    ? group.members
    : ids.map((id) => group.members.find((member) => member.id === id)).filter((member) => !!member);
  const everyone = group.members.length > 1 && group.members.every((member) => members.includes(member));
  return { members, together: isGroup || everyone };
}

/** The color of who a thing is for (peopleOf): Together's, one person's, or half of each of the first two. Nobody's is grey. */
export function peopleStyle({ members, together }: People): CSSProperties {
  if (together) return togetherStyle;
  if (!members.length) return { "--member": "var(--muted)" } as CSSProperties;
  return memberStyle(members[0].color, members[1]?.color);
}

/** All of the group, as it is called wherever a thing is for all of them. */
export const everyoneIn = (group: Pick<Group, "members">): string =>
  group.members.length === 2 ? "Both of you" : "Everyone";
