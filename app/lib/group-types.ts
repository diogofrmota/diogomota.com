import { memberName, type Named } from "./names";

// Distinct swatches, always paired with a name: color is never the only label.
// Mid-tone colors remain visible against both the light and dark surfaces.
export const memberColors = [
  { hex: "#4477AA", name: "Blue" },
  { hex: "#EE6677", name: "Rose" },
  { hex: "#228833", name: "Green" },
  { hex: "#CCBB44", name: "Gold" },
  { hex: "#66CCEE", name: "Cyan" },
  { hex: "#AA3377", name: "Purple" },
  { hex: "#BBBBBB", name: "Silver" },
  { hex: "#EE7733", name: "Orange" },
  { hex: "#009988", name: "Teal" },
  { hex: "#997700", name: "Ochre" },
] as const;

/** The most people in a group: a couple, a family, flatmates (docs/decisions/0030). Each has a color of their own. */
export const groupSize = memberColors.length;
/** The most groups one person is in. */
export const maxGroups = 10;
/** The longest name of a group. */
export const groupNameMax = 40;

// A group is its members, calendar, task lists and recipes.
export type Group = {
  id: string;
  /** Once someone gave it one: groupLabel says what to call it without. */
  name: string | null;
  ownerId: string;
  /** With their profile picture (lib/users.ts), or null for their initial, and their names (lib/names.ts). */
  members: (Named & { id: string; avatarUrl: string | null; color: string; role: "owner" | "member" })[];
};

/** One of the user's groups, to choose between them; its people as they are drawn (their picture, their color in it). */
export type GroupSummary = Pick<Group, "id" | "name"> & {
  members: (Named & { id: string; avatarUrl?: string | null; color?: string })[];
};

/** What a group is called: its name, or without one its other people's ("Ana & João"), or "Just you". */
export function groupLabel(group: GroupSummary, userId: string): string {
  if (group.name) return group.name;
  const others = group.members
    .filter((member) => member.id !== userId)
    .map((member) => memberName(member).split(/\s+/)[0]);
  if (!others.length) return "Just you";
  if (others.length > 3) return `${others.slice(0, 2).join(", ")} & ${others.length - 2} more`;
  return others.length === 1 ? others[0] : `${others.slice(0, -1).join(", ")} & ${others.at(-1)}`;
}

/** What is in a group: what leaving it takes from view, or deletes with its last member. */
export type GroupContents = { events: number; lists: number; tasks: number; recipes: number };

const counted = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
/** "12 events, 3 task lists (14 tasks) and 8 recipes": only what there is, or "" for an empty group. */
export function contentsText({ events, lists, tasks, recipes }: GroupContents): string {
  return new Intl.ListFormat("en-GB", { type: "conjunction" }).format([
    ...(events ? [counted(events, "event")] : []),
    ...(lists ? [`${counted(lists, "task list")} (${counted(tasks, "task")})`] : []),
    ...(recipes ? [counted(recipes, "recipe")] : []),
  ]);
}

export type Invite = { code: string; expiresAt: string };

/** An invite link's page, before joining (lib/groups.ts, previewInvite). */
export type InvitePreview = {
  /** The group it is to, and its name if it has one. */
  groupId: string;
  name: string | null;
  /** Who made it, or null for an older invite or a deleted account. */
  from: { name: string | null; username: string; color: string | null } | null;
  /** How many people the group has now. */
  members: number;
  /** "full": the group has groupSize people already. */
  state: "open" | "used" | "expired" | "gone" | "full";
};
