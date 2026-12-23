import { expect, test } from "vitest";
import { layersOf, shownIn } from "@/components/shared/CalendarSide";
import type { CalendarEvent } from "@/lib/calendar";
import type { Space } from "@/lib/space-types";

const space = (...ids: string[]) => ({ id: "s", ownerId: ids[0], members: ids.map((id) => ({ id })) }) as Space;
const event = (assigneeIds: string[], fields: Partial<CalendarEvent> = {}) =>
  ({ assigneeIds, isGroup: false, sourceId: null, ...fields }) as CalendarEvent;

test("an event for both is Together's; one for one of them, or in a group of one, is theirs", () => {
  const two = space("ana", "rui");
  expect(layersOf(event(["ana", "rui"]), two)).toEqual(["together"]);
  expect(layersOf(event([], { isGroup: true }), two)).toEqual(["together"]);
  expect(layersOf(event(["rui"]), two)).toEqual(["member:rui"]);
  expect(layersOf(event(["ana"]), space("ana"))).toEqual(["member:ana"]);
  expect(layersOf(event(["ana", "rui"], { sourceId: "benfica:1" }), two)).toEqual(["feed:benfica"]);
  // Together hidden hides it; both people hidden doesn't.
  expect(shownIn(new Set(["together"]), two)(event(["ana", "rui"]))).toBe(false);
  expect(shownIn(new Set(["member:ana", "member:rui"]), two)(event(["ana", "rui"]))).toBe(true);
});
