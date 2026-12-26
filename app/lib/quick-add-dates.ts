import { datePlus } from "@/lib/calendar";
import {
  anyWeekday,
  enMonth,
  enWeekday,
  monthOf,
  nextMonthDay,
  nextWeekday,
  partOfDayIn,
  ptMonth,
  ptShortWeekday,
  ptWeekday,
  validDate,
  weekdayOf,
  withPartOfDay,
  word,
  type Line,
  type Read,
} from "./quick-add-words";

// The day a line says, or its days: "tomorrow", "fri 5 feb", "27-30 dec",
// "sexta que vem". A date with its month comes first, and takes the weekday
// beside it with it: said together, the date is what counts.

export type QuickAddDays = { date: string | null; endDate: string | null; severalDays: boolean };

const ordinal = String.raw`\d{1,2}(?:st|nd|rd|th|\.?º)?`;
const year = String.raw`20\d{2}`;
// 5 feb, the 5th of february 2027, 5 de fevereiro de 2027.
const dayFirst = String.raw`(?:(?:the|dia|o dia) )?${ordinal} ?(?:(?:of|de) )?(?:${enMonth}|${ptMonth})(?:(?:,? | de )${year})?`;
const monthFirst = String.raw`${enMonth} \d{1,2}(?:st|nd|rd|th)?(?:,? ${year})?`;
// Day first, as in Portugal: 16/12, 16/12/2026. And 2026-12-16.
const slashed = String.raw`(?:dia )?\d{1,2}/\d{1,2}(?:/(?:20)?\d{2})?|${year}-\d{2}-\d{2}`;
const dated = String.raw`(?<!\d[.,:/])(?:${dayFirst}|${monthFirst}|${slashed})`;
const relativeDay = String.raw`(?:today|tomorrow|tmrw|tmr|hoje|depois de amanha|amanha)`;
const startsOn = String.raw`(?:on |by |em |(?:no|na|a) (?=dia |\d{1,2} de |${ptWeekday}))`;

type DateSaid = { day: number; month: number; year?: number };
/** The day, the month and maybe the year of a date with its month, however it is written. */
function dateSaid(phrase: string): DateSaid | null {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(phrase);
  if (iso) return { day: Number(iso[3]), month: Number(iso[2]) - 1, year: Number(iso[1]) };
  const slash = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(phrase);
  if (slash) {
    const said = slash[3] && Number(slash[3].length === 2 ? `20${slash[3]}` : slash[3]);
    return { day: Number(slash[1]), month: Number(slash[2]) - 1, ...(said && { year: said }) };
  }
  const month = monthOf(phrase);
  const day = /\d{1,2}/.exec(phrase);
  const said = /20\d{2}$/.exec(phrase);
  return month === undefined || !day ? null : { day: Number(day[0]), month, ...(said && { year: Number(said[0]) }) };
}
/** That date next: this year's, or next year's once it has gone (29 February: the next year that has it). */
function nextDate(from: string, { day, month, year }: DateSaid): string | null {
  if (year !== undefined) return validDate(year, month, day);
  const first = Number(from.slice(0, 4));
  for (let y = first; y <= first + 8; y++) {
    const date = validDate(y, month, day);
    if (date && date >= from) return date;
  }
  return null;
}
/** The last one on or before a day. */
function dateBefore(to: string, { day, month, year }: DateSaid): string | null {
  if (year !== undefined) return validDate(year, month, day);
  const last = Number(to.slice(0, 4));
  return [last, last - 1].map((y) => validDate(y, month, day)).find((date) => date && date <= to) ?? null;
}
const relativeDate = (phrase: string, today: string) =>
  datePlus(today, /depois de amanha/.test(phrase) ? 2 : /tomorrow|tmr|amanha/.test(phrase) ? 1 : 0);

// --- Several days ------------------------------------------------------------

