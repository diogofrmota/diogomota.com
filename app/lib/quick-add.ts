import { datePlus } from "@/lib/calendar";
import type { Repeat } from "@/lib/task-types";

// Quick add: what a line typed in plain English says, besides its title.
// "Dinner with Rita wed 8pm" is a dinner on the coming Wednesday at 20:00, for
// you and Rita; "Pay the rent every month on the 1st #home" a task in Home due
// on the next 1st, repeating monthly. It runs in the browser as you type, with
// no server and no AI: a few patterns, in the order below, each a word or
// words of its own. What one pattern takes, the next can't; the first of each
// kind counts (people add up). A name only counts after for or with, so
// "Call Rita" stays a title. Times are on the 24-hour clock unless am or pm
// says otherwise ("at 8" is 08:00; "8pm" and "20h" are 20:00).

export type QuickAddKind = "date" | "time" | "repeat" | "people" | "list";
/** A part of the text that was understood: where it is, what it is, and its text (to keep it as words instead). */
export type QuickAddToken = { start: number; end: number; kind: QuickAddKind; text: string };
export type QuickAdd = {
  /** The text without what was understood; the whole text when nothing else would be left. */
  title: string;
  /** A Lisbon day, 2026-12-16. */
  date: string | null;
  /** 20:00, on the 24-hour clock. */
  time: string | null;
  /** When it ends, said as a range or a length ("8-10pm", "for 2h"); before time when it ends the next day. */
  endTime: string | null;
  repeat: Repeat | null;
  /** Who it is for: everyone ("both", "us"), or members by id (you too, with "with"). Null when it doesn't say. */
  people: { everyone: true } | { everyone: false; ids: string[] } | null;
  listId: string | null;
  tokens: QuickAddToken[];
  /** It says it repeats, where nothing can (repeats: false): those words are still in the title. */
  repeatIgnored: boolean;
  /** It says several days ("27-30 dec", "fri to sun"), which aren't read: those words are still in the title. */
  severalDays: boolean;
};
export type QuickAddContext = {
  today: string;
  /** Who is typing: "for me", and "with" someone (you too). */
  userId: string;
  members: { id: string; name: string }[];
  lists?: { id: string; name: string }[];
  /** Tokens' texts to keep as words (a chip's ×), as their text was. */
  keep?: string[];
  /** False for a task, which has a day but no time: "8pm" stays in its title. */
  times?: boolean;
  /** False for an event, which can't repeat: "every tuesday" stays in its title, and only says the day. */
  repeats?: boolean;
};

const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const weekday = String.raw`(mon|monday|tue|tues|tuesday|wed|weds|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday)`;
// Alone, "sat" and "sun" are words as often as days ("sun cream"): they need on, next or every, or to
// be where a day would be said (see "sat" below).
const weekdayAlone = String.raw`(mon|monday|tue|tues|tuesday|wed|weds|wednesday|thu|thur|thurs|thursday|fri|friday|saturday|sunday)`;
const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const month = String.raw`(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)`;
const ordinal = String.raw`(\d{1,2})(?:st|nd|rd|th)?`;
// A word of its own: no letter or digit right before or after it, and not somebody's or some day's
// ("Friday's tickets", with the straight apostrophe or a phone's curly one).
const wordEnd = String.raw`(?![\p{L}\p{N}]|['’]s(?![\p{L}\p{N}]))`;
const word = (pattern: string) => new RegExp(String.raw`(?<![\p{L}\p{N}#])(?:${pattern})${wordEnd}`, "gu");
// Where a line's next part, or its end, comes: what is before it isn't about the word after it.
const partEnds = String.raw`(?=[\s,.;!?]*(?:$|[#@\d]|(?:at|from|for|with|by|every|each|both)(?![\p{L}\p{N}])))`;
// "friday night", "tomorrow morning": part of the day's words, but not of "saturday morning market".
const partOfDay = String.raw`(?: (?:morning|afternoon|evening|night)${partEnds})?`;
// "every 2nd week", "on the 1st floor": a number of something else than a day of the month.
const counted = String.raw`(?! (?:day|week|weekend|month|year|hour|floor|time|${weekday})s?(?![\p{L}\p{N}]))`;
// Several days: two days, or a day's number and a day, with a dash or to between them.
const someDay = String.raw`(?:${month} \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)?(?: of)? ${month}|\d{1,2}/\d{1,2}(?:/\d{2,4})?|${weekday})`;
const between = String.raw`\s?(?:-|–|to|until|till)\s?`;
const daySpan = word(
  String.raw`(?:from )?(?:(?:${someDay}|\d{1,2}(?:st|nd|rd|th)?)${between}${someDay}|(?<!\d(?:st|nd|rd|th)? )${someDay}${between}\d{1,2}(?:st|nd|rd|th)?(?![:/]\d|h|\s?(?:am|pm)))`,
);
// Repeats nothing here can do: every 2 weeks, every other week, every weekday.
const otherRepeat = word(String.raw`(?:every|each) (?:\d{1,3} \p{L}+|weekday|weekend)|every other \p{L}+`);

