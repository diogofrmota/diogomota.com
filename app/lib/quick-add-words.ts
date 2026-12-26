import { datePlus } from "@/lib/calendar";

// The words quick add knows (lib/quick-add.ts), in English and Portuguese, and
// how it looks for them in a line. Everything is matched without accents and
// in lowercase, so "amanha" is amanhã; where an accent tells two words apart
// ("às 8" is a time, "as 8" may be eight of something), the reader looks at the
// text as it was written.

export type QuickAddKind = "date" | "time" | "repeat" | "people" | "list";
/** A part of the text that was understood: where it is, what it is, and its text (to keep it as words instead). */
export type QuickAddToken = {
  start: number;
  end: number;
  kind: QuickAddKind;
  text: string;
  /** Understood, and still in the title, which would make no sense without it: "Sunday roast" is on Sunday. */
  inTitle?: boolean;
};
export type PartOfDay = "morning" | "afternoon" | "night";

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

// --- Days and months ---------------------------------------------------------

const weekdayIndex: Record<string, number> = {
  ...{ sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 },
  ...{ dom: 0, seg: 1, ter: 2, qua: 3, qui: 4, sex: 5, sab: 6 },
};
/** A weekday by any of its names ("thurs", "sextas-feiras"): 0 is Sunday. */
export const weekdayOf = (name: string) => weekdayIndex[name.slice(0, 3)];
export const enWeekday = String.raw`(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)`;
export const ptWeekday = String.raw`(?:(?:segunda|terca|quarta|quinta|sexta)(?:[- ]feira)?|sabado|domingo)`;
export const ptWeekdays = String.raw`(?:(?:segundas|tercas|quartas|quintas|sextas)(?:[- ]feiras)?|sabados|domingos)`;
/** Words of their own too ("sex", "ter"): only read where nothing else makes sense. */
export const ptShortWeekday = String.raw`(?:seg|ter|qua|qui|sex|sab|dom)`;
export const anyWeekday = String.raw`(?:${enWeekday}|${ptWeekday}|${ptShortWeekday})`;

const monthIndex: Record<string, number> = {
  ...{ jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 },
  ...{ fev: 1, abr: 3, mai: 4, ago: 7, set: 8, out: 9, dez: 11 },
};
/** The month a phrase names ("on the 5th of february"), or undefined. */
export const monthOf = (phrase: string): number | undefined =>
  phrase
    .split(/[^\p{L}]+/u)
    .map((name) => monthIndex[name.slice(0, 3)])
    .find((index) => index !== undefined);
export const enMonth = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
export const ptMonth = String.raw`(?:janeiro|fev(?:ereiro)?|marco|abr(?:il)?|maio?|junho|julho|ago(?:sto)?|set(?:embro)?|out(?:ubro)?|novembro|dez(?:embro)?)`;

const dayOfWeek = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
/** The day of that name on or after from (after it, with strictly). */
export function nextWeekday(from: string, weekday: number, strictly = false): string {
  const days = (weekday - dayOfWeek(from) + 7) % 7;
  return datePlus(from, strictly && days === 0 ? 7 : days);
}
export function validDate(year: number, month: number, day: number): string | null {
  const value = new Date(Date.UTC(year, month, day, 12));
  return value.getUTCMonth() === month && value.getUTCDate() === day ? value.toISOString().slice(0, 10) : null;
}
/** The next day of the month with that number, on or after today (a month without it is skipped). */
export function nextMonthDay(today: string, day: number, weekday?: number): string | null {
  const year = Number(today.slice(0, 4)),
    month = Number(today.slice(5, 7)) - 1;
  let first: string | null = null;
  for (let i = 0; i < 13; i++) {
    const start = new Date(Date.UTC(year, month + i, 1, 12));
    const date = validDate(start.getUTCFullYear(), start.getUTCMonth(), day);
    if (!date || date < today) continue;
    // "fri the 5th": the 5th that is a Friday, if one comes within the year.
    if (weekday === undefined || dayOfWeek(date) === weekday) return date;
    first ??= date;
  }
  return first;
}

// --- Parts of the day --------------------------------------------------------

/** What a phrase says of the part of the day: "tonight", "tomorrow morning", "sexta à noite". */
export function partOfDayIn(phrase: string): PartOfDay | null {
  if (/(?:^|[^\p{L}])(?:mornings?|manhas?|madrugada)$/u.test(phrase)) return "morning";
  if (/(?:afternoons?|tardes?)$/.test(phrase)) return "afternoon";
  return /(?:evenings?|nights?|tonight|noites?)$/.test(phrase) ? "night" : null;
}

// --- Where a phrase ends -----------------------------------------------------

// What a line goes on with after a phrase that is complete: "friday at the pool", not "friday prayers".
const nextWords = [
  "at|from|for|with|by|every|each|in|on|and|until|till|around|about|today|tonight|tomorrow",
  "com|para|as|das|na|no|nas|nos|em|e|hoje|amanha|todas|todos|durante|por|pelas|ate|entre|ao|aos",
].join("|");
const phraseEnd = String.raw`(?=\s*(?:$|[,.;:!?()#@\d]|[-–]\s)|\s(?:${nextWords})(?![\p{L}\p{N}]))`;
const atPhraseEnd = new RegExp(phraseEnd, "uy");
/** "friday night", "sexta à noite": part of the day's words, but not of "saturday morning market". */
export const withPartOfDay = String.raw`(?: (?:(?:in the |at )?(?:morning|afternoon|evening|night)|(?:de|da|a|pela) (?:manha|tarde|noite))${phraseEnd})?`;

