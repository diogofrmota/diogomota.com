import { partOfDayIn, word, type Line, type PartOfDay, type Read } from "./quick-add-words";

// The time a line says: one ("at 8", "8pm", "às 20h30"), a range ("9am to 5",
// "das 9 às 17") or how long ("for 2h"). On the 24-hour clock unless something
// says which half of the day it is: am or pm, "tonight", "da tarde", or the
// other end of the range ("8-10pm", "9am to 5": the end is the first 5 after 9).

export type QuickAddTimes = {
  time: string | null;
  endTime: string | null;
  /** After midnight, of the night said: "friday night at 1am" is on Saturday. */
  nextDay: boolean;
};

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** A time as said: its hour, and what says which half of the day it is in. */
type Said = { hour: number; minute: number; half?: "am" | "pm"; exact: boolean };
function said(groups: Record<string, string | undefined>, n: number): Said | null {
  const named = groups[`word${n}`];
  if (named) return { hour: /midnight|noite$/.test(named) ? 0 : 12, minute: 0, exact: true };
  const digits = groups[`h${n}`];
  if (!digits) return null;
  const hour = Number(digits);
  const suffix = groups[`half${n}`]?.replace(/\./g, "");
  const half = suffix === "am" || suffix === "pm" ? suffix : undefined;
  const minute = groups[`past${n}`] ? (/meia/.test(groups[`past${n}`]!) ? 30 : 15) : Number(groups[`m${n}`] ?? 0);
  if (minute > 59 || hour > 23 || (half && (hour > 12 || hour === 0))) return null;
  // 0, 14 and 08 are on the 24-hour clock whatever is said around them.
  return { hour, minute, half, exact: !half && (hour > 12 || hour === 0 || digits.startsWith("0")) };
}
/** The times of the day it can be, in minutes: 8 is 08:00 or 20:00. */
function candidates({ hour, minute, half, exact }: Said): number[] {
  if (exact) return [hour * 60 + minute];
  const base = (hour % 12) * 60 + minute;
  return half ? [base + (half === "pm" ? 720 : 0)] : [base, base + 720];
}
/** One time, by the part of the day around it, or as it is on the 24-hour clock. */
function single(time: Said, part: PartOfDay | null): number {
  const asSaid = time.hour * 60 + time.minute;
  if (time.exact) return asSaid;
  const [am, pm = am] = candidates(time);
  if (time.half) return am;
  // "2 at night" is 02:00; "12 tonight" is midnight.
  if (part === "night") return time.hour === 12 || time.hour < 5 ? am : pm;
  if (part === "afternoon") return pm;
  return asSaid;
}
/** From a to b, in minutes, going on past midnight; the whole day when they are the same. */
const until = (a: number, b: number) => (b - a + 1440) % 1440 || 1440;
const nearest = (options: number[], distance: (option: number) => number) =>
  options.reduce((best, option) => (distance(option) < distance(best) ? option : best));

/** A range's start and end: each says which half of the day the other is in, when only one does. */
export function rangeOf(from: Said, to: Said, part: PartOfDay | null): [number, number] {
  const start =
    !from.half && !from.exact && (to.half || (to.exact && to.hour === 0))
      ? // "8-10pm" is 20:00 to 22:00, "11-1pm" 11:00 to 13:00: the start just before the end.
        nearest(candidates(from), (option) => until(option, candidates(to)[0]))
      : single(from, part);
  // "9am to 5" is until 17:00, "10pm to 2" until 02:00: the end just after the start.
  return [start, nearest(candidates(to), (option) => until(start, option))];
}

const named = String.raw`noon|midday|midnight|(?:o )?meio[- ]dia|(?:a )?meia[- ]noite`;
// Not a part of a longer number ("at 7.305"), nor an amount ("at 12.50 €", "sold at 1.50 euros each").
const notAmount = String.raw`(?![.,:]?\d|\s?(?:[€$£%]|(?:euros?|eur|dollars?|pounds?|each|per)(?!\p{L})))`;
const at = (n: number) =>
  String.raw`(?:(?<word${n}>${named})|(?<!\d[.,:/])(?<h${n}>\d{1,2})(?:(?<mark${n}>[:h.])(?<m${n}>\d{2}))?(?:\s?(?<half${n}>am|pm|a\.m\.?|p\.m\.?|h(?![\p{L}])))?(?: horas?| ?o['’]?clock)?(?: e (?<past${n}>meia|um quarto))?${notAmount})`;
// Which half of the day: part of a time only right after it ("take 2 pills in the morning" isn't one).
const ofDay = String.raw`(?<of> in the (?:morning|afternoon|evening)| at night| da (?:manha|tarde|noite|madrugada))?`;
const exactly = "(?: sharp| em ponto)?";
const range = word(
  String.raw`(?:(?<prefix>at|from|between|das|entre as|entre) )?${at(1)}(?<sep>\s?(?:-|–|to|until|till|as|ate as|ate)\s?| (?:a|ao|and|e|e as) )${at(2)}${ofDay}`,
);
const one = word(String.raw`(?:(?<prefix>at|from|as|a|ao|pelas) )?${at(1)}${exactly}${ofDay}`);
const length = word(
  String.raw`(?:for|durante|por) (?:(\d{1,2}(?:[.,]\d+)?)\s?(?:h|hrs?|hours?|horas?)(?:\s?(?:(?:and|e) )?(\d{1,2})\s?(?:m|mins?|minutes|minutos)?)?|(\d{1,3})(?:m|\s?(?:mins?|minutes|minutos))|(an hour and a half|uma hora e meia|half an hour|meia hora|an hour|one hour|uma hora))`,
);
const lengthNamed = (words: string) => (/half$|meia$/.test(words) ? 90 : /half|meia/.test(words) ? 30 : 60);

