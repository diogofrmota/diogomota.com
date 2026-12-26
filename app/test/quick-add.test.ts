import { describe, expect, test } from "vitest";
import { mentionOf, parseQuickAdd, simpleRepeat, type QuickAddContext } from "@/lib/quick-add";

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

  test("a day counted from another", () => {
    expect(parse("Lunch day after tomorrow")).toMatchObject({ title: "Lunch", date: "2026-12-16" });
    expect(parse("Lunch the day after tomorrow at 1pm")).toMatchObject({
      title: "Lunch",
      date: "2026-12-16",
      time: "13:00",
    });
    expect(parse("Pack the day before friday")).toMatchObject({ title: "Pack", date: "2026-12-17" });
    expect(parse("Rest the day after sunday")).toMatchObject({ title: "Rest", date: "2026-12-21" });
    expect(parse("Call back a week from tomorrow")).toMatchObject({ title: "Call back", date: "2026-12-22" });
  });

  test("sat and sun alone, where a day would be said", () => {
    const sat = "2026-12-19",
      sun = "2026-12-20";
    expect(parse("Cinema sat")).toMatchObject({ title: "Cinema", date: sat });
    expect(parse("Haircut sat 11am")).toMatchObject({ title: "Haircut", date: sat, time: "11:00" });
    expect(parse("Brunch 11am sun with @Rita")).toMatchObject({ title: "Brunch", date: sun, time: "11:00" });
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

  test("this friday, and the part of the day said with a day", () => {
    const fri = "2026-12-18";
    expect(parse("Pay rent this friday")).toMatchObject({ title: "Pay rent", date: fri });
    expect(parse("Drinks friday night 9pm")).toMatchObject({ title: "Drinks", date: fri, time: "21:00" });
    expect(parse("Dinner tomorrow night at 8pm")).toMatchObject({ title: "Dinner", date: "2026-12-15", time: "20:00" });
    expect(parse("Vacuum every saturday morning")).toMatchObject({ title: "Vacuum", repeat: "weekly" });
    // The title's own words stay in it, and still say the day.
    expect(parse("Saturday morning market")).toMatchObject({ title: "Saturday morning market", date: "2026-12-19" });
  });

  test("days and times as written in Portugal", () => {
    expect(parse("Jantar 24/12 20h30")).toMatchObject({ title: "Jantar", date: "2026-12-24", time: "20:30" });
    expect(parse("Jantar com a Rita 16/12 20h")).toMatchObject({
      title: "Jantar com a Rita",
      date: "2026-12-16",
      time: "20:00",
    });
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

  test("minutes after a dot, and a.m. and p.m.", () => {
    expect(parse("Dinner at 7.30pm")).toMatchObject({ title: "Dinner", time: "19:30" });
    expect(parse("Dinner 7.30pm")).toMatchObject({ title: "Dinner", time: "19:30" });
    expect(parse("Dentist at 9.15")).toMatchObject({ title: "Dentist", time: "09:15" });
    expect(parse("Dinner tomorrow 7:30 p.m.")).toMatchObject({ title: "Dinner", date: "2026-12-15", time: "19:30" });
    expect(parse("Cinema 7.30-9.15pm")).toMatchObject({ title: "Cinema", time: "19:30", endTime: "21:15" });
    // An amount, a version or a longer number isn't one.
    for (const title of [
      "Buy 1.50 of ham",
      "Sell at 12.50 €",
      "Sell it at 12.50 euros",
      "Install 7.30",
      "Run 1.10-2.30",
    ])
      expect(parse(title)).toMatchObject({ title, time: null });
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
    const text = "Pay the electricity bill every month on the 20th for @Rita #home";
    const parsed = parse(text);
    expect(parsed).toMatchObject({
      title: "Pay the electricity bill",
      repeat: "monthly",
      date: "2026-12-20",
      people: { everyone: false, ids: ["rita"] },
      listId: "home",
    });
    expect(parsed.tokens.map((t) => [t.kind, t.text])).toEqual([
      ["repeat", "every month on the 20th"],
      ["people", "for @Rita"],
      ["list", "#home"],
    ]);
    expect(parsed.tokens.every((t) => text.slice(t.start, t.end) === t.text)).toBe(true);
  });
});

describe("quick add: what stays words", () => {
  const words = (title: string, extra: Partial<QuickAddContext> = {}) =>
    expect(parse(title, extra)).toMatchObject({
      title,
      date: null,
      time: null,
      repeat: null,
      people: null,
      tokens: [],
    });

  test("a number of weeks, days or hours isn't a day of the month", () => {
    for (const title of [
      "Water plants every 2 weeks",
      "Antibiotic every 8 hours",
      "Vet every 2 weeks",
      "Bins every 2nd week",
      "Yoga every other tuesday",
      "Clean every weekday",
      "Room on the 1st floor",
    ])
      words(title);
    // In Calendar, where nothing repeats, it says so.
    expect(parse("Vet every 2 weeks", { repeats: false })).toMatchObject({ date: null, repeatIgnored: true });
    expect(parse("Help each other move", { repeats: false }).repeatIgnored).toBe(false);
    expect(parse("Water plants every 2 weeks on friday")).toMatchObject({
      title: "Water plants every 2 weeks",
      date: "2026-12-18",
      repeat: null,
    });
    expect(parse("Rent every 20 #home")).toMatchObject({ title: "Rent", repeat: "monthly", listId: "home" });
  });

  test("a day's or somebody's something, with either apostrophe", () => {
    for (const title of ["Print Friday's tickets", "Print Friday’s tickets", "Buy tomorrow’s lunch"]) words(title);
    for (const title of ["Dinner with Rita’s parents", "Dinner with Rita's parents"])
      expect(parse(`${title} sat 8pm`)).toMatchObject({ title, date: "2026-12-19", time: "20:00", people: null });
    words("Dinner with Rita and João");
  });

  test("fractions, but not a day with nothing, or another part, after it", () => {
    words("Buy 1/2 kg butter");
    words("Buy 3/4 cup of sugar");
    expect(parse("Dentist 1/2")).toMatchObject({ title: "Dentist", date: "2027-02-01" });
    expect(parse("Dentist 1/2 with @Rita 9am")).toMatchObject({ title: "Dentist", date: "2027-02-01", time: "09:00" });
  });

  test("several days, in a task, which has one", () => {
    for (const title of ["Trip 27-30 dec", "Trip 27/12-30/12", "Trip fri to sun", "Trip 27 dec to 3 jan"]) {
      words(title, { times: false });
      expect(parse(title, { times: false }).severalDays).toBe(true);
    }
  });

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

describe("quick add: a date with its month beats the weekday beside it", () => {
  test.each([
    ["Dentist fri 5 feb", "2027-02-05"],
    ["Dentist friday, 5 feb", "2027-02-05"],
    ["Dentist on fri 5th of february", "2027-02-05"],
    ["Dentist 5 feb (fri)", "2027-02-05"],
    ["Dentist 5 feb fri", "2027-02-05"],
    ["Dentist fri feb 5", "2027-02-05"],
    ["Dentist fri 5/2", "2027-02-05"],
    // The 5th of February isn't a Monday: the date still counts.
    ["Dentist mon 5 feb", "2027-02-05"],
    ["Dentist tomorrow 15 dec", "2026-12-15"],
    ["Dentist fri the 5th", "2027-02-05"],
    ["Dentist sexta 5 fev", "2027-02-05"],
    ["Dentist sexta dia 5", "2027-02-05"],
    ["Dentist sexta-feira, 5 de fevereiro", "2027-02-05"],
  ])("%s", (text, date) => {
    expect(parse(text)).toMatchObject({ title: "Dentist", date });
  });
  test("apart, the weekday is the title's", () => {
    expect(parse("Friday dinner 5 feb")).toMatchObject({ title: "Friday dinner", date: "2027-02-05" });
  });
});

describe("quick add: which half of the day", () => {
  test.each([
    // The end is the first one after the start.
    ["Work 9am to 5", "09:00", "17:00"],
    ["Work 9am-5", "09:00", "17:00"],
    ["Work 9am to 11", "09:00", "11:00"],
    ["Work 9am-12", "09:00", "12:00"],
    ["Work 11am to 12:30", "11:00", "12:30"],
    ["Work 9am to 5:30", "09:00", "17:30"],
    ["Work 9am to 9", "09:00", "21:00"],
    ["Work 1pm-3", "13:00", "15:00"],
    ["Work 8pm to 10", "20:00", "22:00"],
    ["Work 8pm-12", "20:00", "00:00"],
    ["Work 10pm to 2", "22:00", "02:00"],
    ["Work 11pm-7", "23:00", "07:00"],
    ["Work 11pm-1am", "23:00", "01:00"],
    ["Work from 9 to 5", "09:00", "17:00"],
    ["Work from 9 to 12", "09:00", "12:00"],
    ["Work from 10 to 2", "10:00", "14:00"],
    ["Work from 9:30 to 10", "09:30", "10:00"],
    ["Work from 14 to 16", "14:00", "16:00"],
    ["Work 22:00-06:00", "22:00", "06:00"],
    // The start is the last one before the end.
    ["Work 9-5pm", "09:00", "17:00"],
    ["Work 8-10pm", "20:00", "22:00"],
    ["Work 11-1pm", "11:00", "13:00"],
    ["Work 12-2pm", "12:00", "14:00"],
    ["Work 9-12pm", "09:00", "12:00"],
    ["Work 9-11am", "09:00", "11:00"],
    ["Work 10-2am", "22:00", "02:00"],
    ["Work 8 to midnight", "20:00", "00:00"],
    ["Work 10 to noon", "10:00", "12:00"],
    // Said around it.
    ["Work at 8 tonight", "20:00", null],
    ["Work at 8:30 tonight", "20:30", null],
    ["Work tonight at 8", "20:00", null],
    ["Work tonight 8:30", "20:30", null],
    ["Work tomorrow night at 8", "20:00", null],
    ["Work friday evening at 7", "19:00", null],
    ["Work sat night at 9", "21:00", null],
    ["Work tomorrow afternoon at 3", "15:00", null],
    ["Work tomorrow morning at 8", "08:00", null],
    ["Work at 8 this evening", "20:00", null],
    ["Work at 8 in the evening", "20:00", null],
    ["Work at 8 in the morning", "08:00", null],
    ["Work at 9 at night", "21:00", null],
    ["Work every evening at 7", "19:00", null],
    ["Work tonight at 20:00", "20:00", null],
    ["Work tonight 8 to 10", null, null],
    // A bare hour right after the part of the day it is in.
    ["Work tonight 8", "20:00", null],
    ["Work tomorrow morning 9", "09:00", null],
    ["Work friday night 9 with @Rita", "21:00", null],
    ["Work 8 to 10 tonight", "20:00", "22:00"],
    ["Work from 10 to 1 tonight", "22:00", "01:00"],
    ["Work tonight from 8 to 10", "20:00", "22:00"],
    ["Work from 1 to 3 in the afternoon", "13:00", "15:00"],
    ["Work at 8", "08:00", null],
    ["Work at 8 o'clock", "08:00", null],
    ["Work at 12", "12:00", null],
    ["Work at 12am", "00:00", null],
    ["Work at 8 tonight for 2h", "20:00", "22:00"],
    ["Work at 8pm for an hour and a half", "20:00", "21:30"],
  ])("%s", (text, time, endTime) => {
    expect(parse(text)).toMatchObject({ time, endTime });
    if (time) expect(parse(text).title).toBe("Work");
  });
  test("a number after the part of the day that isn't its hour stays in the title", () => {
    expect(parse("Dinner tonight 8 people")).toMatchObject({ title: "Dinner tonight 8 people", time: null });
    expect(parse("Dinner tonight 8", { times: false })).toMatchObject({ title: "Dinner tonight 8", time: null });
  });
  test("after midnight of a night is the next day", () => {
    expect(parse("Drinks friday night at 1am")).toMatchObject({ title: "Drinks", date: "2026-12-19", time: "01:00" });
    expect(parse("Fireworks tonight at 12")).toMatchObject({ date: "2026-12-15", time: "00:00" });
    expect(parse("Drinks friday night at 11pm")).toMatchObject({ date: "2026-12-18", time: "23:00" });
  });
  test("hours that don't exist stay words", () => {
    for (const title of ["Work 15pm", "Work at 25", "Work 9:75"])
      expect(parse(title)).toMatchObject({ title, time: null });
  });
});

describe("quick add: several days in a row", () => {
  test.each([
    ["Trip 27-30 dec", "2026-12-27", "2026-12-30"],
    ["Trip 27 - 30 dec", "2026-12-27", "2026-12-30"],
    ["Trip 27–30 december", "2026-12-27", "2026-12-30"],
    ["Trip 27th to 30th dec", "2026-12-27", "2026-12-30"],
    ["Trip dec 27-30", "2026-12-27", "2026-12-30"],
    ["Trip 27 dec to 30 dec", "2026-12-27", "2026-12-30"],
    ["Trip from 27 to 30 dec", "2026-12-27", "2026-12-30"],
    ["Trip 27/12-30/12", "2026-12-27", "2026-12-30"],
    ["Trip 27-30/12", "2026-12-27", "2026-12-30"],
    ["Trip 27 dec - 3 jan", "2026-12-27", "2027-01-03"],
    ["Trip 27 dec 2027 - 3 jan 2028", "2027-12-27", "2028-01-03"],
    ["Trip 27 dec - 3 jan 2028", "2027-12-27", "2028-01-03"],
    ["Trip fri 5 - sun 7 feb", "2027-02-05", "2027-02-07"],
    ["Trip fri 5 feb - sun 7 feb", "2027-02-05", "2027-02-07"],
    ["Trip 27 and 28 dec", "2026-12-27", "2026-12-28"],
    ["Trip fri to sun", "2026-12-18", "2026-12-20"],
    ["Trip fri-sun", "2026-12-18", "2026-12-20"],
    ["Trip on sat and sun", "2026-12-19", "2026-12-20"],
    ["Trip sat and sun", "2026-12-19", "2026-12-20"],
    ["Trip mon–fri", "2026-12-14", "2026-12-18"],
    ["Trip tomorrow to friday", "2026-12-15", "2026-12-18"],
    ["Trip 27 a 30 de dezembro", "2026-12-27", "2026-12-30"],
    ["Trip de 27 de dezembro a 3 de janeiro", "2026-12-27", "2027-01-03"],
    ["Trip de sexta a domingo", "2026-12-18", "2026-12-20"],
    ["Trip seg-sex", "2026-12-14", "2026-12-18"],
    ["Trip hoje e amanhã", "2026-12-14", "2026-12-15"],
  ])("%s", (text, date, endDate) => {
    expect(parse(text)).toMatchObject({ title: "Trip", date, endDate, time: null, severalDays: false });
  });
  test("one already on is this one, not next year's", () => {
    expect(parse("Trip 27-30 dec", { today: "2026-12-28" })).toMatchObject({
      date: "2026-12-27",
      endDate: "2026-12-30",
    });
    expect(parse("Trip 27 dec - 3 jan", { today: "2027-01-02" })).toMatchObject({
      date: "2026-12-27",
      endDate: "2027-01-03",
    });
    expect(parse("Course 1 mar - 30 jun")).toMatchObject({ date: "2027-03-01", endDate: "2027-06-30" });
  });
  test("they are all day: a time stays in the title", () => {
    expect(parse("Festival 27-30 dec 8pm")).toMatchObject({ title: "Festival 8pm", endDate: "2026-12-30", time: null });
  });
  test("days that aren't in a row, or go backwards, stay words, and it says so", () => {
    for (const title of ["Trip 30-27 dec", "Trip 2 and 5 feb", "Yoga mon and thu"])
      expect(parse(title)).toMatchObject({ title, date: null, endDate: null, severalDays: true });
  });
  test("days with more words after them aren't read as several, and it says so", () => {
    expect(parse("Trip 27-30 dec to Porto")).toMatchObject({ title: "Trip 27-30 dec to Porto", severalDays: true });
    expect(parse("Add 1/2-3/4 cup of milk")).toMatchObject({ severalDays: false });
  });
  test("a day and its hours, or a number of something, is one day", () => {
    expect(parse("Gym 16 dec 9-11am")).toMatchObject({
      title: "Gym",
      date: "2026-12-16",
      time: "09:00",
      endDate: null,
    });
    expect(parse("Gym dec 16 9-11am")).toMatchObject({ title: "Gym", time: "09:00", endDate: null });
    expect(parse("Gym 16 dec - 9am")).toMatchObject({ date: "2026-12-16", time: "09:00", endDate: null });
    expect(parse("Read pages 8-10 fri")).toMatchObject({ title: "Read pages 8-10", date: "2026-12-18", endDate: null });
    expect(parse("Dentist - 30 dec")).toMatchObject({ title: "Dentist", date: "2026-12-30", endDate: null });
  });
});

describe("quick add: titles keep their words", () => {
  // Nothing in these is a day, a time, a repeat or a person.
  test.each([
    "Turn the heating on",
    "Turn on the heating",
    "Call mum on arrival",
    "Log on",
    "Find out what is on",
    "Look at",
    "Stand by",
    "Put the kettle on",
    "What we walked by",
    "Look at 8 houses",
    "Dinner at 10 Downing Street",
    "Buy 6 eggs at the market",
    "Buy 2 set menus",
    "Rate it 5 out of 10",
    "Buy 1 set",
    "You may 5 times",
    "Which 5 may come",
    "March 4 miles",
    "Room on the 1st floor",
    "Pass on the 2nd attempt",
    "Every 3rd customer",
    "Buy the daily mail",
    "Buy daily bread",
    "Weekly shop",
    "Print the monthly report",
    "Help each other",
    "Watch Black Friday",
    "Good Friday",
    "Watch Freaky Friday",
    "Rest in the sun",
    "Plants for full sun",
    "Buy sun cream",
    "See where the cat sat",
    "Buy sat nav",
    "Sleep on sun loungers",
    "Around the world in 80 days",
    "Learn it in a day",
    "Support is 24/7",
    "24/7 support",
    "Buy 1/2 kg butter",
    "Buy 1/2-3/4 cup of sugar",
    "8/10 people like it",
    "Bake for 30 min",
    "Antibiotic for 2h",
    "Sleep 8h of the night",
    "Book a 10h flight",
    "Watch 3:10 to Yuma",
    "Watch High Noon",
    "Closed until friday",
    "Call after 5pm",
    "The friday meeting",
    "Ask about last friday",
    "The tonight show",
    "USA Today",
    "Watch Tomorrow Never Dies",
    "Take 2 pills in the morning",
    "Take 1 at night",
    "Birthday present for Rita",
    "Present for Rita and me",
    "Dinner with Rita",
    "Games for both",
    "Card from all of us",
    "Email rita@rita.com",
    "Meet @ the station",
    "Buy #1 dad mug",
    "Learn C#",
    "I am 5",
    "Move it a mon ami",
    "Buy Mon Chéri",
    "Talk about sex",
    "Call Dom",
    "Buy a set of 4",
    "Eat out",
    "By the sea",
    "Dress as 7 dwarfs",
    "Read 1984",
    "No sunday work",
    "Avenida 5 de Outubro",
    "Ponte 25 de Abril",
    "Comprar carro em segunda mão",
    "Tirar segunda via do cartão",
    "Visitar a quinta",
    "Sexta-feira santa",
    "Ver as plantas",
    "Pagar as 2 contas",
    "O que vai ter",
    "Ter 8h de sono",
    "Ovos de Domingo de Páscoa",
    "Hoje em dia",
    "Comprar pão para a Rita",
    "Jantar com a Rita",
    "Ir ao mar",
    "Fazer a cama",
  ])("%s", (title) => {
    expect(parse(title)).toMatchObject({
      title,
      date: title === "No sunday work" ? "2026-12-20" : null,
      time: null,
      repeat: null,
      people: null,
    });
  });

  // These say a day, and would be another title without it.
  test.each([
    ["Sunday roast", "2026-12-20"],
    ["Friday prayers", "2026-12-18"],
    ["Cancel Monday meeting", "2026-12-14"],
    ["Buy cake for friday", "2026-12-18"],
    ["Move the meeting to friday", "2026-12-18"],
    ["Plan for tomorrow", "2026-12-15"],
    ["Homework due friday", "2026-12-18"],
    ["Rent from 5 feb", "2027-02-05"],
    ["25 April parade", "2027-04-25"],
    ["Watch Friday the 13th", "2026-12-18"],
    ["Marcar para sexta", "2026-12-18"],
    ["Sexta-feira jantar", "2026-12-18"],
    ["Entregar até sexta", "2026-12-18"],
  ])("%s, on its day", (title, date) => {
    expect(parse(title)).toMatchObject({ title, date });
    expect(parse(title).tokens).toHaveLength(1);
    expect(parse(title).tokens[0].inTitle).toBe(true);
  });

  // What is read goes; the verb's own word stays.
  test.each([
    ["Turn the heating on tomorrow", "Turn the heating on"],
    ["Turn the heating on friday", "Turn the heating on"],
    ["Turn the heating on at 8pm", "Turn the heating on"],
    ["Turn the heating off on friday", "Turn the heating off"],
    ["Put the bins out on friday", "Put the bins out"],
    ["Put the washing on friday", "Put the washing on"],
    ["Log on friday", "Log on"],
    ["Turn the heating on fri to sun", "Turn the heating on"],
    ["Pay the rent by friday", "Pay the rent"],
    ["Call mum on arrival friday 8pm", "Call mum on arrival"],
    ["Watch the 8pm film", "Watch the 8pm film"],
    ["Move it to 8pm", "Move it to 8pm"],
    ["Dinner friday in Porto", "Dinner in Porto"],
    ["Tomorrow dentist 9am", "dentist"],
    ["Call the bank tomorrow about the loan", "Call the bank about the loan"],
    ["Dinner (friday)", "Dinner"],
    ["Dinner, friday, at Ana's", "Dinner, at Ana's"],
    ["Bake for 30 min friday", "Bake for 30 min"],
  ])("%s", (text, title) => {
    expect(parse(text).title).toBe(title);
  });

  test("a phrase kept as words is kept whole", () => {
    expect(parse("Dentist fri 5 feb", { keep: ["fri 5 feb"] })).toMatchObject({
      title: "Dentist fri 5 feb",
      date: null,
    });
  });
});

describe("quick add: people, only with an @", () => {
  const members = [
    { id: "me", name: "Diogo Mota" },
    { id: "joao", name: "João" },
    { id: "mj", name: "Maria João" },
    { id: "mi", name: "Maria Inês Sá" },
    { id: "both", name: "Zé" },
  ];
  const who = (text: string) => {
    const { title, people } = parse(text, { members });
    return [title, people && (people.everyone ? "everyone" : people.ids)];
  };
  test.each([
    ["Pay the bill @João", "Pay the bill", ["joao"]],
    ["Pay the bill @joao", "Pay the bill", ["joao"]],
    ["Pay the bill for @joao", "Pay the bill", ["joao"]],
    ["Dinner with @João fri", "Dinner", ["joao", "me"]],
    ["Jantar com o @João", "Jantar", ["joao", "me"]],
    ["Rent @Maria João", "Rent", ["mj"]],
    ["Rent @maria-joao", "Rent", ["mj"]],
    ["Rent @Maria Inês", "Rent", ["mi"]],
    ["Rent @maria ines sa", "Rent", ["mi"]],
    ["Rent @zé", "Rent", ["both"]],
    ["Rent @João and @Zé", "Rent", ["both", "joao"]],
    ["Rent @João, @Zé", "Rent", ["both", "joao"]],
    ["Rent @João @Zé", "Rent", ["both", "joao"]],
    ["Rent @me", "Rent", ["me"]],
    ["Dinner @both", "Dinner", "everyone"],
    ["Dinner with @João sat 8pm", "Dinner", ["joao", "me"]],
    ["Dinner with @João sat", "Dinner", ["joao", "me"]],
    ["Dinner with @everyone 8pm", "Dinner", "everyone"],
    ["Jantar @todos", "Jantar", "everyone"],
    // Its name is the title's too.
    ["Call @João", "Call João", ["joao"]],
    ["Pay @João 20 € tomorrow", "Pay João 20 €", ["joao"]],
    ["Ask @João about the keys", "Ask João about the keys", ["joao"]],
    ["Dinner with @João and Sara", "Dinner with João and Sara", ["joao", "me"]],
    // Which Maria? Nobody's called that; somebody's something.
    ["Pay @Maria", "Pay @Maria", null],
    ["Pay @Sara", "Pay @Sara", null],
    ["Call @João's mum", "Call @João's mum", null],
    ["Birthday present for João", "Birthday present for João", null],
  ])("%s", (text, title, people) => {
    expect(who(text)).toEqual([title, people]);
  });
  test("accents written as two characters", () => {
    expect(who("Rent @João".normalize("NFD"))).toEqual(["Rent", ["joao"]]);
  });
  test("the shortest name that says who, to write it", () => {
    expect(members.map((member) => mentionOf(member, members))).toEqual([
      "Diogo",
      "João",
      "Maria João",
      "Maria Inês",
      "Zé",
    ]);
  });
});

describe("quick add: in Portuguese", () => {
  test.each<[string, string, string | null, string | null, string | null]>([
    ["Jantar amanhã", "Jantar", "2026-12-15", null, null],
    ["Jantar amanha às 20h", "Jantar", "2026-12-15", "20:00", null],
    ["Jantar amanha as 20h", "Jantar", "2026-12-15", "20:00", null],
    ["Jantar amanha as 8", "Jantar", "2026-12-15", "08:00", null],
    ["Amanhã jantar com a Rita", "jantar com a Rita", "2026-12-15", null, null],
    ["Jantar depois de amanhã", "Jantar", "2026-12-16", null, null],
    ["Jantar hoje à noite", "Jantar", "2026-12-14", null, null],
    ["Jantar hoje à noite às 8", "Jantar", "2026-12-14", "20:00", null],
    ["Jantar esta noite às 8 e meia", "Jantar", "2026-12-14", "20:30", null],
    ["Jantar logo à noite", "Jantar", "2026-12-14", null, null],
    ["Jantar sexta", "Jantar", "2026-12-18", null, null],
    ["Jantar na sexta às 20h30", "Jantar", "2026-12-18", "20:30", null],
    ["Jantar sexta-feira à noite às 9", "Jantar", "2026-12-18", "21:00", null],
    ["Reunião segunda que vem", "Reunião", "2026-12-21", null, null],
    ["Reunião na próxima segunda", "Reunião", "2026-12-21", null, null],
    ["Reunião sexta que vem", "Reunião", "2026-12-18", null, null],
    ["Reunião esta terça", "Reunião", "2026-12-15", null, null],
    ["Festa no sábado", "Festa", "2026-12-19", null, null],
    ["Festa sabado 16:00", "Festa", "2026-12-19", "16:00", null],
    ["Festa domingo de manhã às 11", "Festa", "2026-12-20", "11:00", null],
    ["Festa sex 20h", "Festa", "2026-12-18", "20:00", null],
    ["Festa ter 20h30", "Festa", "2026-12-15", "20:30", null],
    ["Festa dom 20h", "Festa", "2026-12-20", "20:00", null],
    ["Festa sex", "Festa", "2026-12-18", null, null],
    ["Festa sex à noite", "Festa", "2026-12-18", null, null],
    ["Consulta 5 de fevereiro", "Consulta", "2027-02-05", null, null],
    ["Consulta a 5 de fevereiro", "Consulta", "2027-02-05", null, null],
    ["Consulta no dia 5 de fevereiro de 2028", "Consulta", "2028-02-05", null, null],
    ["Consulta 5 fev 9h", "Consulta", "2027-02-05", "09:00", null],
    ["Consulta 5 out", "Consulta", "2027-10-05", null, null],
    ["Consulta 1º de maio", "Consulta", "2027-05-01", null, null],
    ["Consulta 3 de março", "Consulta", "2027-03-03", null, null],
    ["Consulta dia 20", "Consulta", "2026-12-20", null, null],
    ["Consulta no dia 20 às 15h", "Consulta", "2026-12-20", "15:00", null],
    ["Consulta daqui a 2 semanas", "Consulta", "2026-12-28", null, null],
    ["Consulta dentro de 3 dias", "Consulta", "2026-12-17", null, null],
    ["Consulta às 20h", "Consulta", null, "20:00", null],
    ["Consulta às 8", "Consulta", null, "08:00", null],
    ["Consulta às 8 da noite", "Consulta", null, "20:00", null],
    ["Consulta 8 da noite", "Consulta", null, "20:00", null],
    ["Consulta às 3 da tarde", "Consulta", null, "15:00", null],
    ["Consulta às 9 da manhã", "Consulta", null, "09:00", null],
    ["Consulta 20h30", "Consulta", null, "20:30", null],
    ["Consulta ao meio-dia", "Consulta", null, "12:00", null],
    ["Trabalho das 9 às 17", "Trabalho", null, "09:00", "17:00"],
    ["Trabalho das 9 as 17", "Trabalho", null, "09:00", "17:00"],
    ["Trabalho das 9h às 17h30", "Trabalho", null, "09:00", "17:30"],
    ["Trabalho das 9 às 5", "Trabalho", null, "09:00", "17:00"],
    ["Trabalho das 2 às 4 da tarde", "Trabalho", null, "14:00", "16:00"],
    ["Trabalho 9h-17h", "Trabalho", null, "09:00", "17:00"],
    ["Trabalho das 22h à 1h", "Trabalho", null, "22:00", "01:00"],
    ["Trabalho entre as 9 e as 11", "Trabalho", null, "09:00", "11:00"],
    ["Trabalho das 20h à meia-noite", "Trabalho", null, "20:00", "00:00"],
    ["Trabalho às 9h durante 2 horas", "Trabalho", null, "09:00", "11:00"],
  ])("%s", (text, title, date, time, endTime) => {
    expect(parse(text)).toMatchObject({ title, date, time, endTime });
  });
});

describe("quick add: how often", () => {
  const every = (count: number, unit: string, weekdays: number[] = []) => ({ every: count, unit, weekdays });
  test.each([
    ["Bins every day", every(1, "day"), null],
    ["Bins every 2 weeks", every(2, "week"), null],
    ["Bins every two weeks", every(2, "week"), null],
    ["Bins every other week", every(2, "week"), null],
    ["Bins every 2nd week", every(2, "week"), null],
    ["Bins fortnightly", every(2, "week"), null],
    ["Bins every fortnight", every(2, "week"), null],
    ["Bins every 3 months", every(3, "month"), null],
    ["Bins every other tuesday", every(2, "week", [2]), "2026-12-15"],
    ["Bins every 2 weeks on mon and thu", every(2, "week", [1, 4]), "2026-12-14"],
    ["Bins every weekday", every(1, "week", [1, 2, 3, 4, 5]), "2026-12-14"],
    ["Bins on weekdays", every(1, "week", [1, 2, 3, 4, 5]), "2026-12-14"],
    ["Bins every mon and thu", every(1, "week", [1, 4]), "2026-12-14"],
    ["Bins every tue, thu and sun", every(1, "week", [2, 4, 0]), "2026-12-15"],
    ["Bins on mondays and thursdays", every(1, "week", [1, 4]), "2026-12-14"],
    ["Bins every tuesday", every(1, "week", [2]), "2026-12-15"],
    ["Bins every 20th", every(1, "month"), "2026-12-20"],
    ["Bins every month on the 1st", every(1, "month"), "2027-01-01"],
    ["Bins every tuesday from 5 feb", every(1, "week", [2]), "2027-02-09"],
    ["Bins todos os dias", every(1, "day"), null],
    ["Bins todas as semanas", every(1, "week"), null],
    ["Bins todos os meses", every(1, "month"), null],
    ["Bins todos os meses no dia 20", every(1, "month"), "2026-12-20"],
    ["Bins todos os anos", every(1, "year"), null],
    ["Bins de 2 em 2 semanas", every(2, "week"), null],
    ["Bins de duas em duas semanas", every(2, "week"), null],
    ["Bins a cada 2 semanas", every(2, "week"), null],
    ["Bins de 15 em 15 dias", every(2, "week"), null],
    ["Bins quinzenalmente", every(2, "week"), null],
    ["Bins semana sim, semana não", every(2, "week"), null],
    ["Bins todos os dias úteis", every(1, "week", [1, 2, 3, 4, 5]), "2026-12-14"],
    ["Bins nos dias úteis", every(1, "week", [1, 2, 3, 4, 5]), "2026-12-14"],
    ["Bins todas as segundas", every(1, "week", [1]), "2026-12-14"],
    ["Bins todas as segundas-feiras", every(1, "week", [1]), "2026-12-14"],
    ["Bins todas as terças e quintas", every(1, "week", [2, 4]), "2026-12-15"],
    ["Bins às segundas e quintas", every(1, "week", [1, 4]), "2026-12-14"],
    ["Bins aos sábados", every(1, "week", [6]), "2026-12-19"],
  ])("%s", (text, schedule, date) => {
    // Where all of them can be saved, they leave the title.
    expect(parse(text, { repeats: "all" })).toMatchObject({
      title: text.endsWith("from 5 feb") ? "Bins from 5 feb" : "Bins",
      schedule,
      date,
      repeatIgnored: false,
    });
    // Where only the four a task has can, the others are said, and stay in the title.
    const simple = simpleRepeat(schedule as Parameters<typeof simpleRepeat>[0]);
    const parsed = parse(text);
    expect(parsed).toMatchObject({ schedule, repeat: simple, repeatIgnored: !simple });
    if (!simple) expect(parsed).toMatchObject({ title: text, date: null });
  });
  test("a repeat nobody can save is only words", () => {
    for (const title of ["Antibiotic every 8 hours", "Clean every weekend"])
      expect(parse(title, { repeats: "all" })).toMatchObject({
        title,
        schedule: null,
        repeatIgnored: true,
        date: null,
      });
  });
});
