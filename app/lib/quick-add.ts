import type { Repeat } from "@/lib/task-types";
import { nextWeekday } from "./quick-add-words";
import { findDays, findShortDay } from "./quick-add-dates";
import { findPeople } from "./quick-add-people";
import { findRepeat, type QuickRepeat } from "./quick-add-repeats";
import { findTimes } from "./quick-add-times";
import { foldText, Line, type QuickAddToken } from "./quick-add-words";

export { mentionOf } from "./quick-add-people";
export type { QuickRepeat } from "./quick-add-repeats";
export { foldText, type QuickAddKind, type QuickAddToken } from "./quick-add-words";

// Quick add: what a line typed in plain English or Portuguese says, besides
// its title. "Dinner with @Rita wed 8pm" is a dinner on the coming Wednesday at
// 20:00, for you and Rita; "Pagar a renda todos os meses no dia 1 #casa" a task
// in Casa due on the next 1st, repeating monthly. It runs in the browser as you
// type, with no server and no AI: a few patterns, each for a phrase that is
// complete where it stands. What isn't surely one is left in the title, whole,
// and what one pattern takes, the next can't. Times are on the 24-hour clock
// unless something says otherwise ("at 8" is 08:00; "8pm" and "at 8 tonight"
// are 20:00). Tasks are added this way (AddTaskForm.tsx, with `times: false`);
// events have a form, so nothing asks for the times and several days any more.
//
// quick-add-words.ts has the days' and months' names and how the line is
// searched; -repeats, -dates, -times and -people a kind of phrase each.

export type QuickAdd = {
  /** The text without what was understood; the whole text when nothing else would be left. */
  title: string;
  /** A Lisbon day, 2026-12-16: the first of several. */
  date: string | null;
  /** The last of several days ("27-30 dec"), all of them all day. Null for one. */
  endDate: string | null;
  /** 20:00, on the 24-hour clock. */
  time: string | null;
  /** When it ends, said as a range or a length ("8-10pm", "for 2h"); before time when it ends the next day. */
  endTime: string | null;
  /** How often it repeats, when that is one of the four a task can (lib/task-types.ts). */
  repeat: Repeat | null;
  /** How often it repeats, as said, also when it can't be saved (repeatIgnored). */
  schedule: QuickRepeat | null;
  /** Who it is for: everyone (@everyone), or members by id (you too, "with @Rita"). Null when it doesn't say. */
  people: { everyone: true } | { everyone: false; ids: string[] } | null;
  listId: string | null;
  tokens: QuickAddToken[];
  /** It says it repeats in a way that can't be saved here (`repeats`): those words are still in the title. */
  repeatIgnored: boolean;
  /** It says several days that can't be read, or saved here: those words are still in the title. */
  severalDays: boolean;
};
export type QuickAddContext = {
  today: string;
  /** Who is typing: "@me", and "with" someone (you too). */
  userId: string;
  members: { id: string; name: string }[];
  lists?: { id: string; name: string }[];
  /** Tokens' texts to keep as words (a chip's ×), as their text was. */
  keep?: string[];
  /** False for a task, which has one day and no time: "8pm" and "27-30 dec" stay in its title. */
  times?: boolean;
  /**
   * Which repeats can be saved: "simple" (every day, week, month or year: `repeat`),
   * "all" of them (`schedule`), or none (false). The others stay in the title.
   */
  repeats?: false | "simple" | "all";
};

/** A repeat as one of the four that tasks have, or null when it is more than that. */
export function simpleRepeat({ every, unit, weekdays }: QuickRepeat): Repeat | null {
  if (every !== 1 || weekdays.length > 1) return null;
  return ({ day: "daily", week: "weekly", month: "monthly", year: "yearly" } as const)[unit];
}

export function parseQuickAdd(typed: string, context: QuickAddContext): QuickAdd {
  // Accents as one letter with it, however the keyboard wrote them.
  const text = typed.normalize("NFC");
  const { today, times: hasTimes = true, repeats = "simple" } = context;
  const nothing: QuickAdd = {
    title: text.trim(),
    date: null,
    endDate: null,
    time: null,
    endTime: null,
    repeat: null,
    schedule: null,
    people: null,
    listId: null,
    tokens: [],
    repeatIgnored: false,
    severalDays: false,
  };
  const line = new Line(text, today, context.keep ?? []);

  // Repeats first: "every monday" is a weekday too.
  const repeating = findRepeat(line, (repeat) => repeats === "all" || (repeats === "simple" && !!simpleRepeat(repeat)));
  const days = findDays(line, hasTimes);
  // Days in a row are all day: a time beside them stays in the title.
  const times = hasTimes && !days.endDate ? findTimes(line) : null;
  const listId = findList(line, context.lists ?? []);
  days.date ??= days.severalDays ? null : findShortDay(line);
  // After every day, "sat" too: "dinner with @Rui sat" and "… fri" leave the same title.
  const people = findPeople(line, context.members, context.userId);

  let date = days.date;
  const schedule = repeating.said?.repeat ?? null;
  if (repeating.said?.date && (repeating.applied || repeats === false)) {
    // "Every monday from 5 feb": the first Monday from then on.
    date = date ? (schedule!.weekdays.map((day) => nextWeekday(date!, day)).sort()[0] ?? date) : repeating.said.date;
  }
  // After midnight of the night said: the next day.
  if (date && times?.nextDay) date = nextDay(date);

  const tokens = line.tokens.sort((a, b) => a.start - b.start);
  const title = titleWithout(text, tokens);
  // Nothing else left ("Tomorrow"): it is all the title.
  if (!title) return nothing;
  return {
    title,
    date,
    endDate: days.endDate,
    time: times?.time ?? null,
    endTime: times?.endTime ?? null,
    repeat: repeating.applied && schedule ? simpleRepeat(schedule) : null,
    schedule,
    people,
    listId,
    tokens,
    repeatIgnored: repeating.ignored,
    severalDays: days.severalDays,
  };
}

const nextDay = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** A list, by the start of its name: #home, #trip (Trip to Porto). */
function findList(line: Line, lists: { id: string; name: string }[]): string | null {
  let listId: string | null = null;
  const named = lists.map((list) => ({ id: list.id, key: foldText(list.name).replace(/[^\p{L}\p{N}]/gu, "") }));
  line.find("list", /(?<![\p{L}\p{N}])#([\p{L}\p{N}_-]+)/gu, (m) => {
    const tag = m[1].replace(/[_-]/g, "");
    const list = tag && (named.find((l) => l.key === tag) ?? named.find((l) => l.key.startsWith(tag)));
    if (!list) return false;
    listId = list.id;
    return true;
  });
  return listId;
}

/** The text without the tokens that leave it, its spaces tidied and no comma or dash left hanging at either end. */
function titleWithout(text: string, tokens: QuickAddToken[]): string {
  let title = "",
    at = 0;
  for (const token of tokens) {
    title += text.slice(at, token.start);
    // A name that stays is a word again, without its @.
    title += token.inTitle ? (token.kind === "people" ? token.text.replaceAll("@", "") : token.text) : " ";
    at = token.end;
  }
  title += text.slice(at);
  return title
    .replace(/\(\s*\)/g, "")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/,(?:\s*,)+/g, ",")
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:–-]+|[\s,;–-]+$/g, "")
    .trim();
}