// A word of its own: no letter or digit right before or after it, and not somebody's or some day's
// ("Friday's tickets", with the straight apostrophe or a phone's curly one).
const wordEnd = String.raw`(?![\p{L}\p{N}]|['’]s(?![\p{L}\p{N}]))`;
export const word = (pattern: string) => new RegExp(String.raw`(?<![\p{L}\p{N}#@])(?:${pattern})${wordEnd}`, "gu");

// Before a day or a time, these leave it a part of what is written: not the day it is on ("closed until
// friday", "the friday meeting"), or a word that can't be left hanging ("move it to friday").
const anotherDay = /(?:^|[^\p{L}])(?:until|till|after|before|since|than|last|past|depois de|antes de)\s+$/u;
const hanging =
  /(?:^|[^\p{L}])(?:for|from|due|to|of|about|around|by|between|during|para|de|desde|ate|sobre|the|an?|my|our|your|o|do)\s+$/u;

// Unmistakably Portuguese: what makes "sex" or "5 out" a day there, and never in an English title.
const portugueseWords = new RegExp(
  String.raw`(?<![\p{L}.])(?:hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|jantar|almoco|almocar|lanche|cafe|reuniao|consulta|aniversario|anos|festa|treino|aula|medico|medica|dentista|com|para|pagar|comprar|ligar|marcar|levar|buscar|entregar|ir|viagem|ferias|todas as|todos os|das \d+h?|as \d+h)(?![\p{L}\p{N}])`,
  "u",
);
const portugueseDay = new RegExp(
  String.raw`(?<!\p{L})(?:hoje|amanha|${ptWeekday}|${ptWeekdays}|dia \d+|\d+ de ${ptMonth})(?![\p{L}\p{N}])`,
  "u",
);

/** What a pattern's reader answers: not that after all, or understood, from further on or still in the title. */
export type Read = boolean | { skip?: number; inTitle?: boolean };

/** A line being read: what is taken so far, and how to look for more. */
export class Line {
  readonly folded: string;
  readonly tokens: QuickAddToken[] = [];
  /** What it says of the part of the day, wherever: "at 8" is 20:00 when it is "tonight". */
  part: PartOfDay | null = null;
  readonly portuguese: boolean;
  readonly saysPortugueseDay: boolean;
  private readonly taken: [number, number][] = [];

  constructor(
    readonly text: string,
    readonly today: string,
    keep: readonly string[],
  ) {
    this.folded = foldText(text);
    this.portuguese = portugueseWords.test(this.folded);
    this.saysPortugueseDay = portugueseDay.test(this.folded);
    // Words to keep as words are taken from the start, whole: nothing in them is read as something else.
    for (const phrase of keep.map(foldText)) {
      if (!phrase) continue;
      for (let at = this.folded.indexOf(phrase); at >= 0; at = this.folded.indexOf(phrase, at + phrase.length))
        if (
          !/[\p{L}\p{N}]/u.test(this.folded[at - 1] ?? "") &&
          !/[\p{L}\p{N}]/u.test(this.folded[at + phrase.length] ?? "")
        )
          this.leave(at, at + phrase.length);
    }
  }
  before = (at: number) => this.folded.slice(0, at);
  after = (at: number) => this.folded.slice(at);
  /** Whether a phrase that ends here is complete: the line ends, or goes on with something else. */
  ends(at: number): boolean {
    atPhraseEnd.lastIndex = at;
    return (
      atPhraseEnd.test(this.folded) || this.tokens.some((t) => t.start >= at && !this.folded.slice(at, t.start).trim())
    );
  }
  /**
   * Whether a bare number here is the hour of the part of the day right before it: the 8 of "tonight 8",
   * "friday night 9", "hoje à noite 8". Not of "tonight 8 people", nor one that starts a range ("8 to 10").
   */
  hourOf(phrase: string, start: number): boolean {
    const hour = /^ (?:[5-9]|1[01])(?!\d)(?!\s*[-–])/.exec(this.after(start));
    return !!hour && !!partOfDayIn(foldText(phrase)) && this.ends(start + hour[0].length);
  }
  /** Leaves this in the title: nothing after reads it. */
  leave(start: number, end: number) {
    this.taken.push([start, end]);
  }
  /**
   * How a day or a time said here is taken: out of the title; still in it, when it
   * would make no sense without ("Sunday roast", "for friday"); or not at all ("until friday").
   */
  place(start: number, end: number): Read {
    const before = this.before(start);
    if (anotherDay.test(before)) return false;
    return hanging.test(before) || !this.ends(end) ? { inTitle: true } : true;
  }
  /** The first place the pattern is, still free, where `read` understood it; more than one with `all`. */
  find(
    kind: QuickAddKind,
    pattern: RegExp,
    read: (m: RegExpExecArray, start: number, end: number) => Read,
    all = false,
  ) {
    pattern.lastIndex = 0;
    for (let m = pattern.exec(this.folded); m; m = pattern.exec(this.folded)) {
      const end = m.index + m[0].length;
      const free = m[0].length > 0 && this.taken.every(([s, e]) => end <= s || m.index >= e);
      const answer = free && read(m, m.index, end);
      if (!answer) {
        pattern.lastIndex = m.index + 1;
        continue;
      }
      const { skip = 0, inTitle } = answer === true ? {} : answer;
      const start = m.index + skip;
      this.leave(start, end);
      this.tokens.push({ kind, start, end, text: this.text.slice(start, end), ...(inTitle && { inTitle }) });
      if (!all) return;
    }
  }
}
