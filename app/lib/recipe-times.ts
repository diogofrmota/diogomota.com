// The times in a recipe's step, in English and Portuguese, for a timer to be
// started from each (components/recipes/timers.tsx): "10 minutes", "25–30 min",
// "1 h 30", "meia hora", "uma hora e meia". Only what says its unit, so an oven's
// temperature or a quantity is never one; and what can't be read is left as text.

/** A time in a text: where it is in it, and how long a timer for it is (the shorter end of a range). */
export type FoundTime = { start: number; end: number; seconds: number };

/** Shorter than this nobody sets a timer for; longer, it isn't for a page to keep. */
const [least, most] = [10, 12 * 3600];

const oneToNine = [
  ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"],
  ["um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove"],
];
const tens = [
  ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"],
  ["vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"],
];
// prettier-ignore
const tenToNineteen = [
  ["ten"], ["eleven"], ["twelve"], ["thirteen"], ["fourteen"], ["fifteen"], ["sixteen"], ["seventeen"], ["eighteen"], ["nineteen"],
];
// prettier-ignore
const dezADezanove = [
  ["dez"], ["onze"], ["doze"], ["treze"], ["catorze", "quatorze"], ["quinze"], ["dezasseis", "dezesseis"],
  ["dezassete", "dezessete"], ["dezoito"], ["dezanove", "dezenove"],
];
/** The numbers written in words, up to 99, with a space between their parts: "thirty five", "trinta e cinco". */
const words: Record<string, number> = { uma: 1, duas: 2, tres: 3 };
for (const list of [tenToNineteen, dezADezanove])
  list.forEach((same, i) => same.forEach((name) => (words[name] = 10 + i)));
oneToNine.forEach((units, language) => {
  const [joint, others] = language ? [" e ", [...units, "uma", "duas", "tres"]] : [" ", units];
  units.forEach((name, i) => (words[name] = i + 1));
  tens[language].forEach((name, i) => {
    words[name] = 20 + i * 10;
    for (const unit of others) words[name + joint + unit] = words[name] + words[unit];
  });
});
const vulgar: Record<string, number> = { "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3 };

/** The words for the numbers from `from` on, the longest first: "twenty-five", not "twenty". */
const wordsFrom = (from: number) =>
  Object.keys(words)
    .filter((name) => words[name] >= from)
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replaceAll(" ", String.raw`[\s-]+`))
    .join("|");
const word = wordsFrom(1);
/** What makes the words after it the end of a longer number: "a hundred and twenty minutes" isn't twenty. */
const numberBefore = new RegExp(
  String.raw`(?<!\p{L})(?:${word}|hundred|cento|cem|thousand|mil)(?:\s+(?:and|e)\s+|[\s-]+)$`,
  "iu",
);
const fraction = String.raw`(?:1\/[2-8]|2\/[35]|3\/[458]|5\/[68])(?!\d)`;
// "1 1/2", "1-1/2" (as Americans write it), "1½", "½", "1.5", "1,5", "10", "ten".
const number = String.raw`(?:\d{1,2}(?:\s+|-)${fraction}|\d{0,2}\s?[½¼¾⅓⅔]|\d{1,2}[.,]\d|\d{1,3}|(?:${word})(?!\p{L}))`;
const hours = String.raw`(?:hours?|hrs?|horas?|h)(?!\p{L})`;
const minutes = String.raw`(?:minutes?|mins?|minutos?)(?!\p{L})`;
// Not "a second" or "1 second batch", which are seldom a time.
const seconds = String.raw`(?:seconds|secs?|segundos|segs?)(?!\p{L})`;
const range = String.raw`\s*(?:-|–|—|\/|(?<!\p{L})(?:to|or|a|ou|até)(?!\p{L}))\s*`;
/** "10 more minutes", "10-minute", "10 minutes". */
const gap = String.raw`(?:\s*-\s*|\s+(?:more|extra|further)\s+|\s*)`;