/** Lowercase without accents, letter for letter (so a match's place is the same in the text). */
export function foldText(text: string): string {
  return Array.from(text, (char) => {
    const folded = char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return folded.length === char.length
      ? folded
      : char.toLowerCase().length === char.length
        ? char.toLowerCase()
        : char;
  }).join("");
}

const dayOfWeek = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
/** The day of that name on or after from (after it, with strictly). */
function nextWeekday(from: string, name: string, strictly = false): string {
  const target = weekdays.indexOf(name.slice(0, 3));
  let days = (target - dayOfWeek(from) + 7) % 7;
  if (strictly && days === 0) days = 7;
  return datePlus(from, days);
}
function validDate(year: number, monthIndex: number, day: number): string | null {
  const value = new Date(Date.UTC(year, monthIndex, day, 12));
  return value.getUTCMonth() === monthIndex && value.getUTCDate() === day ? value.toISOString().slice(0, 10) : null;
}
/** That day and month next: this year's, or next year's once it has gone. */
function nextDate(today: string, monthIndex: number, day: number, year?: number): string | null {
  if (year !== undefined) return validDate(year, monthIndex, day);
  const thisYear = Number(today.slice(0, 4));
  const date = validDate(thisYear, monthIndex, day);
  if (date && date >= today) return date;
  // 29 February: the next year that has it.
  for (let y = thisYear + 1; y <= thisYear + 8; y++) {
    const next = validDate(y, monthIndex, day);
    if (next) return next;
  }
  return null;
}
/** The next day of the month with that number, on or after today (a month without it is skipped). */
function nextMonthDay(today: string, day: number): string | null {
  if (day < 1 || day > 31) return null;
  const year = Number(today.slice(0, 4)),
    monthIndex = Number(today.slice(5, 7)) - 1;
  for (let i = 0; i < 13; i++) {
    const first = new Date(Date.UTC(year, monthIndex + i, 1, 12));
    const date = validDate(first.getUTCFullYear(), first.getUTCMonth(), day);
    if (date && date >= today) return date;
  }
  return null;
}
function clock(hours: number, minutes: number): string | null {
  return hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60
    ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
    : null;
}
/** An hour as said: 8 with pm is 20, 12am is 0; with neither, as it is. */
function hour24(hours: number, suffix: string | undefined): number {
  if (suffix === "pm") return hours === 12 ? 12 : hours + 12;
  if (suffix === "am") return hours === 12 ? 0 : hours;
  return hours;
}
const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const timeOf = (minutes: number) => clock(Math.floor((minutes % 1440) / 60), minutes % 60)!;

