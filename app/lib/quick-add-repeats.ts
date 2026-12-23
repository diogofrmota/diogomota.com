import {
  anyWeekday,
  enWeekday,
  nextMonthDay,
  nextWeekday,
  partOfDayIn,
  ptWeekday,
  ptWeekdays,
  weekdayOf,
  withPartOfDay,
  word,
  type Line,
  type Read,
} from "./quick-add-words";

// How often a line says something repeats: "every day", "every 2 weeks", "todas
// as segundas e quintas". To teach it another way of saying it, add a phrase to
// the list below: what it looks like, and what it means.

/** How often something repeats, as said: every 2 weeks, on weekdays, every Monday and Thursday. */
export type QuickRepeat = {
  /** Every so many units: 2 is every other. */
  every: number;
  unit: "day" | "week" | "month" | "year";
  /** With week: the days of it, 0 is Sunday, in the week's order from Monday. Empty: the day of its first date. */
  weekdays: number[];
};
type Meaning = {
  repeat: QuickRepeat;
  /** The day it starts on, when it says: the first of its weekdays, the next 20th. */
  date?: string | null;
};

const units: Record<string, QuickRepeat["unit"]> = {
  ...{ day: "day", night: "day", morning: "day", evening: "day", afternoon: "day" },
  ...{ week: "week", month: "month", year: "year" },
  ...{ dia: "day", noite: "day", manha: "day", tarde: "day" },
  ...{ semana: "week", mes: "month", mese: "month", ano: "year" },
};
const unitOf = (name: string) => units[name.replace(/s$/, "")] ?? units[name];
const unit = String.raw`(days?|weeks?|months?|years?|dias?|semanas?|mes|meses|anos?)`;
const numbers: Record<string, number> = {
  ...{ two: 2, three: 3, four: 4, six: 6, other: 2, second: 2 },
  ...{ dois: 2, duas: 2, tres: 3, quatro: 4, seis: 6 },
};
const number = String.raw`(\d{1,2}|two|three|four|six|dois|duas|tres|quatro|seis)`;
const numberOf = (said: string) => numbers[said] ?? parseInt(said, 10);
const each = "(?:every|each)";
// Days one after another: "mon and thu", "mon, wed & fri", "segundas e quintas".
const listed = (day: string) => String.raw`${day}(?:(?:, ?| ?/ ?| ?& ?|,? and | e )${day})*`;
const dayNames = new RegExp(String.raw`(?<!\p{L})(?:${ptWeekdays}|${enWeekday}s?|${anyWeekday})(?!\p{L})`, "gu");
const ordinal = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;

const every = (count: number, name: QuickRepeat["unit"], weekdays: number[] = []): QuickRepeat => ({
  every: count,
  unit: name,
  weekdays,
});
const mondayFirst = (day: number) => (day + 6) % 7;
function onDays(said: string, today: string, count = 1): Meaning | null {
  const names = said.match(dayNames) ?? [];
  const days = [...new Set(names.map(weekdayOf))].sort((a, b) => mondayFirst(a) - mondayFirst(b));
  if (!days.length) return null;
  const date = days.map((day) => nextWeekday(today, day)).sort()[0];
  return { repeat: every(count, "week", days), date };
}
const onMonthDay = (day: string, today: string): Meaning | null => {
  const date = nextMonthDay(today, Number(day));
  return date ? { repeat: every(1, "month"), date } : null;
};
const workdays = [1, 2, 3, 4, 5];

