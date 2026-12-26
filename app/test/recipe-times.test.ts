import { describe, expect, test } from "vitest";
import { clock, shortTime, timesIn } from "@/lib/recipe-times";

/** What was read, as "the words = minutes". */
const read = (text: string) => timesIn(text).map(({ start, end, seconds }) => [text.slice(start, end), seconds / 60]);

describe("the times in a step", () => {
  test.each([
    ["Boil the cod for 10 minutes, then drain it.", [["10 minutes", 10]]],
    ["Bake 25–30 min until golden.", [["25–30 min", 25]]],
    ["Bake for 25 to 30 minutes.", [["25 to 30 minutes", 25]]],
    ["Fry 2 or 3 mins each side", [["2 or 3 mins", 2]]],
    ["Simmer for 1 h 30.", [["1 h 30", 90]]],
    ["Simmer for 1h30, stirring", [["1h30", 90]]],
    ["1h 30m in the oven", [["1h 30m", 90]]],
    ["Roast for 1 hour and 30 minutes", [["1 hour and 30 minutes", 90]]],
    ["1 to 1½ hours", [["1 to 1½ hours", 60]]],
    [
      "1/2 hour, or 3/4 hour",
      [
        ["1/2 hour", 30],
        ["3/4 hour", 45],
      ],
    ],
    ["Look at it at 25 minutes", [["25 minutes", 25]]],
    ["Rest 2 hrs", [["2 hrs", 120]]],
    ["Prove for 1 1/2 hours", [["1 1/2 hours", 90]]],
    ["Prove for 1.5 hours", [["1.5 hours", 90]]],
    [
      "Leave half an hour, then another half hour",
      [
        ["half an hour", 30],
        ["half hour", 30],
      ],
    ],
    ["Leave it an hour and a half", [["an hour and a half", 90]]],
    ["Two and a half hours at least", [["Two and a half hours", 150]]],
    ["Knead for ten minutes", [["ten minutes", 10]]],
    ["Give it a 10-minute rest", [["10-minute", 10]]],
    ["Cook for 5 more minutes", [["5 more minutes", 5]]],
    ["45 minutes to 1 hour", [["45 minutes to 1 hour", 45]]],
    [
      "Whisk for 30 seconds, then 2 minutes",
      [
        ["30 seconds", 0.5],
        ["2 minutes", 2],
      ],
    ],
    [
      "Boil 3 minutes, add the rice, 12 minutes more",
      [
        ["3 minutes", 3],
        ["12 minutes", 12],
      ],
    ],
  ])("%s", (text, times) => expect(read(text)).toEqual(times));

  test.each([
    ["Coza o bacalhau durante 10 minutos.", [["10 minutos", 10]]],
    ["Leve ao forno 25 a 30 minutos", [["25 a 30 minutos", 25]]],
    ["No forno, 25/30 minutos", [["25/30 minutos", 25]]],
    ["Deixe repousar meia hora.", [["meia hora", 30]]],
    ["Deixe levedar uma hora e meia", [["uma hora e meia", 90]]],
    ["Coza hora e meia", [["hora e meia", 90]]],
    ["Asse 1 hora e 15 minutos", [["1 hora e 15 minutos", 75]]],
    ["Duas horas no frigorífico", [["Duas horas", 120]]],
    ["Um quarto de hora em lume brando", [["Um quarto de hora", 15]]],
    ["Três quartos de hora", [["Três quartos de hora", 45]]],
    ["Bata cinco minutos", [["cinco minutos", 5]]],
    ["Vinte e cinco minutos", [["Vinte e cinco minutos", 25]]],
    ["1 minuto e meio de cada lado", [["1 minuto e meio", 1.5]]],
    ["Asse 1 h 30 no forno", [["1 h 30", 90]]],
    ["Bata 30 segundos", [["30 segundos", 0.5]]],
  ])("%s", (text, times) => expect(read(text)).toEqual(times));

  test.each([
    ["Bake 1-1/2 hours", [["1-1/2 hours", 90]]],
    ["Bake 1 2/3 hours", [["1 2/3 hours", 100]]],
    ["Boil thirty-five minutes", [["thirty-five minutes", 35]]],
    ["Boil fifty five minutes", [["fifty five minutes", 55]]],
    ["Boil eleven to sixteen minutes", [["eleven to sixteen minutes", 11]]],
    ["Coza trinta e cinco minutos", [["trinta e cinco minutos", 35]]],
    ["Coza vinte e cinco a trinta minutos", [["vinte e cinco a trinta minutos", 25]]],
    ["Coza cinquenta e duas horas, dezasseis minutos", [["dezasseis minutos", 16]]],
    ["Coza 25 até 30 minutos", [["25 até 30 minutos", 25]]],
    ["Asse 1 hora e trinta minutos", [["1 hora e trinta minutos", 90]]],
    ["Asse uma hora e trinta.", [["uma hora e trinta", 90]]],
    ["Asse uma hora e três quartos", [["uma hora e três quartos", 105]]],
    ["Bake one hour thirty minutes", [["one hour thirty minutes", 90]]],
    ["Bake 1 hour 30 to 40 minutes", [["1 hour 30 to 40 minutes", 90]]],
    ["Boil 2 minutes and 30 seconds", [["2 minutes and 30 seconds", 2.5]]],
    ["1/3 hour", [["1/3 hour", 20]]],
    ["Coza entre 10 e 15 minutos", [["10 e 15 minutos", 10]]],
  ])("in parts, all of it: %s", (text, times) => expect(read(text)).toEqual(times));

  test("a quantity after the hours isn't minutes, and what could be either has no timer", () => {
    expect(read("Simmer 1 hour, 15 prawns go in")).toEqual([["1 hour", 60]]);
    expect(read("Cook 1 h, 20 ovos")).toEqual([["1 h", 60]]);
    expect(read("Simmer for 1 hour, 10 minutes before the end add salt")).toEqual([
      ["1 hour", 60],
      ["10 minutes", 10],
    ]);
    for (const text of [
      "Cook 1 h 20 ovos",
      "Uma hora e vinte ovos",
      "2 hours 30 people",
      "A hundred and twenty minutes",
      "Cento e vinte minutos",
      "2/3 hours",
      "1/2 horas",
    ])
      expect(read(text), text).toEqual([]);
  });

  test("in an oven's step, only the time", () => {
    expect(read("Bake at 180 °C (350 °F, gas 4) for 25 minutes.")).toEqual([["25 minutes", 25]]);
    expect(read("Heat the oven to 200C/180C fan/gas 6.")).toEqual([]);
    expect(read("Forno a 180º, 40 minutos")).toEqual([["40 minutos", 40]]);
    expect(read("Roast 1 h at 200 °C")).toEqual([["1 h", 60]]);
    expect(read("Roast 1 h 180 °C")).toEqual([["1 h", 60]]);
    expect(read("Roast 1 h, 50 °C lower")).toEqual([["1 h", 60]]);
  });

  test("never a quantity, a time of day, or one that nobody sets a timer for", () => {
    for (const text of [
      "Add 200 g flour, 2 eggs and 300 ml milk.",
      "Cut into 10 pieces, 2 cm thick.",
      "Add a second layer, and a second one over it.",
      "Fry the 1 second batch",
      "Serve às 20 h, or at 8 h.",
      "Leave overnight, or for 2 days.",
      "Leave it for 24 hours.",
      "Wait a few minutes.",
      "Add 30 ml, 5 m of string",
      "Whisk for 5 seconds",
      "Minutes later, serve. Hours of fun.",
      "",
    ])
      expect(read(text), text).toEqual([]);
    expect(read("Cook 1 h 30 g of butter")).toEqual([["1 h", 60]]);
  });

  test("a long text is read quickly", () => {
    const text = "Stir for 1 1 1 1 hour and a h and 10 to 10 to 10 ".repeat(40).slice(0, 2000);
    const from = performance.now();
    for (let i = 0; i < 100; i++) timesIn(text);
    expect(performance.now() - from).toBeLessThan(1500);
  });
});

test("a time in few words, and as a clock", () => {
  expect([600, 5400, 3600, 45, 90].map(shortTime)).toEqual(["10 min", "1 h 30 min", "1 h", "45 s", "1 min 30 s"]);
  expect([462, 9, 3900, 0].map(clock)).toEqual(["7:42", "0:09", "1:05:00", "0:00"]);
});