/** Not a number that is part of something else ("E330", "1:30"). */
const alone = String.raw`(?<![\p{L}\d.,:/])`;
/** Nor, of hours, a time of day ("às 20 h", "by 8 h"). */
const notOClock = String.raw`(?<!(?:^|\s)(?:às|as|pelas|at|by|until)\s+)`;
const and = String.raw`\s+(?:and|e)\s+`;
/** Of hours, the part of one after them: "and a half", "e meia", "e um quarto", "and 1/2". */
const half = String.raw`(?<half>\s+(?:and\s+a\s+half|e\s+meia)(?!\p{L}))`;
const quarter = String.raw`(?<quarter>\s+(?:and\s+a\s+quarter|e\s+um\s+quarto)(?!\p{L}))`;
const quarters = String.raw`(?<quarters>\s+(?:and\s+three[\s-]+quarters|e\s+tr[êe]s\s+quartos)(?!\p{L}))`;
const part = String.raw`${and}(?<part>${fraction}|[½¼¾⅓⅔])`;
/** What says that a bare number after hours was of something else: "1 h 30 g", "1 h 180 °C". */
const ofElse = String.raw`\s*(?:[\d.,/½¼¾%°º]*\d|[%°º½¼¾]|(?:k?g|gr|m?l|cl|dl|oz|lb|cm|mm|C|F|gramas?|grams?)(?!\p{L}))`;
/** And what says that it was minutes: the end of the sentence, or a word that nothing is counted before. */
const overThen = String.raw`\s*(?:$|[.,;:!?)\]–—-])|\s+(?:no|na|nos|nas|num|numa|em|ao|à|a|até|ou|de|com|mexendo|tapado|in|at|on|until|or|to|of|over|with|then|covered|uncovered|stirring)(?!\p{L})`;
/**
 * The minutes after hours: with their unit, or bare ("1 h 30"). A bare number before any
 * other word ("1 h 20 ovos") could be either: no timer (`unsure`), as a wrong one is worse than none.
 */
const rest = String.raw`(?:(?:${and}|\s*)(?<more>\d{1,2}|(?:${word})(?!\p{L}))(?:${range}(?:${number}))?(?:${gap}${minutes}|\s*m(?!\p{L}))|,\s*(?<also>\d{1,2})\s*(?:${minutes})(?!\s+(?:before|after|later|from|more|antes|depois|mais)(?!\p{L}))|(?:(?:${and}|\s*)(?<bare>[0-5]?\d)|${and}(?<bareWord>${wordsFrom(5)})(?!\p{L}))(?!${ofElse})(?:(?=${overThen})|(?<unsure>)))`;

const patterns: [RegExp, (groups: Record<string, string | undefined>) => number][] = [
  // "half an hour", "meia hora", "a quarter of an hour", "três quartos de hora"
  [
    new RegExp(
      String.raw`(?<![\p{L}\d])(?:(?<h>half(?:\s+an?|-an?)?[\s-]+hour|meia[\s-]+hora)|(?<tq>three[\s-]+quarters\s+of\s+an\s+hour|tr[êe]s\s+quartos\s+de\s+hora)|(?:(?:a\s+)?quarter\s+of\s+an\s+hour|(?:um\s+)?quarto\s+de\s+hora))(?!\p{L})`,
      "giu",
    ),
    ({ h, tq }) => (h ? 1800 : tq ? 2700 : 900),
  ],
  // "between 10 and 15 minutes", "entre 10 e 15 minutos"
  [
    new RegExp(
      String.raw`(?<=(?<!\p{L})(?:between|entre)\s+)(?<n>\d{1,3}|(?:${word})(?!\p{L}))${and}(?:\d{1,3}|(?:${word})(?!\p{L}))${gap}(?:(?<h>${hours})|(?<m>${minutes})|${seconds})`,
      "giu",
    ),
    ({ n, h, m }) => read(n!) * (h ? 3600 : m ? 60 : 1),
  ],
  // "2 and a half hours", "one and a half hours"
  [
    new RegExp(String.raw`${alone}${notOClock}(?<n>${number})\s+and\s+a\s+half\s+${hours}`, "giu"),
    ({ n }) => (read(n!) + 0.5) * 3600,
  ],
  // "1 h 30", "1h30m", "1 hour and 30 minutes", "uma hora e meia", "an hour and a half", "1–2 hours"
  [
    new RegExp(
      String.raw`${alone}${notOClock}(?<n>an(?=\s)|${number})(?:${range}(?:${number}))?${gap}(?:${hours})(?:${half}|${quarters}|${quarter}|${part}|${rest})?`,
      "giu",
    ),
    ({ n, half, quarter, quarters, part, more, also, bare, bareWord, unsure }) =>
      unsure !== undefined
        ? 0
        : (n!.toLowerCase() === "an" ? 1 : read(n!)) * 3600 +
          (half ? 1800 : quarter ? 900 : quarters ? 2700 : part ? read(part) * 3600 : 0) +
          read(more ?? also ?? bare ?? bareWord ?? "0") * 60,
  ],
  // "hora e meia", without its "uma"
  [/(?<![\p{L}\d])hora\s+e\s+meia(?!\p{L})/giu, () => 5400],
  // "10 minutes", "25–30 min", "1 minuto e meio", "2 minutes and 30 seconds"
  [
    new RegExp(
      String.raw`${alone}(?<n>${number})(?:${range}(?:${number}))?${gap}${minutes}(?:(?<half>\s+(?:and\s+a\s+half|e\s+meio)(?!\p{L}))|(?:${and}|\s*)(?<s>${number})\s*${seconds})?`,
      "giu",
    ),
    ({ n, half, s }) => read(n!) * 60 + (half ? 30 : s ? read(s) : 0),
  ],
  [
    new RegExp(
      String.raw`${alone}(?<n>${number})(?:${range}(?:${number}))?(?:${gap}${seconds}|-second(?!\p{L}))`,
      "giu",
    ),
    ({ n }) => read(n!),
  ],
];