const someDay = String.raw`(?:(?:${anyWeekday},? )?(?:${dayFirst}|${monthFirst}|${slashed})|${relativeDay}|${anyWeekday})`;
const between = String.raw`(?: ?(?:-|–|to|until|till|through|ate|&) ?| (?:a|e|and|ate a|ate ao) )`;
// A number alone is a day beside one with its month: "27-30 dec", "dec 27-30"; not hours ("16 dec - 9am").
const notHours = String.raw`(?![:/.]\d|h|\s?(?:am|pm|a\.m|p\.m)|\d)`;
const daySpan = word(
  String.raw`(?:(?:from|on|de|na|no|entre|between) )?(?:(${someDay}|(?:${anyWeekday},? )?${ordinal})(${between})(${someDay})|(${monthFirst}|${dayFirst})(${between})(${ordinal})${notHours})`,
);

/** The first and last day of a span, or null when it isn't one ("30-27 dec"). */
function spanDates(first: string, last: string, today: string): [string, string] | null {
  let from = dateSaid(first),
    to = dateSaid(last);
  const number = (said: string) => {
    const day = new RegExp(`^(?:${anyWeekday},? )?(\\d{1,2})\\D*$`).exec(said);
    return day && Number(day[1]);
  };
  // The month one of them says is the other's too.
  if (to && !from && number(first) !== null) from = { ...to, day: number(first)! };
  if (from && !to && number(last) !== null) to = { ...from, day: number(last)! };
  if (from && to) {
    if (from.month === to.month && from.day >= to.day && from.year === to.year) return null;
    // By its end: on 28 December, "27-30 dec" is this one, already on.
    const end = nextDate(from.year === undefined ? today : (nextDate(today, from) ?? today), to);
    const start = end && dateBefore(end, from);
    if (!start || start > end) return null;
    if (start >= today || from.year !== undefined || start >= datePlus(end, -31)) return [start, end];
    const next = nextDate(today, from);
    const after = next && nextDate(next, to);
    return next && after ? [next, after] : null;
  }
  const start = from
    ? nextDate(today, from)
    : new RegExp(relativeDay).test(first)
      ? relativeDate(first, today)
      : nextWeekday(today, weekdayOf(first));
  if (!start) return null;
  const end = to
    ? nextDate(start, to)
    : new RegExp(relativeDay).test(last)
      ? relativeDate(last, today)
      : nextWeekday(start, weekdayOf(last), true);
  return end && end > start ? [start, end] : null;
}

function findSpan(line: Line, read: boolean): QuickAddDays {
  const days: QuickAddDays = { date: null, endDate: null, severalDays: false };
  line.find("date", daySpan, (m, start, end): Read => {
    if (days.severalDays) return false;
    const [first, sep, last] = m[1] ? [m[1], m[2], m[3]] : [m[4], m[5], m[6]];
    const english = new RegExp(`^${enWeekday}$`);
    // "Sat a sun hat aside".
    if (sep.trim() === "a" && english.test(first) && english.test(last)) return false;
    // "sex to", "ter a": words of their own, unless both are written so ("seg-sex").
    const short = new RegExp(`^${ptShortWeekday}$`);
    if (short.test(first) !== short.test(last) && !/\d|feira|sabado|domingo/.test(`${first}${last}`)) return false;
    // "1/2-3/4 cup"; "27 dec to 30 people".
    if (!line.ends(end) && (/^[\d/]+$/.test(first) || m[4])) {
      // "27-30 dec to Porto" may be a span: it isn't read as one, but says so.
      if (m[1] && /^\d+$/.test(first) && monthOf(last) !== undefined && spanDates(first, last, line.today)) {
        line.leave(start, end);
        days.severalDays = true;
      }
      return false;
    }
    const dates = spanDates(first, last, line.today);
    // "27 and 28 dec" are two days in a row; "2 and 5 feb" aren't, and neither is read alone.
    const inARow = !/^(?:e|and|&)$/.test(sep.trim()) || (!!dates && datePlus(dates[0], 1) === dates[1]);
    if (!dates && !/\d/.test(m[0]) && /^(?:e|and|&)$/.test(sep.trim())) return false;
    const skip = /^on /.test(m[0]) && verbsOn.test(line.before(start)) ? 3 : 0;
    const place = line.place(start + skip, end);
    if (!read || !dates || !inARow || !place) {
      line.leave(start, end);
      days.severalDays = true;
      return false;
    }
    [days.date, days.endDate] = dates;
    return { skip, inTitle: place !== true };
  });
  return days;
}

