import { describe, expect, test } from "vitest";
import { parseQuickAdd, type QuickAddContext } from "@/lib/quick-add";

// Monday 14 December 2026.
const context: QuickAddContext = {
  today: "2026-12-14",
  userId: "me",
  members: [
    { id: "me", name: "Diogo Mota" },
    { id: "rita", name: "Rita" },
  ],
  lists: [
    { id: "groceries", name: "Groceries" },
    { id: "home", name: "Home" },
    { id: "trip", name: "Trip to Porto" },
  ],
};
const parse = (text: string, extra: Partial<QuickAddContext> = {}) => parseQuickAdd(text, { ...context, ...extra });

describe("quick add: days", () => {
  test("today, tomorrow and weekdays, the next one on or after today", () => {
    expect(parse("Dentist tomorrow")).toMatchObject({ title: "Dentist", date: "2026-12-15" });
    expect(parse("Call the bank today")).toMatchObject({ title: "Call the bank", date: "2026-12-14" });
    expect(parse("Dinner wed")).toMatchObject({ title: "Dinner", date: "2026-12-16" });
    expect(parse("Gym monday")).toMatchObject({ title: "Gym", date: "2026-12-14" });
    expect(parse("Gym next monday")).toMatchObject({ title: "Gym", date: "2026-12-21" });
    expect(parse("Market on sat")).toMatchObject({ title: "Market", date: "2026-12-19" });
  });

  test("sat and sun alone, where a day would be said", () => {
    const sat = "2026-12-19",
      sun = "2026-12-20";
    expect(parse("Cinema sat")).toMatchObject({ title: "Cinema", date: sat });
    expect(parse("Haircut sat 11am")).toMatchObject({ title: "Haircut", date: sat, time: "11:00" });
    expect(parse("Brunch 11am sun with Rita")).toMatchObject({ title: "Brunch", date: sun, time: "11:00" });
    expect(parse("Dinner Sat at 8")).toMatchObject({ title: "Dinner", date: sat, time: "08:00" });
    expect(parse("Clean the oven sat #home", { times: false })).toMatchObject({ title: "Clean the oven", date: sat });
    expect(parse("Call sat 9:30", { times: false })).toMatchObject({ title: "Call 9:30", date: sat });
    for (const title of ["Buy sun cream", "Lie in the sun", "See who sat where", "Visit Sunderland"])
      expect(parse(title)).toMatchObject({ title, date: null });
    // Another day said: the word stays one.
    expect(parse("Sun hat fri")).toMatchObject({ title: "Sun hat", date: "2026-12-18" });
    expect(parse("Cinema sat", { keep: ["sat"] })).toMatchObject({ title: "Cinema sat", date: null });
  });

  test("dates, day first, into next year once they have gone", () => {
    expect(parse("Party 31 dec")).toMatchObject({ title: "Party", date: "2026-12-31" });
    expect(parse("Party dec 31st")).toMatchObject({ title: "Party", date: "2026-12-31" });
    expect(parse("Flight 16/1")).toMatchObject({ title: "Flight", date: "2027-01-16" });
    expect(parse("Flight 3 march")).toMatchObject({ title: "Flight", date: "2027-03-03" });
    expect(parse("Renew 1/2/2028")).toMatchObject({ title: "Renew", date: "2028-02-01" });
    expect(parse("Visa in 2 weeks")).toMatchObject({ title: "Visa", date: "2026-12-28" });
  });

  test("dates that don't exist aren't dates", () => {
    expect(parse("Thing 31/2")).toMatchObject({ title: "Thing 31/2", date: null });
  });
});

describe("quick add: times", () => {
  test("am, pm, 24-hour and the Portuguese 20h", () => {
    expect(parse("Dinner wed 8pm")).toMatchObject({ title: "Dinner", date: "2026-12-16", time: "20:00" });
    expect(parse("Call 9:30")).toMatchObject({ title: "Call", time: "09:30" });
    expect(parse("Game 20h45")).toMatchObject({ title: "Game", time: "20:45" });
    expect(parse("Run at 7")).toMatchObject({ title: "Run", time: "07:00" });
    expect(parse("Lunch at noon")).toMatchObject({ title: "Lunch", time: "12:00" });
  });

  test("ranges and lengths give an end", () => {
    expect(parse("Dinner 8-10pm")).toMatchObject({ title: "Dinner", time: "20:00", endTime: "22:00" });
    expect(parse("Class 11-1pm")).toMatchObject({ time: "11:00", endTime: "13:00" });
    expect(parse("Meeting from 9 to 10:30")).toMatchObject({ title: "Meeting", time: "09:00", endTime: "10:30" });
    expect(parse("Walk at 18:00 for 1h30")).toMatchObject({ title: "Walk", time: "18:00", endTime: "19:30" });
    expect(parse("Nap at 23:30 for 2h")).toMatchObject({ time: "23:30", endTime: "01:30" });
  });

  test("numbers that aren't times stay in the title", () => {
    expect(parse("Buy 6 eggs")).toMatchObject({ title: "Buy 6 eggs", time: null });
    expect(parse("Pay €12.50 back")).toMatchObject({ title: "Pay €12.50 back", time: null });
    expect(parse("Read pages 8-10")).toMatchObject({ title: "Read pages 8-10", time: null });
    expect(parse("Buy sun cream")).toMatchObject({ title: "Buy sun cream", date: null });
  });

  test("a task has no time: its times stay in the title, its day still counts", () => {
    expect(parse("Book the 8pm table fri", { times: false })).toMatchObject({
      title: "Book the 8pm table",
      date: "2026-12-18",
      time: null,
    });
    expect(parse("Call at 9:30 for 2h", { times: false })).toMatchObject({ title: "Call at 9:30 for 2h", time: null });
  });
});