function read(text: string): number {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, " ");
  if (t in words) return words[t];
  const mark = vulgar[t.at(-1)!];
  if (mark) return Number(t.slice(0, -1).trim() || 0) + mark;
  const mixed = /^(?:(\d+) )?(\d)\/(\d)$/.exec(t);
  if (mixed) return Number(mixed[1] ?? 0) + Number(mixed[2]) / Number(mixed[3]);
  return Number(t.replace(",", "."));
}

/**
 * A fraction of an hour or a minute, written with a slash; any other "25/30 min" is a range. "2/3 hours" and
 * "1/2 horas" are written for both: no timer.
 */
const slashed = new RegExp(
  String.raw`(?<![\p{L}\d.,:/]|\d[\s-])(?<value>${fraction})\s*(?:(?<hour>hour|hora|hr|h)|(?<hours>(?<sure>(?<=1\/\d\s*|3\/4\s*)(?:hours|hrs))|hours|hrs|horas)|(?<minute>minute|minuto)|(?<=1\/2\s*)(?:minutes|minutos|mins?))(?!\p{L})`,
  "giu",
);

/** The times in a step, in the order they are written. */
export function timesIn(text: string): FoundTime[] {
  const found: FoundTime[] = [];
  const add = (start: number, whole: string, seconds: number) => {
    const end = start + whole.length;
    if (/^\p{L}/u.test(whole) && numberBefore.test(text.slice(Math.max(0, start - 30), start))) return;
    if (!found.some((other) => start < other.end && other.start < end)) found.push({ start, end, seconds });
  };
  for (const match of text.matchAll(slashed)) {
    const { value, hour, sure, minute } = match.groups!;
    add(match.index, match[0], Math.round(read(value) * (hour || sure ? 3600 : minute ? 60 : 0)));
  }
  for (const [pattern, length] of patterns)
    for (const match of text.matchAll(pattern)) add(match.index, match[0], Math.round(length(match.groups ?? {})));
  found.sort((a, b) => a.start - b.start);
  // "45 minutes to 1 hour": one time, from the first to the second.
  const joined = new RegExp(`^${range}$`, "iu");
  const whole: FoundTime[] = [];
  for (const time of found) {
    const before = whole.at(-1);
    if (before && time.seconds > before.seconds && joined.test(text.slice(before.end, time.start)))
      before.end = time.end;
    else whole.push({ ...time });
  }
  return whole.filter(({ seconds }) => seconds >= least && seconds <= most);
}

/** "10 min", "1 h 30 min", "45 s": a timer's length, in few words. */
export function shortTime(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), Math.round(seconds % 60)];
  return [h && `${h} h`, m && `${m} min`, s && `${s} s`].filter(Boolean).join(" ") || "0 s";
}

/** What is left, as a clock: "7:42", "1:05:00". */
export function clock(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), Math.floor(seconds % 60)];
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
