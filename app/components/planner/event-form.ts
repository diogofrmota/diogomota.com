import {
  allDayInstants,
  calendarZone,
  datePlus,
  eventDates,
  localInstants,
  localParts,
  zoneOf,
  type CalendarEvent,
  type EventFields,
  type EventRepeat,
} from "@/lib/calendar";
import { repeatOn, repeatProblem, repeatScopes, weekdayOf, type RepeatScope } from "@/lib/event-repeats";
import type { Group } from "@/lib/group-types";
import { safeLink } from "@/lib/linkify";

// The event form (EventForm.tsx) without its looks: what is in its fields, from
// an event and back to one. They are plain data, so they can be kept as a draft.

/** A new event as quick add read it: what the form starts from (More options). */
export type EventDraft = {
  title: string;
  date: string;
  endDate: string;
  /** Without a time, it is all day. */
  time?: string;
  endTime?: string;
  allDay: boolean;
  who: string[];
  repeat: EventRepeat | null;
};

/** What the form has in it. The dates and times are on the clock of `timeZone`. */
export type FormFields = {
  title: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  /** The second of the two times the clock says it, the night the clocks go back. */
  startAgain: boolean;
  endAgain: boolean;
  timeZone: string;
  repeat: EventRepeat | null;
  who: string[];
  place: string;
  link: string;
  notes: string;
  /** Of a repeating event, which of its dates are changed. */
  scope: RepeatScope;
};

const isText = (value: unknown): value is string => typeof value === "string";
const isDay = (value: unknown) => isText(value) && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isTime = (value: unknown) => isText(value) && /^\d{2}:\d{2}$/.test(value);
const isWeekday = (value: unknown) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 6;
function isRepeat(value: unknown): value is EventRepeat {
  const rule = value as EventRepeat | null;
  return (
    !!rule &&
    Number.isInteger(rule.every) &&
    ["day", "week", "month", "year"].includes(rule.unit) &&
    Array.isArray(rule.weekdays) &&
    rule.weekdays.every(isWeekday) &&
    (rule.monthDay === null || Number.isInteger(rule.monthDay)) &&
    (rule.until === null || isDay(rule.until))
  );
}
/** Whether a draft kept in the browser is one of this form's (lib/form-draft.ts). */
export function isFormFields(value: unknown): value is FormFields {
  const fields = value as FormFields | null | undefined;
  return (
    !!fields &&
    [fields.title, fields.timeZone, fields.place, fields.link, fields.notes].every(isText) &&
    [fields.startDate, fields.endDate].every(isDay) &&
    [fields.startTime, fields.endTime].every(isTime) &&
    [fields.allDay, fields.startAgain, fields.endAgain].every((each) => typeof each === "boolean") &&
    (fields.repeat === null || isRepeat(fields.repeat)) &&
    Array.isArray(fields.who) &&
    fields.who.every(isText) &&
    repeatScopes.includes(fields.scope)
  );
}

// Its parts, for two people changing one event: when it is is one, however many fields it has.
const partFields = {
  title: ["title"],
  when: ["allDay", "startDate", "startTime", "endDate", "endTime", "startAgain", "endAgain", "timeZone"],
  who: ["who"],
  repeat: ["repeat"],
  place: ["place"],
  link: ["link"],
  notes: ["notes"],
} as const satisfies Record<string, readonly (keyof FormFields)[]>;
export type FormPart = keyof typeof partFields;
export const partOf = (fields: FormFields, part: FormPart): Partial<FormFields> =>
  Object.fromEntries(partFields[part].map((name) => [name, fields[name]]));
const inOrder = (fields: FormFields) => ({ ...fields, who: [...fields.who].sort() });
export const samePart = (a: FormFields, b: FormFields, part: FormPart) =>
  JSON.stringify(partOf(inOrder(a), part)) === JSON.stringify(partOf(inOrder(b), part));
/** The parts typed in that someone else has changed too since, to something else (`now`). */
export const changedBoth = ({ fields, base }: { fields: FormFields; base: FormFields }, now: FormFields): FormPart[] =>
  (Object.keys(partFields) as FormPart[]).filter(
    (part) => !samePart(fields, base, part) && !samePart(base, now, part) && !samePart(fields, now, part),
  );

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
/** So long after a time, that day: 23:59 at most. */
export const later = (time: string, by: number) => clock(Math.min(minutes(time) + by, 23 * 60 + 59));

/** A new event's fields: an hour on `date`, at 09:00 or `time`, for the one adding it. */
export function newFields(date: string, time: string | undefined, userId: string): FormFields {
  const start = time ?? "09:00";
  return {
    title: "",
    allDay: false,
    startDate: date,
    startTime: start,
    endDate: date,
    endTime: later(start, 60),
    startAgain: false,
    endAgain: false,
    timeZone: calendarZone,
    repeat: null,
    who: [userId],
    place: "",
    link: "",
    notes: "",
    scope: "this",
  };
}