/** How long 8h is, not when: "8h of sleep", "a 10h flight". */
const hoursOf =
  /^ (?:of|de(?! (?:amanha|hoje|segunda|terca|quarta|quinta|sexta|sabado|domingo))|flight|drive|shift|course|trip|train|journey|walk|class|sleep|voo|sono)(?!\p{L})/u;
/** A film, not when: "High Noon". */
const film = /(?:^|\s)high $/;

export function findTimes(line: Line): QuickAddTimes {
  const times: QuickAddTimes = { time: null, endTime: null, nextDay: false };
  // "às", as it was written: "as" without its accent is a word too.
  const accented = (start: number) => /^[àáÀÁ]/.test(line.text.slice(start));
  // Out of the title, whatever follows; still in it after a word that belongs to it or would be left
  // hanging ("the 8pm show", "move it to 8pm"); or not a time at all ("before 5pm").
  const placed = (start: number) => line.place(start, line.folded.length);
  function take(start: number, end: number | null, part: PartOfDay | null) {
    times.time = clock(start);
    times.endTime = end === null ? null : clock(end);
    times.nextDay = part === "night" && start < 5 * 60;
  }

  line.find("time", range, (m, start, end): Read => {
    const groups = m.groups!;
    const from = said(groups, 1),
      to = said(groups, 2);
    if (!from || !to) return false;
    const { prefix, sep, of } = groups;
    const joined = /^\s?(?:and|e)/.test(sep);
    if (joined && !/^(?:between|entre)/.test(prefix ?? "")) return false;
    const written = [1, 2].some(
      (n) => groups[`word${n}`] || groups[`half${n}`] || /[:h]/.test(groups[`mark${n}`] ?? ""),
    );
    const soon = line.tokens.some(
      (t) => t.kind === "date" && t.start >= end && !line.folded.slice(end, t.start).trim(),
    );
    const as = m[0].search(/ as /);
    // Bare numbers ("pages 8-10", "1.10-2.30") need a word, a colon, am or pm beside them to be times.
    if (!written && !of && !(soon && line.part) && !(as >= 0 && accented(start + as + 1))) {
      if (!prefix || !line.ends(end)) return false;
    }
    const place = placed(start);
    if (!place) return false;
    const part = (of && partOfDayIn(of)) || line.part;
    take(...rangeOf(from, to, part), part);
    return place;
  });

  // How long it is: only with a time, else it is what is written ("bake for 30 min").
  const lengths: [number, number, number][] = [];
  if (!times.time) {
    line.find("time", length, (m, start, end) => {
      const minutes = m[1]
        ? Math.round(Number(m[1].replace(",", ".")) * 60) + Number(m[2] ?? 0)
        : m[3]
          ? Number(m[3])
          : lengthNamed(m[4]);
      if (minutes > 0 && minutes < 1440) lengths.push([start, end, minutes]);
      return false;
    });
    line.find("time", one, (m, start, end): Read => {
      if (lengths.some(([from, to]) => start < to && end > from)) return false;
      const groups = m.groups!;
      const { prefix, of } = groups;
      const time = said(groups, 1);
      if (!time) return false;
      const before = line.before(start);
      if (groups.word1) {
        // Midnight is of which day? Only as an end is it sure.
        if (time.hour === 0 || film.test(before)) return false;
      } else {
        const colon = /[:h]/.test(groups.mark1 ?? "");
        const hours = groups.half1 === "h";
        // "a 20h", "as 2": the accent, a time written as one, or a day said in Portuguese makes them times.
        if (/^a$|^ao$/.test(prefix ?? "") && !accented(start)) return false;
        const sure = colon || !!groups.half1 || !!of;
        if (prefix === "as" && !accented(start) && !sure && !line.saysPortugueseDay) return false;
        const ofPart = line.tokens.some((t) => t.kind === "date" && t.end === start - 1 && line.hourOf(t.text, t.end));
        if (!sure && !ofPart && (!prefix || !line.ends(end))) return false;
        if (!prefix && of && !groups.half1 && !colon && !/ da /.test(of)) return false;
        if (hours && hoursOf.test(line.after(end))) return false;
        // "3:10 to Yuma".
        if (colon && !prefix && /^ to (?!(?:noon|midnight)\b)\p{L}/u.test(line.after(end))) return false;
      }
      const place = placed(start);
      if (!place) return false;
      const part = (of && partOfDayIn(of)) || line.part;
      take(single(time, part), null, part);
      return place;
    });
    if (times.time && lengths.length) {
      line.find("time", length, (_, start) => {
        const found = lengths.find(([from]) => from === start);
        if (!found || times.endTime) return false;
        times.endTime = clock(minutesOf(times.time!) + found[2]);
        return true;
      });
    }
  }
  return times;
}