// --- One day -----------------------------------------------------------------

// Films, sales and holidays: "Black Friday", "Freaky Friday", "Sheffield Wednesday". And the weekdays that
// aren't the coming one: "the friday meeting", "one sunday", "visitar a quinta" (a farm).
const notThatDay =
  /(?:^|[^\p{L}])(?:black|good|freaky|ash|palm|easter|holy|maundy|shrove|cyber|super|manic|ruby|casual|giving|sheffield|newly|the|an?|one|any|another|every|each|a|o|as|os|uma?|da|do|pela|pelo)\s+$/u;
// "in full sun", "where the cat sat", "she sat".
const notSatOrSun =
  /(?:^|[^\p{L}])(?:the|full|some|more|no|less|direct|in|hot|too much|enough|morning|evening|afternoon|a|an|cat|dog|baby|he|she|they|we|i|it|who|you|just|and)\s+$/u;
// Streets, bridges and schools are named after dates: "Avenida 5 de Outubro".
const namedAfterDate =
  /(?:^|[^\p{L}])(?:ponte|avenida|av\.?|rua|r\.|praca|largo|travessa|escola|estadio|hospital|bairro|metro)(?: d[aeo])?\s+$/u;
// "Turn the heating on friday": the on is the verb's.
const verbsOn =
  /(?:^|[^\p{L}])(?:(?:turn|switch|turning|switching)(?: (?!on|off|out|up|down)\p{L}+)+|(?:put|leave|keep|get|have)(?: (?!on|off|out|up|down|in)\p{L}+)* (?:heating|heater|heat|lights?|lamp|oven|kettle|washing|laundry|dishwasher|dryer|boiler|radiators?|tv|alarm|fan)|log|logs|what['’]?s)\s+$/u;

// Something counted: "on the 1st floor", "jan 5 times".
const counted =
  /^ (?:day|week|weekend|month|year|hour|minute|time|floor|page|mile|km|people|person)s?(?![\p{L}\p{N}])/u;

function findDay(line: Line, hours: boolean): string | null {
  const { today } = line;
  let found: string | null = null;
  // "Friday 13", "friday 5 people": a number that isn't a time, which means little without its day.
  const number = /^ \d+(?![\d:.h/]|\s?(?:am|pm|a\.m|p\.m|h)(?!\p{L})|\s?(?:-|–|to|as|a)\s?\d)/u;
  const look = (
    says: string,
    reads: (m: RegExpExecArray, start: number, end: number) => string | null,
    /** Never a part of a name, as a weekday is: it leaves the title whatever follows ("tomorrow dentist"). */
    leaves = false,
  ) => {
    if (found) return;
    line.find("date", word(says), (m, start, end) => {
      const skip = /^on /.test(m[0]) && verbsOn.test(line.before(start)) ? 3 : 0;
      const place = line.place(start + skip, leaves ? line.folded.length : end);
      const date = place && reads(m, start, end);
      if (!date) return false;
      found = date;
      const part = partOfDayIn(m[0]);
      if (part) line.part = part;
      const amount = /\p{L}$/u.test(m[0]) && number.test(line.after(end)) && !(hours && line.hourOf(m[0], end));
      return { skip, inTitle: place !== true || amount };
    });
  };
  const complete = (end: number) => line.ends(end);

  // A date with its month, and the weekday or "tomorrow" beside it.
  const beside = String.raw`(?:${anyWeekday}|${relativeDay})`;
  look(
    String.raw`${startsOn}?(?:${beside}${withPartOfDay},? )?(?:on )?${dated}${withPartOfDay}(?:,? \(?(?:${beside})(?:\)|(?![\p{L}\p{N}])))?`,
    (m, start, end) => {
      const said = m[0].replace(new RegExp(beside, "g"), "");
      const sure = /^(?:on|by|no|em|dia)|\d(?:st|nd|rd|th|\.?º)|\d ?(?:of|de) |20\d{2}/.test(m[0]) || said !== m[0];
      if (/\//.test(m[0])) {
        // "1/2 kg", "8/10 people" are fractions; "24/7" isn't in July.
        if (!sure && (!complete(end) || m[0] === "24/7")) return null;
      } else {
        if (namedAfterDate.test(line.before(start)) || counted.test(line.after(end))) return null;
        // "2 set menus", "5 out of 10": months only in Portuguese.
        if (/(?<!de )(?:set|out|ago)$/.test(m[0]) && !line.portuguese) return null;
        // "which 5 may come", "march 4 miles".
        if (!sure && /(?:may|march|mar)(?!\p{L})/u.test(m[0]) && !complete(end)) return null;
      }
      const date = dateSaid(said);
      return date && nextDate(today, date);
    },
  );
  // "fri the 5th", "sexta dia 5".
  look(
    String.raw`${startsOn}?(${anyWeekday}),? (?:(?:the|dia) (\d{1,2})(?:st|nd|rd|th)?|(\d{1,2})(?:st|nd|rd|th))${withPartOfDay}`,
    (m, _, end) =>
      // The film more often than the day.
      complete(end) && m[0] !== "friday the 13th" ? nextMonthDay(today, Number(m[2] ?? m[3]), weekdayOf(m[1])) : null,
  );
  // Counted from another day, before that day alone: "the day before friday", "a week from today".
  look(
    String.raw`(?:on )?(?:(?:the )?day (after|before)|(?:a|one) week (?:from|after)) (today|tomorrow|tmrw|tmr|(?:on |this |next )?(${enWeekday}))${withPartOfDay}`,
    (m) => {
      const day = m[3] ? nextWeekday(today, weekdayOf(m[3]), m[2].startsWith("next ")) : relativeDate(m[2], today);
      const date = datePlus(day, m[1] === "after" ? 1 : m[1] === "before" ? -1 : 7);
      return date >= today ? date : null;
    },
  );
  look(
    String.raw`(?:by )?(?:today|tonight|tomorrow(?! never )|tmrw|tmr|this (?:morning|afternoon|evening)|hoje(?! em dia)|depois de amanha|amanha|(?:esta|logo a) (?:noite|tarde)|esta manha)${withPartOfDay}`,
    (m, start) => (/(?:^|\s)(?:the|usa) $/.test(line.before(start)) ? null : relativeDate(m[0], today)),
    true,
  );
  // on friday, next friday; na sexta, no sábado, próxima sexta, sexta que vem.
  look(String.raw`(?:on |by |this |(?:on |by )?(next ))(${enWeekday})${withPartOfDay}`, (m, start, end) =>
    // "on sun loungers", "on sat nav".
    /^(?:sat|sun)$/.test(m[2]) && !complete(end) ? null : nextWeekday(today, weekdayOf(m[2]), !!m[1]),
  );
  look(
    String.raw`(?:(?:na |no |em |nesta |neste |esta |este )?(proxim[ao] )?(${ptWeekday})(?: (que vem|proxim[ao]))?|(?:nesta |neste |esta |este |na |(?:na )?(proxima ))(seg|ter|qua|qui|sex)|(?:neste |este |no |(?:no )?(proximo ))(sab|dom))${withPartOfDay}`,
    (m, start, end) => {
      const name = m[2] ?? m[5] ?? m[7];
      const alone = m[0] === name;
      // "segunda mão", "domingo de Páscoa", "visitar a quinta".
      if (alone && notThatDay.test(line.before(start))) return null;
      // First on the line, and never anything else: "Sexta-feira jantar".
      const first = !line.before(start).trim() && /feira|sabado|^domingo/.test(name);
      if (!complete(end) && (!first || /^ (?:santa|de|da|do)(?!\p{L})/u.test(line.after(end)))) return null;
      return nextWeekday(today, weekdayOf(name), !!(m[1] ?? m[3] ?? m[4] ?? m[6]));
    },
  );
  // A weekday alone. Cut short ("fri"), it is a day where the line says one, or starts with it.
  look(
    String.raw`(?!(?:sat|sun)(?![\p{L}\p{N}]))(${enWeekday})${withPartOfDay}|(?:sat|sun) (?:morning|afternoon|evening|night)(?=\s*(?:$|[,.;!?@#\d]| (?:at|with|in|from) ))`,
    (m, start, end) => {
      if (notThatDay.test(line.before(start))) return null;
      if (!complete(end) && line.before(start).trim() && !/day/.test(m[0])) return null;
      return nextWeekday(today, weekdayOf(m[0]));
    },
  );
  // in 2 weeks, daqui a 3 dias. "Around the world in 80 days" isn't.
  look(
    String.raw`(?:in|daqui a|dentro de) (?:(\d{1,2}) (days|weeks|dias|semanas)|(?:a|one|uma|1) (week|semana))(?: time|['’] time)?`,
    (m, _, end) => {
      const days = m[1] ? Number(m[1]) * (/^(?:w|s)/.test(m[2]) ? 7 : 1) : 7;
      return complete(end) && (days <= 31 || !/^d/.test(m[2] ?? "")) ? datePlus(today, days) : null;
    },
  );
  look(String.raw`(?:on|by) the (\d{1,2})(?:st|nd|rd|th)?|(?:no |ate )?dia (\d{1,2})`, (m, _, end) =>
    complete(end) ? nextMonthDay(today, Number(m[1] ?? m[2])) : null,
  );
  return found;
}

/** The day, or the days, the line says. `several`: whether days in a row can be saved; else they stay words. */
export function findDays(line: Line, several: boolean): QuickAddDays {
  const days = findSpan(line, several);
  if (!days.date) days.date = findDay(line, several);
  return days;
}

/**
 * Names of days that are words as often: "sat" and "sun" ("sun cream"), and the
 * Portuguese "sex" or "ter". Last, when the rest is read: at the end of the
 * line, or beside a time.
 */
export function findShortDay(line: Line): string | null {
  let found: string | null = null;
  const time = String.raw`\d{1,2}(?:[:h]\d{2}|\s?(?:am|pm|h)(?![\p{L}\p{N}]))`;
  const thenTime = new RegExp(String.raw`^,? (?:(?:at|from|as|das|pelas) \d|${time})`, "u");
  const afterTime = new RegExp(String.raw`(?:^|\s)${time},? $`, "u");
  const besideTime = (start: number, end: number) =>
    thenTime.test(line.after(end)) || afterTime.test(line.before(start));
  const beforePart = (end: number) => /^\s*(?:$|[.,;!?@#]| ?with @)/.test(line.after(end));
  line.find("date", word("sat|sun"), (m, start, end) => {
    if (notSatOrSun.test(line.before(start))) return false;
    if (!besideTime(start, end) && !beforePart(end)) return false;
    const place = line.place(start, end);
    if (place) found = nextWeekday(line.today, weekdayOf(m[0]));
    return place;
  });
  if (found) return found;
  line.find("date", word(`(${ptShortWeekday})${withPartOfDay}`), (m, start, end) => {
    const name = m[1];
    // A time as it is written in Portugal: "Dom 20h", but not "Call Dom 8pm".
    const near = line.text.slice(Math.max(0, start - 9), end + 9);
    const timed =
      besideTime(start, end) &&
      // "Ter 8h de sono", "talk about sex at 20:30".
      !/^ (?:\d+h? (?:de|of)|at|from) /.test(line.after(end)) &&
      !/\d\s?[ap]\.?m/i.test(near) &&
      (name !== "dom" || line.portuguese || /\dh/i.test(near));
    const part = partOfDayIn(m[0]);
    const last = beforePart(end) && name !== "ter" && (line.portuguese || /^(?:qua|qui|sab)$/.test(name));
    if (!timed && !part && !last) return false;
    const place = line.place(start, end);
    if (place) {
      found = nextWeekday(line.today, weekdayOf(name));
      line.part = part ?? line.part;
    }
    return place;
  });
  return found;
}
