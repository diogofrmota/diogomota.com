import { expect, test } from "vitest";
import { gameChange } from "@/lib/calendar-imports";

const at = (iso: string) => new Date(iso);
const kickoff = "2027-02-14T20:30:00.000Z";
const game = (fields: object = {}) => ({
  title: "Benfica vs Porto",
  startsAt: at(kickoff),
  endsAt: at("2027-02-14T22:30:00.000Z"),
  allDay: false,
  ...fields,
});
const allDay = { startsAt: at("2027-02-14T00:00:00Z"), endsAt: at("2027-02-15T00:00:00Z"), allDay: true };
const says = (fields: object = {}) => ({
  title: "Benfica vs Porto",
  startsAt: kickoff,
  allDay: false,
  confirmed: true,
  ...fields,
});
const unknown = says({ startsAt: "2027-02-14T00:00:00.000Z", allDay: true, confirmed: false });

test("a game on All day gets its hour when the source has it", () => {
  expect(gameChange(game(allDay), says(), unknown)).toEqual(game());
  // Put on All day by someone while the hour was only likely; then it is confirmed, the same.
  expect(gameChange(game(allDay), says(), says({ confirmed: false }))).toEqual(game());
  // Before what the source said was kept: as the source says.
  expect(gameChange(game({ ...allDay, startsAt: at(kickoff) }), says(), null)).toEqual(game());
});

test("what someone changed stays while the source says the same", () => {
  expect(gameChange(game(allDay), says(), says())).toBeNull();
  expect(gameChange(game({ title: "Benfica vs Porto (we have tickets)" }), says(), says())).toBeNull();
  expect(gameChange(game({ startsAt: at("2027-02-14T19:00:00Z") }), says(), says())).toBeNull();
  // An hour of their own isn't replaced by the likely one being confirmed.
  expect(gameChange(game({ startsAt: at("2027-02-14T19:00:00Z") }), says(), says({ confirmed: false }))).toBeNull();
});

test("a game moved by the source moves, with the title and the length someone gave it", () => {
  const moved = says({ startsAt: "2027-02-15T18:00:00.000Z" });
  expect(gameChange(game({ title: "Stadium!", endsAt: at("2027-02-14T23:30:00Z") }), moved, says())).toEqual({
    title: "Stadium!",
    startsAt: at("2027-02-15T18:00:00Z"),
    endsAt: at("2027-02-15T21:00:00Z"),
    allDay: false,
  });
  expect(gameChange(game(allDay), moved, says())?.allDay).toBe(false);
  expect(gameChange(game(), says({ title: "Benfica vs FC Porto" }), says())?.title).toBe("Benfica vs FC Porto");
});