/** The fields quick add read, over a new event's. */
export function withDraft(fields: FormFields, draft: EventDraft): FormFields {
  return {
    ...fields,
    title: draft.title,
    allDay: draft.allDay,
    startDate: draft.date,
    endDate: draft.endDate,
    startTime: draft.time ?? "09:00",
    endTime: draft.endTime ?? "10:00",
    who: draft.who,
    repeat: draft.repeat,
  };
}

/**
 * An event's fields. One for the whole group starts with every member chosen; one
 * for someone who left has to be given to someone again.
 */
export function fieldsOf(event: CalendarEvent, { members }: Pick<Group, "members">): FormFields {
  const zone = zoneOf(event);
  const days = eventDates(event);
  const at = (instant: string) => {
    const { date, time } = localParts(instant, zone);
    return { date, time, again: localInstants(date, time, zone).indexOf(instant) === 1 };
  };
  const start = event.allDay ? { date: days.start.date, time: "09:00", again: false } : at(event.startsAt);
  const end = event.allDay ? { date: days.end.date, time: "10:00", again: false } : at(event.endsAt);
  return {
    title: event.title,
    allDay: event.allDay,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    startAgain: start.again,
    endAgain: end.again,
    timeZone: event.timeZone || calendarZone,
    repeat: event.repeat ?? null,
    who: event.isGroup
      ? members.map(({ id }) => id)
      : event.assigneeIds.filter((id) => members.some((member) => member.id === id)),
    place: event.place ?? "",
    link: event.link ?? "",
    notes: event.notes ?? "",
    scope: "this",
  };
}

/** The rule once the date moves: a class on Mondays moved to a Tuesday is on Tuesdays. */
export function movedRepeat(rule: EventRepeat | null, from: string, to: string): EventRepeat | null {
  if (!rule || from === to) return rule;
  const [was, now] = [weekdayOf(from), weekdayOf(to)];
  return repeatOn({ ...rule, weekdays: rule.weekdays.map((day) => (day === was ? now : day)), monthDay: null }, to);
}
/** Another first day: the event stays as long as it was. */
export function movedTo(fields: FormFields, date: string): FormFields {
  const days = Math.round((Date.parse(date) - Date.parse(fields.startDate)) / 86_400_000);
  return {
    ...fields,
    startDate: date,
    endDate: datePlus(fields.endDate, days),
    repeat: movedRepeat(fields.repeat, fields.startDate, date),
  };
}
/** Another start: on one day, the end follows (an end that wasn't after the start moves an hour past it), up to 23:59. */
export function startingAt(fields: FormFields, time: string): FormFields {
  if (fields.startDate !== fields.endDate) return { ...fields, startTime: time };
  const length = minutes(fields.endTime) - minutes(fields.startTime);
  return { ...fields, startTime: time, endTime: later(time, length > 0 ? length : 60) };
}

/** The instants the start can be, and the end: none where the clocks skip it, two the night they go back. */
export function instantsOf(fields: FormFields): { starts: string[]; ends: string[] } {
  if (fields.allDay) return { starts: [], ends: [] };
  return {
    starts: localInstants(fields.startDate, fields.startTime, fields.timeZone),
    ends: localInstants(fields.endDate, fields.endTime, fields.timeZone),
  };
}

/** The event the fields say, or what is wrong with them. */
export function eventOf(fields: FormFields): { event: EventFields } | { error: string } {
  let startsAt: string | undefined, endsAt: string | undefined;
  if (fields.allDay) {
    if (fields.endDate < fields.startDate) return { error: "The end date must be on or after the start date." };
    ({ startsAt, endsAt } = allDayInstants(fields.startDate, fields.endDate) ?? {});
  } else {
    const { starts, ends } = instantsOf(fields);
    startsAt = starts[fields.startAgain ? starts.length - 1 : 0];
    endsAt = ends[fields.endAgain ? ends.length - 1 : 0];
    if (!startsAt || !endsAt)
      return { error: "This local time does not exist because the clocks move forward. Choose another time." };
  }
  if (!startsAt || !endsAt || endsAt <= startsAt) return { error: "End time must be after start time." };
  if (!fields.who.length) return { error: "Choose who it's for: one or more people." };
  if (fields.repeat?.until && fields.repeat.until < fields.startDate)
    return { error: "The last date it repeats must be on or after the start date." };
  const timeZone = fields.allDay || fields.timeZone === calendarZone ? null : fields.timeZone;
  const problem = fields.repeat && repeatProblem({ startsAt, endsAt });
  if (problem) return { error: problem };
  const link = fields.link.trim() ? safeLink(fields.link) : null;
  if (fields.link.trim() && !link)
    return { error: "That link isn't a website's. Paste it whole: it starts with https://." };
  return {
    event: {
      title: fields.title,
      startsAt,
      endsAt,
      allDay: fields.allDay,
      isGroup: false,
      assigneeIds: fields.who,
      place: fields.place.trim(),
      link,
      notes: fields.notes.trim(),
      timeZone,
      repeat: fields.repeat && repeatOn(fields.repeat, fields.startDate),
    },
  };
}
