import { expect, test } from "vitest";
import { layersOf, shownIn } from "@/components/planner/CalendarSide";
import type { CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";

const group = (...ids: string[]) => ({ id: "s", ownerId: ids[0], members: ids.map((id) => ({ id })) }) as Group;
const event = (assigneeIds: string[], fields: Partial<CalendarEvent> = {}) =>
  ({ assigneeIds, isGroup: false, sourceId: null, ...fields }) as CalendarEvent;

test("an event for both is Together's; one for one of them, or in a group of one, is theirs", () => {
  const two = group("ana", "rui");
  expect(layersOf(event(["ana", "rui"]), two)).toEqual(["together"]);
  expect(layersOf(event([], { isGroup: true }), two)).toEqual(["together"]);
  expect(layersOf(event(["rui"]), two)).toEqual(["member:rui"]);
  expect(layersOf(event(["ana"]), group("ana"))).toEqual(["member:ana"]);
  expect(layersOf(event(["ana", "rui"], { sourceId: "benfica:1" }), two)).toEqual(["feed:benfica"]);
  const calendar = { id: "work", kind: "link" as const, name: "Work", color: "#7766CC" };
  expect(layersOf(event([], { isGroup: true, sourceId: "work:1", calendar }), two)).toEqual(["feed:work"]);
  // Together hidden hides it; both people hidden doesn't.
  expect(shownIn(new Set(["together"]), two)(event(["ana", "rui"]))).toBe(false);
  expect(shownIn(new Set(["member:ana", "member:rui"]), two)(event(["ana", "rui"]))).toBe(true);
  // Alone there is no Together to tick, hidden before or not: what is for the group goes by their own.
  const forAll = event([], { isGroup: true });
  expect(shownIn(new Set(["together"]), group("ana"))(forAll)).toBe(true);
  expect(shownIn(new Set(["member:ana"]), group("ana"))(forAll)).toBe(false);
});