describe("quick add: repeats, people and lists", () => {
  test("every day, week, weekday and the nth of the month", () => {
    expect(parse("Vitamins every day")).toMatchObject({ title: "Vitamins", repeat: "daily", date: null });
    expect(parse("Recycling every tuesday")).toMatchObject({
      title: "Recycling",
      repeat: "weekly",
      date: "2026-12-15",
    });
    expect(parse("Pay the electricity bill every month on the 20th")).toMatchObject({
      title: "Pay the electricity bill",
      repeat: "monthly",
      date: "2026-12-20",
    });
    expect(parse("Rent every 1st")).toMatchObject({ title: "Rent", repeat: "monthly", date: "2027-01-01" });
    expect(parse("Taxes yearly")).toMatchObject({ title: "Taxes", repeat: "yearly" });
  });

  test("where nothing repeats, the words stay in the title and say the day", () => {
    expect(parse("Yoga every tuesday 6pm", { repeats: false })).toMatchObject({
      title: "Yoga every tuesday",
      date: "2026-12-15",
      time: "18:00",
      repeat: null,
      repeatIgnored: true,
    });
    expect(parse("Rent every month on the 20th", { repeats: false })).toMatchObject({
      title: "Rent every month on the 20th",
      date: "2026-12-20",
      repeatIgnored: true,
    });
    expect(parse("Yoga tuesday 6pm", { repeats: false }).repeatIgnored).toBe(false);
  });

  test("for someone, with someone (you too), both", () => {
    expect(parse("Pay the bill for Rita").people).toEqual({ everyone: false, ids: ["rita"] });
    expect(parse("Lunch with Rita").people).toEqual({ everyone: false, ids: ["me", "rita"] });
    expect(parse("Dinner with Sara wed 8pm both")).toMatchObject({
      title: "Dinner with Sara",
      people: { everyone: true },
    });
    expect(parse("Haircut for me").people).toEqual({ everyone: false, ids: ["me"] });
    expect(parse("Call Rita")).toMatchObject({ title: "Call Rita", people: null });
    expect(parse("Buy a gift for Rita's mum")).toMatchObject({ title: "Buy a gift for Rita's mum", people: null });
  });

  test("a list by the start of its name, ignoring case and accents", () => {
    expect(parse("Milk #groceries")).toMatchObject({ title: "Milk", listId: "groceries" });
    expect(parse("Book the hotel #trip")).toMatchObject({ title: "Book the hotel", listId: "trip" });
    expect(parse("Fix the tap #HOME")).toMatchObject({ title: "Fix the tap", listId: "home" });
    expect(parse("Wrap #xmas")).toMatchObject({ title: "Wrap #xmas", listId: null });
    expect(parse("Pão #groceries", { lists: [{ id: "c", name: "Compras de pão" }] })).toMatchObject({
      listId: null,
    });
    expect(parse("Pão #compras", { lists: [{ id: "c", name: "Compras de pão" }] })).toMatchObject({ listId: "c" });
  });

  test("all of it at once, with where each part is", () => {
    const text = "Pay the electricity bill every month on the 20th for Rita #home";
    const parsed = parse(text);
    expect(parsed).toMatchObject({
      title: "Pay the electricity bill",
      repeat: "monthly",
      date: "2026-12-20",
      people: { everyone: false, ids: ["rita"] },
      listId: "home",
    });
    expect(parsed.tokens.map((t) => [t.kind, t.text])).toEqual([
      ["repeat", "every month"],
      ["repeat", "on the 20th"],
      ["people", "for Rita"],
      ["list", "#home"],
    ]);
    expect(parsed.tokens.every((t) => text.slice(t.start, t.end) === t.text)).toBe(true);
  });
});

describe("quick add: what stays words", () => {
  test("a line that would be all parts is all title", () => {
    expect(parse("Tomorrow")).toMatchObject({ title: "Tomorrow", date: null, tokens: [] });
  });

  test("a token kept as words is skipped", () => {
    expect(parse("Dentist tomorrow 9am", { keep: ["9am"] })).toMatchObject({
      title: "Dentist 9am",
      date: "2026-12-15",
      time: null,
    });
  });

  test("text without anything to find is its own title", () => {
    expect(parse("  Bring a bottle of wine ")).toMatchObject({ title: "Bring a bottle of wine", tokens: [] });
  });
});
