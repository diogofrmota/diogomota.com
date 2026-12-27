import { expect, test } from "vitest";
import { daysText, daysUntil } from "@/lib/countdown";
import { episodeNews } from "@/lib/episode-alerts";

test("the days until an event are Lisbon's, and it counts until its last day is over", () => {
  // A week's trip, all day: from the 8th to the 14th.
  const trip = { startsAt: "2027-01-08T00:00:00.000Z", endsAt: "2027-01-15T00:00:00.000Z" };
  const text = (day: string) => {
    const days = daysUntil(trip, day);
    return days === null ? null : daysText(days);
  };
  expect(text("2026-12-27")).toBe("In 12 days");
  expect(text("2027-01-07")).toBe("Tomorrow");
  expect(text("2027-01-08")).toBe("Today");
  expect(text("2027-01-14")).toBe("On now");
  expect(text("2027-01-15")).toBeNull();
  // Summer time: 00:00 in Lisbon is 23:00 the day before.
  const holiday = { startsAt: "2027-07-09T23:00:00.000Z", endsAt: "2027-07-10T23:00:00.000Z" };
  expect(daysUntil(holiday, "2027-07-09")).toBe(1);
  expect(daysUntil(holiday, "2027-07-10")).toBe(0);
  expect(daysUntil(holiday, "2027-07-11")).toBeNull();
});

test("new episodes in words: one, several, and a season that starts", () => {
  expect(episodeNews([10, 8], 12, 13)).toBe("New episode: S2 E3");
  expect(episodeNews([10, 8], 12, 15)).toBe("3 new episodes, from S2 E3");
  expect(episodeNews([10, 8], 10, 11)).toBe("Season 2 has started");
  expect(episodeNews([10, 8], 10, 18)).toBe("Season 2 is out");
  expect(episodeNews([10], 0, 1)).toBe("New episode: S1 E1");
});