export function parseQuickAdd(text: string, context: QuickAddContext): QuickAdd {
  const { today, userId } = context;
  const folded = foldText(text);
  const keep = new Set((context.keep ?? []).map(foldText));
  const result: QuickAdd = {
    title: text.trim(),
    date: null,
    time: null,
    endTime: null,
    repeat: null,
    people: null,
    listId: null,
    tokens: [],
    repeatIgnored: false,
    severalDays: false,
  };
  let minutes: number | null = null;
  const ids = new Set<string>();
  let everyone = false;
  const taken: [number, number][] = [];
  const free = (start: number, end: number) => taken.every(([s, e]) => end <= s || start >= e);

  // Each pattern, at every place it matches that is still free; apply says whether it meant anything.
  function find(kind: QuickAddKind, pattern: RegExp, apply: (m: RegExpExecArray) => boolean) {
    if (kind === "time" && context.times === false) return;
    for (const m of folded.matchAll(pattern)) {
      const start = m.index,
        end = m.index + m[0].length;
      if (!free(start, end) || keep.has(m[0].trim())) continue;
      if (apply(m)) {
        taken.push([start, end]);
        result.tokens.push({ kind, start, end, text: text.slice(start, end) });
        if (kind !== "people") return;
      }
    }
  }
  const setDate = (date: string | null) => {
    if (!date || result.date) return false;
    result.date = date;
    return true;
  };

  // Several days stay words, whole: read as one of them, the title would keep the rest ("Trip 27").
  for (const m of folded.matchAll(daySpan)) {
    if (!/[\p{L}/]/u.test(m[0].replace(/^from /, ""))) continue;
    taken.push([m.index, m.index + m[0].length]);
    result.severalDays = true;
  }
  // So do the repeats there aren't: "every 2 weeks" isn't every month on the 2nd.
  let otherRepeats = false;
  for (const m of folded.matchAll(otherRepeat)) {
    taken.push([m.index, m.index + m[0].length]);
    otherRepeats = true;
  }

  // Repeats first: "every monday" is a weekday too.
  find(
    "repeat",
    word(String.raw`(?:every|each) (day|night|morning|evening|week|month|year)|daily|weekly|monthly|yearly|annually`),
    (m) => {
      if (result.repeat) return false;
      const unit = m[1] ?? m[0];
      result.repeat =
        unit === "day" || unit === "night" || unit === "morning" || unit === "evening" || unit === "daily"
          ? "daily"
          : unit === "week" || unit === "weekly"
            ? "weekly"
            : unit === "month" || unit === "monthly"
              ? "monthly"
              : unit === "weekday"
                ? "daily"
                : "yearly";
      return true;
    },
  );
  if (!result.repeat || result.repeat === "monthly") {
    // "every monday": weekly, from the next one.
    find("repeat", word(String.raw`(?:every|each) ${weekday}${partOfDay}`), (m) => {
      if (result.repeat || result.date) return false;
      result.repeat = "weekly";
      result.date = nextWeekday(today, m[1]);
      return true;
    });
    // "every 20th", or "on the 20th" after "every month": monthly, from the next 20th. Not a number of
    // something: "every 2 weeks", "every 8 hours".
    find("repeat", word(String.raw`(?:every|each|on the) ${ordinal}${counted}`), (m) => {
      if (result.date || (result.repeat && result.repeat !== "monthly")) return false;
      if (/\d$/.test(m[0]) && /^\s?\p{L}/u.test(folded.slice(m.index + m[0].length))) return false;
      if (!/^(every|each)/.test(m[0]) && result.repeat !== "monthly") return false;
      const date = nextMonthDay(today, Number(m[1]));
      if (!date) return false;
      result.repeat = "monthly";
      result.date = date;
      return true;
    });
  }

  // Where nothing repeats, those words stay in the title (and taken, so "every tuesday" isn't cut to
  // "every"): only the day they start on counts.
  if (context.repeats === false) {
    result.repeatIgnored = !!result.repeat || otherRepeats;
    result.repeat = null;
    result.tokens = [];
  }

  // Days.
  // Counted from another day, before that day alone: "the day after tomorrow", "the day before friday",
  // "a week from today".
  const anchor = String.raw`(today|tomorrow|tmrw|tmr|(?:on |this |(?:next ))?${weekday})`;
  find(
    "date",
    word(String.raw`(?:on )?(?:(?:the )?day (after|before)|(?:a|one) week (?:from|after)) ${anchor}${partOfDay}`),
    (m) => {
      const day = m[3]
        ? nextWeekday(today, m[3], m[2].startsWith("next "))
        : m[2] === "today"
          ? today
          : datePlus(today, 1);
      const date = datePlus(day, m[1] === "after" ? 1 : m[1] === "before" ? -1 : 7);
      return date >= today && setDate(date);
    },
  );
  find("date", word(String.raw`(?:today|tonight|tomorrow|tmrw|tmr)${partOfDay}`), (m) =>
    setDate(/^to(?:day|night)/.test(m[0]) ? today : datePlus(today, 1)),
  );
  find("date", word(String.raw`(?:on |this |(next ))${weekday}${partOfDay}`), (m) =>
    setDate(nextWeekday(today, m[2], !!m[1])),
  );
  find("date", word(weekdayAlone + partOfDay), (m) => setDate(nextWeekday(today, m[1])));
  find("date", word(String.raw`(?:on )?(?:the )?${ordinal}(?: of)? ${month}(?: (\d{4}))?`), (m) =>
    setDate(nextDate(today, months.indexOf(m[2].slice(0, 3)), Number(m[1]), m[3] ? Number(m[3]) : undefined)),
  );
  find("date", word(String.raw`(?:on )?${month} ${ordinal}(?:,? (\d{4}))?`), (m) =>
    setDate(nextDate(today, months.indexOf(m[1].slice(0, 3)), Number(m[2]), m[3] ? Number(m[3]) : undefined)),
  );
  // Day first, as in Portugal: 16/12, 16/12/2026.
  find("date", word(String.raw`(?:on )?(\d{1,2})/(\d{1,2})(?:/(\d{2}|\d{4}))?`), (m) => {
    const year = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : undefined;
    // "1/2 kg", "3/4 cup" are fractions, unless said as a day or with nothing after them.
    const after = folded.slice(m.index + m[0].length);
    if (/^(?:1\/[234]|[23]\/[34])$/.test(m[0]) && !new RegExp(partEnds, "uy").test(after)) return false;
    return setDate(nextDate(today, Number(m[2]) - 1, Number(m[1]), year));
  });
  find("date", word(String.raw`in (\d{1,3}|a|one) (day|days|week|weeks)`), (m) => {
    const count = /^\d/.test(m[1]) ? Number(m[1]) : 1;
    return setDate(datePlus(today, m[2].startsWith("week") ? count * 7 : count));
  });
  find("date", word(String.raw`on the ${ordinal}${counted}`), (m) => setDate(nextMonthDay(today, Number(m[1]))));

  // Times: a range, then one time, then how long.
  // Minutes after a colon, an h or a dot (7.30pm), am and pm with dots or without. Not a part of a
  // longer number ("at 7.305"), nor an amount ("at 12.50 €", "sold at 1.50 euros").
  const at = String.raw`(?<!\d[.,:])(\d{1,2})(?:([:h.])(\d{2}))?(?:\s?(am|pm|a\.m\.?|p\.m\.?|h))?(?![.,:]?\d|\s?(?:[€$£%]|(?:euros?|eur|dollars?|pounds?)(?!\p{L})))`;
  const suffixOf = (said: string | undefined) => said?.replace(/\./g, "");
  find("time", word(String.raw`(?:(at|from) )?${at}\s?(?:-|–|to|until|till)\s?${at}`), (m) => {
    if (result.time) return false;
    const [, prefix, h1, mark1, m1, said1, h2, mark2, m2, said2] = m;
    const s1 = suffixOf(said1),
      s2 = suffixOf(said2);
    // Bare numbers ("8-10", "1.10-2.30") need a word, a colon or a suffix to be times.
    if (!prefix && !/[:h]/.test(`${mark1 ?? ""}${mark2 ?? ""}`) && !s1 && !s2) return false;
    const endHour = hour24(Number(h2), s2);
    let startHour = hour24(Number(h1), s1);
    // "8-10pm" is 20:00 to 22:00; "11-1pm" is 11:00 to 13:00.
    if (!s1 && s2 === "pm" && startHour < 12 && startHour + 12 <= endHour) startHour += 12;
    const start = clock(startHour, Number(m1 ?? 0)),
      end = clock(endHour, Number(m2 ?? 0));
    if (!start || !end) return false;
    result.time = start;
    result.endTime = end;
    return true;
  });
  find("time", word(String.raw`(?:at )?(noon|midday)`), () => {
    if (result.time) return false;
    result.time = "12:00";
    return true;
  });
  // How long, before one time: "for 2h" isn't 02:00.
  find(
    "time",
    word(
      String.raw`for (?:(\d{1,2}(?:\.\d+)?)\s?(h|hr|hrs|hour|hours)(?:\s?(\d{1,2})\s?(?:m|min|mins)?)?|(\d{1,3})\s?(m|min|mins|minutes)|(an|one|half an) hour)`,
    ),
    (m) => {
      if (minutes !== null || result.endTime) return false;
      if (m[1]) minutes = Math.round(Number(m[1]) * 60) + Number(m[3] ?? 0);
      else if (m[4]) minutes = Number(m[4]);
      else minutes = m[6] === "half an" ? 30 : 60;
      return minutes > 0 && minutes < 24 * 60;
    },
  );
  find("time", word(String.raw`(at )?${at}`), (m) => {
    if (result.time) return false;
    const [, prefix, h, mark, min, said] = m;
    const suffix = suffixOf(said);
    // "8" and "12.50" alone are numbers; "at 8", "8pm", "7.30pm", "8:30" and "20h" are times.
    if (!prefix && !/[:h]/.test(mark ?? "") && !suffix) return false;
    const time = clock(hour24(Number(h), suffix === "h" ? undefined : suffix), Number(min ?? 0));
    if (!time || ((suffix === "am" || suffix === "pm") && Number(h) > 12)) return false;
    result.time = time;
    return true;
  });

  // People: everyone, or members after for, to or with (with: you too).
  find("people", word(String.raw`(?:for |with )?(?:both of us|both|everyone|all of us)|(?:for|with) us`), () => {
    everyone = true;
    return true;
  });
  find("people", word(String.raw`for me`), () => {
    ids.add(userId);
    return true;
  });
  const names = context.members.flatMap((member) => {
    const first = foldText(member.name).trim().split(/\s+/)[0];
    return first ? [{ id: member.id, name: first }] : [];
  });
  if (names.length) {
    const alternatives = names.map((member) => member.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    find(
      "people",
      word(String.raw`(for|with) (?:${alternatives})(?:(?:,| and| &) (?:${alternatives}))*(?!['’]s)`),
      (m) => {
        // And someone else, or something of theirs ("with Rita and João"): it stays whole.
        if (/^ (?:and|&) /.test(folded.slice(m.index + m[0].length))) return false;
        const said = m[0]
          .replace(/^(for|with) /, "")
          .split(/,| and | & /)
          .map((s) => s.trim());
        for (const name of said) for (const member of names) if (member.name === name) ids.add(member.id);
        if (m[1] === "with") ids.add(userId);
        return true;
      },
    );
  }

  // A list, by the start of its name: #home, #trip (Trip to Porto).
  if (context.lists?.length) {
    find("list", /(?<![\p{L}\p{N}])#([\p{L}\p{N}_-]+)/gu, (m) => {
      if (result.listId) return false;
      const tag = m[1].replace(/[_-]/g, "");
      const lists = context.lists!.map((list) => ({
        id: list.id,
        key: foldText(list.name).replace(/[^\p{L}\p{N}]/gu, ""),
      }));
      const list = lists.find((l) => l.key === tag) ?? lists.find((l) => l.key.startsWith(tag));
      if (!list) return false;
      result.listId = list.id;
      return true;
    });
  }

  // "sat" and "sun" alone, last, when the rest is read: a day at the end of the line, before other
  // words that were read ("sat with Rita") or beside a time ("sat 11am"); not in "sun cream" or "in the sun".
  find("date", /(?<![\p{L}\p{N}#])(?<!(?<![\p{L}\p{N}])the )(?:sat|sun)(?![\p{L}\p{N}])/gu, (m) => {
    const start = m.index,
      end = start + m[0].length;
    const rest = folded.slice(end);
    const said =
      /^[\s.,;!?]*$/.test(rest) ||
      /^,? (?:(?:at|from) \d|\d{1,2}(?:[:h]\d{2}|\s?(?:am|pm|h)(?![\p{L}\p{N}])))/u.test(rest) ||
      result.tokens.some(
        (token) =>
          (token.start >= end && /^[\s,]*$/.test(folded.slice(end, token.start))) ||
          (token.kind === "time" && token.end <= start && /^[\s,]*$/.test(folded.slice(token.end, start))),
      );
    return said && setDate(nextWeekday(today, m[0]));
  });

  if (everyone) result.people = { everyone: true };
  else if (ids.size) result.people = { everyone: false, ids: [...ids].sort() };
  if (result.time && minutes !== null) result.endTime = timeOf(minutesOf(result.time) + minutes);

  result.tokens.sort((a, b) => a.start - b.start);
  const title = titleWithout(text, result.tokens);
  // Nothing else left ("Tomorrow"): it is all the title.
  if (!title)
    return {
      ...result,
      title: text.trim(),
      date: null,
      time: null,
      endTime: null,
      repeat: null,
      people: null,
      listId: null,
      tokens: [],
      repeatIgnored: false,
      severalDays: false,
    };
  result.title = title;
  return result;
}

/** The text without the tokens, its spaces tidied and no comma or dash left hanging at either end. */
function titleWithout(text: string, tokens: QuickAddToken[]): string {
  let title = "",
    at = 0;
  for (const token of tokens) {
    title += `${text.slice(at, token.start)} `;
    at = token.end;
  }
  title += text.slice(at);
  return title
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;–-]+|[\s,;–-]+$/g, "")
    .replace(/\s(?:on|at|by)$/i, "")
    .trim();
}