const phrases: { says: string; means: (m: RegExpExecArray, today: string) => Meaning | null }[] = [
  // Every so many: every 2 weeks (on mon and thu), every other tuesday, every 2nd week.
  {
    says: String.raw`${each} ${number}(?:nd|rd|th)? ${unit}(?: on (${listed(`${enWeekday}s?`)}))?`,
    means: (m, today) => {
      const count = numberOf(m[1]);
      if (!count) return null;
      return unitOf(m[2]) === "week" && m[3] ? onDays(m[3], today, count) : { repeat: every(count, unitOf(m[2])) };
    },
  },
  { says: String.raw`${each} (?:other|second) ${unit}`, means: (m) => ({ repeat: every(2, unitOf(m[1])) }) },
  {
    says: String.raw`${each} (?:other|second|2nd) (${enWeekday})${withPartOfDay}`,
    means: (m, today) => onDays(m[1], today, 2),
  },
  {
    says: "fortnightly|every fortnight|quinzenalmente|quinzenal|de (?:15|quinze) em (?:15|quinze) dias|semana sim,? semana nao",
    means: () => ({ repeat: every(2, "week") }),
  },
  {
    says: String.raw`de ${number} em ${number} ${unit}`,
    means: (m) => (m[1] === m[2] && numberOf(m[1]) ? { repeat: every(numberOf(m[1]), unitOf(m[3])) } : null),
  },
  {
    says: String.raw`(?:a )?cada ${number} ${unit}`,
    means: (m) => (numberOf(m[1]) ? { repeat: every(numberOf(m[1]), unitOf(m[2])) } : null),
  },
  // On weekdays.
  {
    says: `${each} (?:weekday|working day|week day)|(?:on )?weekdays|(?:todos os |nos |em )dias uteis`,
    means: (_, today) => ({
      repeat: every(1, "week", workdays),
      date: workdays.map((day) => nextWeekday(today, day)).sort()[0],
    }),
  },
  // On one day of the week, or some: every mon and thu, on mondays, todas as segundas, aos sábados.
  { says: `${each} (${listed(`${enWeekday}s?`)})${withPartOfDay}`, means: (m, today) => onDays(m[1], today) },
  {
    says: String.raw`on (${listed("(?:mon|tues|wednes|thurs|fri|satur|sun)days")})${withPartOfDay}`,
    means: (m, today) => onDays(m[1], today),
  },
  {
    says: String.raw`(?:todas as |todos os |as |aos )(${listed(ptWeekdays)})${withPartOfDay}`,
    means: (m, today) => onDays(m[1], today),
  },
  { says: `(?:a )?cada (${listed(ptWeekday)})${withPartOfDay}`, means: (m, today) => onDays(m[1], today) },
  // On a day of the month: every month on the 20th, every 20th, todos os meses no dia 5.
  {
    says: String.raw`(?:${each} month|monthly) on (?:the )?${ordinal}|${each} ${ordinal}(?: of (?:the|each|every) month)?`,
    means: (m, today) => onMonthDay(m[1] ?? m[2], today),
  },
  {
    says: String.raw`(?:todos os meses|mensalmente),? (?:no |a |ao )?dia (\d{1,2})|(?:no )?dia (\d{1,2}) de cada mes`,
    means: (m, today) => onMonthDay(m[1] ?? m[2], today),
  },
  // Every day, week, month or year.
  {
    says: `${each} (day|night|morning|afternoon|evening|week|month|year)`,
    means: (m) => ({ repeat: every(1, unitOf(m[1])) }),
  },
  {
    says: "(?:todos os|todas as|cada) (dias?|noites?|manhas?|tardes?|semanas?|mes|meses|anos?)",
    means: (m) => ({ repeat: every(1, unitOf(m[1])) }),
  },
  { says: "daily|diariamente", means: () => ({ repeat: every(1, "day") }) },
  { says: "weekly|semanalmente", means: () => ({ repeat: every(1, "week") }) },
  { says: "monthly|mensalmente", means: () => ({ repeat: every(1, "month") }) },
  { says: "yearly|annually|anualmente", means: () => ({ repeat: every(1, "year") }) },
];
const patterns = phrases.map(({ says, means }) => ({ pattern: word(says), means }));

// Repeats nothing here can do ("every 8 hours", "every weekend"): they stay words, whole.
const otherRepeat = word(
  String.raw`${each} (?:\d{1,3} \p{L}+|(?:other |second )?weekend)|every other \p{L}+|de \d{1,3} em \d{1,3} \p{L}+|(?:todos os |aos )fins[- ]de[- ]semana`,
);
// Adjectives as often as not: "the daily mail", "weekly shop".
const adjective = /^(?:daily|weekly|monthly|yearly|fortnightly|quinzenal|weekdays)$/;

/**
 * Finds how often the line repeats. `applies` says whether that repeat can be
 * saved: one that can't stays in the title, and is said (`said`) all the same.
 */
export function findRepeat(line: Line, applies: (repeat: QuickRepeat) => boolean) {
  const found: { said: Meaning | null; applied: boolean; other: boolean } = {
    said: null,
    applied: false,
    other: false,
  };
  for (const { pattern, means } of patterns) {
    if (found.said) break;
    line.find("repeat", pattern, (m, start, end): Read => {
      if (found.said) return false;
      const complete = line.ends(end);
      const bare = m[0].replace(/^on /, "");
      if (!complete && (adjective.test(bare) || /\d(?:st|nd|rd|th)?$/.test(m[0]))) return false;
      // "the daily": a newspaper, or a meeting's name.
      if (adjective.test(m[0]) && /(?:^|\s)(?:the|an?|my|our) $/.test(line.before(start))) return false;
      found.said = means(m, line.today);
      if (!found.said) return false;
      line.part = partOfDayIn(m[0]) ?? line.part;
      found.applied = applies(found.said.repeat);
      if (found.applied) return complete || { inTitle: true };
      // "Every 2 weeks on friday": the Friday is still a day it can be on.
      const on = found.said.repeat.weekdays.length === 1 ? m[0].indexOf(" on ") : -1;
      line.leave(start, on > 0 ? start + on : end);
      return false;
    });
  }
  line.find("repeat", otherRepeat, (m, start, end) => {
    line.leave(start, end);
    found.other = true;
    return false;
  });
  return { ...found, ignored: (!!found.said && !found.applied) || found.other };
}
