// The JSON bodies the apps' APIs take, as zod schemas: the API routes check every
// request against them (lib/http.ts, apiRoute), and the browser's code sends the
// types they describe. One definition for both, so they can't drift apart. Each
// message is what the API answers when a field is wrong.

import { z } from "./zod";
import { safeLink } from "./linkify";
import { isZone } from "./time-zones";
import { maxPages, shelves, type SentBook } from "./book-types";
import { calendarColors, calendarZone } from "./calendar";
import {
  activityLevels,
  exerciseKinds,
  fitnessLimits,
  hideableCards,
  liftMeasures,
  runKinds,
  sexes,
} from "./fitness-types";
import { normalizeSourceUrl, normalizeTags, recipeLimits } from "./recipe-types";
import { reminderChoices } from "./notification-types";
import { groupNameMax } from "./group-types";
import { importBatch, recommendNoteMax } from "./social-types";
import { checklistMax, checklistTitleMax, everyMax, repeats } from "./task-types";
import { goalMax } from "./tracker-progress";

const uuidPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** A UUID, in lower case; anything else is refused with `message`. */
const uuidWith = (message: string) =>
  z
    .string({ error: message })
    .regex(uuidPattern, { error: message })
    .transform((id) => id.toLowerCase());

/** An id the client chose, or none (the server picks one). */
export const uuid = uuidWith("Invalid id.");

export const isUuid = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);

/** A calendar date, YYYY-MM-DD, that exists (not 2026-02-31). */
export const isDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^(19|2\d)\d{2}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** A UTC instant as the API writes them: 2026-11-12T18:30:00.000Z. Not in the year 0, which PostgreSQL doesn't have. */
const isInstant = (value: unknown): value is string =>
  typeof value === "string" &&
  /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 19) === value.slice(0, 19);

const title = (max: number, what: string) =>
  z
    .string({ error: `Enter ${what} between 1 and ${max} characters.` })
    .trim()
    .min(1, { error: `Enter ${what} between 1 and ${max} characters.` })
    .max(max, { error: `Enter ${what} between 1 and ${max} characters.` });

/** A whole number from `min` to `max`, with one message for anything else. */
const wholeNumber = (min: number, max: number, message: string) =>
  z.number({ error: message }).int({ error: message }).min(min, { error: message }).max(max, { error: message });

/**
 * Moving a list or a task before another one, or to the end (null); a task to
 * the end of another list of the group with `listId`.
 */
export const moveInput = z.object({
  beforeId: uuidWith("Invalid position.").nullable().default(null),
  listId: uuidWith("List not found.").optional(),
});

// --- Planner: groups ----------------------------------------------------------

/**
 * An invite code as it was typed or pasted, read generously (Postel's law):
 * in any case, with spaces or dashes in it (as it is shown, in two groups of
 * four: "ABCD 2345"), or as the whole invite link. Whether it is a code at all
 * is the schema's to say.
 */
export function inviteCodeOf(text: string): string {
  const fromLink = /\/join\/([^/?#\s]+)/i.exec(text)?.[1] ?? text;
  return fromLink.replace(/[^a-z0-9]/gi, "").toUpperCase();
}

export const joinInput = z.object({
  code: z
    .string({ error: "Invalid invite code. Check the code and try again." })
    .transform(inviteCodeOf)
    .pipe(z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/, { error: "Invalid invite code. Check the code and try again." })),
  /** Bringing along what is in the group they are alone in, which then closes. */
  bring: z.boolean().default(false),
});

const groupNameMessage = `A group's name has up to ${groupNameMax} characters.`;
const groupName = z
  .string({ error: groupNameMessage })
  .transform((name) => name.trim().replace(/\s+/g, " "))
  .pipe(z.string().max(groupNameMax, { error: groupNameMessage }))
  .nullable();
/**
 * A group's name, its spaces tidied; empty or null: none (it is called by its people).
 * `was` is the name it had as it was changed, so what someone else called it meanwhile
 * isn't lost: refused then (409). Without it (an older page), the last one stays.
 */
export const groupInput = z.object({
  name: groupName.default(null).transform((name) => name || null),
  was: z.object({ name: groupName.transform((name) => name || null) }).optional(),
});

/** What the user wants to be told (lib/notification-types.ts). */
export const notificationSettings = z.object({
  reminderMinutes: z
    .number({ error: "Choose when to be reminded." })
    .refine((minutes) => reminderChoices.some((choice) => choice.minutes === minutes), {
      error: "Choose when to be reminded.",
    })
    .nullable(),
  tasks: z.boolean(),
  changes: z.boolean(),
  /** Not sent by a page from before they were there: they stay as they are. */
  episodes: z.boolean().optional(),
  friends: z.boolean().optional(),
  evening: z.boolean().optional(),
  // A page from before sends `streak` too (Trackers' streak, gone since): zod leaves it out.
});
export const seenInput = z.object({
  until: z.string({ error: "Invalid date." }).refine(isInstant, { error: "Invalid date." }),
});
/** A browser's push subscription (PushSubscription.toJSON). */
export const pushDevice = z.object({
  endpoint: z.string().max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

// --- Planner: calendar --------------------------------------------------------

export const instant = z.string().refine(isInstant);

const repeatMessage = "Choose how often it repeats.";
/** How an event repeats (lib/event-repeats.ts): the days it doesn't say are its first date's. */
const eventRepeat = z.object({
  every: wholeNumber(1, 99, "Repeat every 1 to 99 days, weeks, months or years."),
  unit: z.enum(["day", "week", "month", "year"], { error: repeatMessage }),
  weekdays: z
    .array(wholeNumber(0, 6, repeatMessage))
    .max(7)
    .default([]),
  monthDay: wholeNumber(1, 31, repeatMessage).nullable().default(null),
  until: z.string().refine(isDate, { error: "Enter the last day as a date." }).nullable().default(null),
});

/**
 * An event, created or replaced: who it's for is the whole group, or one or
 * more members (assigneeIds), checked against the group by lib/events.ts. What is
 * optional is what a page from an older release doesn't send: it stays as it is.
 */
export const eventInput = z
  .object({
    title: title(200, "a title"),
    startsAt: instant,
    endsAt: instant,
    allDay: z.boolean({ error: "allDay must be true or false." }).default(false),
    isGroup: z.boolean({ error: "Assign the event to current members or the whole group." }),
    assigneeIds: z
      .array(uuid, { error: "Assign the event to current members or the whole group." })
      .max(10)
      .default([]),
    place: z.string().trim().max(200, { error: "The place has up to 200 characters." }).optional(),
    link: z
      .string()
      .trim()
      .max(2000, { error: "That link is too long." })
      .nullable()
      .transform((link) => link || null)
      .refine((link) => !link || !!safeLink(link), { error: "That isn't a link to a site. It starts with https://." })
      .transform((link) => link && safeLink(link))
      // Longer than it was typed, with its accents written as an address has them.
      .refine((link) => !link || link.length <= 2000, { error: "That link is too long." })
      .optional(),
    notes: z.string().trim().max(5000, { error: "The notes have up to 5000 characters." }).optional(),
    timeZone: z
      .string()
      .max(64)
      // By its name: "+01:00" is one to Intl too, but not to calendar files.
      .refine((zone) => /^[a-z]/i.test(zone) && isZone(zone), { error: "Choose a time zone from the list." })
      .nullable()
      .transform((zone) => (zone === calendarZone ? null : zone))
      .optional(),
    repeat: eventRepeat.nullable().optional(),
  })
  .refine((event) => Date.parse(event.endsAt) > Date.parse(event.startsAt), {
    error: "Provide valid UTC times, with the end after the start.",
  })
  .refine((event) => (event.isGroup ? event.assigneeIds.length === 0 : event.assigneeIds.length > 0), {
    error: "Assign the event to current members or the whole group.",
  });

const calendarName = z
  .string({ error: "Give it a name of up to 60 characters." })
  .transform((name) => name.trim().replace(/\s+/g, " "))
  .pipe(z.string().max(60, { error: "Give it a name of up to 60 characters." }));
const calendarColor = z.enum(
  calendarColors.map((color) => color.hex),
  { error: "Choose one of the colors." },
);
const calendarLinkMessage = "Paste the calendar's whole link: it starts with https:// or webcal://.";
/**
 * A calendar to follow by its link: https, which webcal:// and http:// ones are
 * asked for as too. Without a name, its own; without a color, one not used yet.
 */
export const calendarLink = z.object({
  url: z
    .string({ error: calendarLinkMessage })
    .trim()
    .max(2000, { error: "That link is too long." })
    .transform((text) => text.replace(/^(webcals?|http):\/\//i, "https://"))
    .refine((text) => /^https:\/\//i.test(text) && URL.canParse(text), { error: calendarLinkMessage })
    .transform((text) => {
      const url = new URL(text);
      url.hash = "";
      return url.href;
    })
    .refine((url) => url.length <= 2000, { error: "That link is too long." }),
  name: calendarName.nullish().transform((name) => name || null),
  color: calendarColor.nullish().transform((color) => color ?? null),
});
export const calendarChange = z.object({
  name: calendarName.refine((name) => name.length > 0, { error: "Give it a name of up to 60 characters." }),
  color: calendarColor,
});

/** The events between two instants (a calendar's visible period, give or take). */
export const eventRange = z
  .object({ from: instant, to: instant })
  .refine((range) => Date.parse(range.to) > Date.parse(range.from), { error: "The range must end after it starts." })
  .refine((range) => Date.parse(range.to) - Date.parse(range.from) <= 400 * 86_400_000, {
    error: "Ask for at most 400 days at a time.",
  });

/** What to look for in the calendar: every word of it, in an event's title, place or notes. */
export const eventSearch = z
  .string({ error: "Write what to look for." })
  .trim()
  .min(2, { error: "Write at least 2 letters." })
  .max(100, { error: "Look for up to 100 characters." });

/** The agenda's events: the first `limit` that haven't ended by `from` (the start of its first day). */
export const upcomingEvents = z.object({
  from: instant,
  limit: z.coerce
    .number({ error: "Ask for a number of events." })
    .int({ error: "Ask for a whole number of events." })
    .min(1, { error: "Ask for at least one event." })
    .max(500, { error: "Ask for at most 500 events at a time." }),
});

// --- Planner: tasks -----------------------------------------------------------

export const listInput = z.object({ id: uuid.optional(), name: title(80, "a list name") });
/**
 * A list's new name. `was` is the one it had as it was changed, so what someone else
 * called it meanwhile isn't lost: refused then (409). Without it (an older page), the
 * last one stays.
 */
export const listRename = z.object({
  name: title(80, "a list name"),
  was: z.object({ name: title(80, "a list name") }).optional(),
});
export const listRestore = z.object({ beforeId: uuidWith("Invalid position.").nullable().default(null) });

const taskFields = {
  title: title(200, "a task title"),
  notes: z
    .string({ error: "Notes must be at most 10,000 characters." })
    .max(10_000, { error: "Notes must be at most 10,000 characters." }),
  dueDate: z
    .string({ error: "Enter a valid due date, or none." })
    .refine(isDate, { error: "Enter a valid due date, or none." })
    .nullable(),
  assigneeId: z.string({ error: "Assign the task to a current member, or to nobody." }).nullable(),
  assigneeIds: z
    .array(uuid)
    .max(10)
    .transform((ids) => [...new Set(ids)])
    .optional(),
  isComplete: z.boolean({ error: "isComplete must be true or false." }),
  repeat: z.enum(repeats, { error: "Repeat it daily, weekly, monthly or yearly, or not at all." }).nullable(),
  /** More than `repeat` says (lib/task-types.ts, RepeatRule). */
  repeatRule: z
    .object(
      { every: z.number().int().min(1).max(everyMax), weekdays: z.array(z.number().int().min(0).max(6)).max(7) },
      { error: `Repeat it every 1 to ${everyMax} days, weeks, months or years.` },
    )
    .nullable()
    .optional(),
};

const checklistItem = z.object({
  id: uuid,
  title: title(checklistTitleMax, "what to do"),
  done: z.boolean({ error: "An item is done or not." }),
});

/** A new task: only its title is needed. */
export const taskCreate = z.object({
  id: uuid.optional(),
  title: taskFields.title,
  notes: taskFields.notes.default(""),
  dueDate: taskFields.dueDate.default(null),
  assigneeId: taskFields.assigneeId.default(null),
  assigneeIds: taskFields.assigneeIds,
  isComplete: taskFields.isComplete.default(false),
  repeat: taskFields.repeat.default(null),
  repeatRule: taskFields.repeatRule,
  /** Only one put back from its page has some. */
  checklist: z.array(checklistItem).max(checklistMax).optional(),
  /** Before the list's other tasks; at its end without it, as an older release's and a recipe's ingredients go. */
  top: z.boolean().optional(),
});

/**
 * A change to a task: any of its fields. `was` is what those fields were as it was
 * made, so what someone else changed meanwhile isn't lost: refused then (409), for
 * the form to show both. Without it (an older page, a tick), the last one stays.
 */
export const taskPatch = z
  .object({
    ...taskFields,
    expectedDueDate: taskFields.dueDate,
    tickedAt: z.string().refine(isInstant, { error: "Say when it was ticked off." }),
    movedFrom: taskFields.dueDate,
    /** What changes in its checklist (lib/task-types.ts, applyChecklist). */
    checklistChange: z
      .array(checklistItem.partial({ title: true, done: true }).extend({ deleted: z.boolean().optional() }))
      .max(checklistMax),
    was: z.object(taskFields).partial(),
  })
  .partial();

// --- Shows -------------------------------------------------------------------

const mediaTypeSchema = z.enum(["tv", "movie"], { error: "Choose TV shows or movies." });

/** A TMDB id: a positive whole number that fits the database's integer. */
const tmdbId = wholeNumber(1, 2 ** 31 - 1, "Title not found.");

export const libraryAdd = z.object({
  type: mediaTypeSchema,
  tmdbId,
  status: z.enum(["planned", "watching", "completed"], { error: "Add it as Watching, Planned or Completed." }),
});

const thumb = z.union([z.literal(1), z.literal(-1)], { error: "Choose a thumbs up or down, or neither." }).nullable();
const hiddenFromFriends = z.boolean({ error: "Hide it from friends or not." });

const watchedDay = z.string({ error: "Choose a day." }).refine(isDate, { error: "Choose a day." });

/**
 * A change to a library entry. Unknown fields (a rating, from before ratings
 * went) are ignored; progress is checked against the show's seasons by lib/shows.ts.
 */
export const libraryPatch = z.object({
  status: z
    .enum(["watching", "planned", "completed", "stopped"], { error: "Choose Watching, Planned, Completed or Stopped." })
    .optional(),
  /** The day it was finished, for a completed one; null: not known. */
  finishedOn: watchedDay.nullable().optional(),
  /** With a progress: the day that episode was watched. */
  watchedOn: watchedDay.optional(),
  /** With a progress: it is an Undo, back to what it was. */
  undo: z.literal(true).optional(),
  isFavourite: z.boolean({ error: "Mark it as a favourite or not." }).optional(),
  thumb: thumb.optional(),
  hidden: hiddenFromFriends.optional(),
  currentSeason: z.unknown().optional(),
  currentEpisode: z.unknown().optional(),
});

// Checked in sendFriendRequest (lib/friends.ts), which says "Enter a username." for none.
export const friendRequest = z.object({ username: z.unknown().optional() });

/** Blocking someone, by their exact username. */
export const blockInput = friendRequest;

const recommendTo = {
  friendIds: z
    .array(uuidWith("Choose a friend."), { error: "Choose who to send it to." })
    .min(1, { error: "Choose who to send it to." })
    .max(50, { error: "Send it to at most 50 friends at a time." })
    .transform((ids) => [...new Set(ids)]),
  note: z
    .string({ error: `A note has up to ${recommendNoteMax} characters.` })
    .transform((text) => text.trim().replace(/\s+/g, " "))
    .pipe(z.string().max(recommendNoteMax, { error: `A note has up to ${recommendNoteMax} characters.` }))
    .nullable()
    .default(null)
    .transform((text) => text || null),
};

/** Recommending a movie, a TV show or a book of Open Library to some friends. */
export const recommendInput = z.discriminatedUnion("type", [
  z.object({ ...recommendTo, type: mediaTypeSchema, tmdbId }),
  z.object({
    ...recommendTo,
    type: z.literal("book"),
    catalogId: z.string().regex(/^OL\d{1,20}W$/),
    title: z.string().trim().min(1).max(300),
    author: z.string().trim().max(500).default(""),
    coverId: z.number().int().positive().max(2147483647).nullable().default(null),
  }),
]);

/** Discover showed the recommendations of TV shows, movies or books the user was sent. */
export const recommendationsSeenInput = z.object({
  type: z.enum(["tv", "movie", "book"], { error: "Choose TV shows, movies or books." }),
});

const importDate = z.string().refine(isDate).nullable().default(null);
/** Titles of an imported file, to look up on TMDB. */
export const importLookup = z.object({
  titles: z
    .array(
      z.object({
        type: mediaTypeSchema,
        title: z.string().trim().min(1).max(300),
        year: z.number().int().min(1800).max(2200).nullable().default(null),
      }),
    )
    .min(1)
    .max(importBatch),
});
/** The ones to add, with what the file says of each. */
export const importSave = z.object({
  titles: z
    .array(
      z.object({
        type: mediaTypeSchema,
        tmdbId,
        status: z.enum(["planned", "watching", "completed"]),
        /** The last episode watched, for a TV show. */
        season: z.number().int().min(1).max(1000).nullable().default(null),
        episode: z.number().int().min(1).max(10_000).nullable().default(null),
        /** The day it was finished, and the day it was added there. */
        finishedOn: importDate,
        addedOn: importDate,
        thumb: thumb.default(null),
        isFavourite: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(importBatch),
});

// --- Books, as friends see them -----------------------------------------------

/** The user's thumb on a book, and whether friends see it. */
export const bookForFriends = z
  .object({ thumb, hidden: hiddenFromFriends })
  .partial()
  .refine((change) => change.thumb !== undefined || change.hidden !== undefined, { error: "Nothing to change." });

// --- Books ------------------------------------------------------------------

/** A book, added or saved. */
export const bookInput = z
  .object({
    catalogId: z
      .string()
      .regex(/^OL\d+W$/)
      .nullable()
      .default(null),
    title: z.string().trim().min(1, "Enter a title.").max(300),
    author: z.string().trim().max(500).default(""),
    coverId: z.number().int().positive().max(2147483647).nullable().default(null),
    totalPages: z.number().int().min(1).max(maxPages).nullable().default(null),
    pagesRead: z.number().int().min(0).max(maxPages).default(0),
    // Left out by a page or a change from before they were there: they stay as they are (lib/books.ts).
    percentRead: z.number().int().min(0).max(100).nullable().optional(),
    shelf: z.enum(shelves).default("want-to-read"),
    finishedOn: z.string().refine(isDate, { error: "Enter a valid finish date, or none." }).nullable().optional(),
    // The day it was changed, which is when its pages were read (lib/trackers.ts): today without it.
    readOn: z.string().refine(isDate, { error: "Choose a day." }).optional(),
  })
  .superRefine((book, ctx) => {
    if (book.totalPages !== null && book.pagesRead > book.totalPages)
      ctx.addIssue({ code: "custom", path: ["pagesRead"], message: "Pages read cannot exceed the book's page count." });
  }) satisfies z.ZodType<SentBook>;
/** A new one: with the id it was given in the browser, so one sent twice is there once. */
export const bookCreate = bookInput.and(z.object({ id: uuid.optional() }));

// --- Trackers: goals, recaps and cheers -----------------------------------------

const goal = wholeNumber(1, goalMax, `Enter a goal from 1 to ${goalMax}, or none.`).nullable().optional();
/** A change to a year's goals: any of them; null for no goal. Which years, lib/trackers.ts says. */
export const trackerGoals = z.object({
  year: wholeNumber(2000, 2999, "Choose a year."),
  movies: goal,
  shows: goal,
  books: goal,
});

/** The year or the month to look back on: "2026" or "2026-12". */
export const recapPeriod = z
  .string({ error: "Choose a year or a month." })
  .regex(/^2\d{3}(-(0[1-9]|1[0-2]))?$/, { error: "Choose a year or a month." });

/** Cheering a friend for what they finished, by the lines of the activity that say so; or taking it back. */
export const cheerInput = z.object({
  ids: z.array(uuid, { error: "Choose what to cheer." }).min(1).max(200),
  on: z.boolean({ error: "Cheer it or not." }),
});

// --- Recipes -----------------------------------------------------------------

/** Lines of a recipe (ingredients, steps): each trimmed, empty ones left out. */
const recipeLines = (maxLines: number, maxLength: number, what: string, whats: string) =>
  z
    .array(z.string({ error: `Send the ${whats} as lines of text.` }), { error: `Send the ${whats} as lines of text.` })
    .transform((lines) => lines.map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean))
    .pipe(
      z
        .array(
          z.string().max(maxLength, { error: `Keep each ${what} to ${maxLength.toLocaleString("en")} characters.` }),
        )
        .max(maxLines, { error: `A recipe can have up to ${maxLines} ${whats}.` }),
    );

const recipeFields = {
  title: title(recipeLimits.title, "a title"),
  servings: wholeNumber(1, recipeLimits.servings, `Enter how many it serves, from 1 to ${recipeLimits.servings}.`),
  ingredients: recipeLines(recipeLimits.ingredients, recipeLimits.ingredient, "ingredient", "ingredients"),
  steps: recipeLines(recipeLimits.steps, recipeLimits.step, "step", "steps"),
  notes: z
    .string({ error: "Notes must be at most 10,000 characters." })
    .max(recipeLimits.notes, { error: "Notes must be at most 10,000 characters." }),
  // Read generously: without https:// is fine (lib/recipe-types.ts, normalizeSourceUrl).
  sourceUrl: z
    .string({ error: "Enter a link to where the recipe is from, or none." })
    .max(recipeLimits.sourceUrl, { error: "That link is too long." })
    .nullable()
    .transform((url) => (url === null ? null : normalizeSourceUrl(url)))
    .refine((url) => url !== undefined, { error: "Enter a web link, like https://example.com/recipe, or none." }),
  tags: z
    .array(z.string({ error: "Send the tags as text." }), { error: "Send the tags as text." })
    .transform(normalizeTags)
    .pipe(
      z
        .array(z.string().max(recipeLimits.tag, { error: `Keep each tag to ${recipeLimits.tag} characters.` }))
        .max(recipeLimits.tags, { error: `A recipe can have up to ${recipeLimits.tags} tags.` }),
    ),
};

/** A new recipe: its title and how many it serves (never guessed: its amounts are scaled by it). */
export const recipeCreate = z.object({
  id: uuid.optional(),
  title: recipeFields.title,
  servings: recipeFields.servings,
  ingredients: recipeFields.ingredients.default([]),
  steps: recipeFields.steps.default([]),
  notes: recipeFields.notes.default(""),
  sourceUrl: recipeFields.sourceUrl.default(null),
  tags: recipeFields.tags.default([]),
});

/**
 * A change to a recipe: any of its fields. `was` is what they were as it was made, so
 * what someone else changed meanwhile isn't lost (lib/recipe-merge.ts).
 */
export const recipePatch = z.object({ ...recipeFields, was: z.object(recipeFields).partial() }).partial();
/** The page to read a recipe from. */
export const recipeImport = z.object({
  url: z
    .string({ error: "Enter a link to a recipe." })
    .max(recipeLimits.sourceUrl, { error: "That link is too long." })
    .transform((url) => normalizeSourceUrl(url))
    .refine((url) => typeof url === "string", { error: "Enter a link to a recipe, like https://example.com/recipe." }),
});

// --- Fitness -------------------------------------------------------------------

const fitnessDate = z
  .string({ error: "Enter a date as dd/mm/yyyy." })
  .refine(isDate, { error: "Enter a date as dd/mm/yyyy." });
const fitnessNotes = z
  .string({ error: "Notes must be at most 2,000 characters." })
  .max(fitnessLimits.notes, { error: "Notes must be at most 2,000 characters." });
const exerciseName = title(fitnessLimits.name, "an exercise's name");
const exerciseKind = z.enum(exerciseKinds, { error: "Choose how the exercise is counted." });
const setSeconds = (min: number) => wholeNumber(min, fitnessLimits.setSeconds, "Enter a time up to 10 hours.");

const routineExercise = z.object({
  name: exerciseName,
  sets: wholeNumber(1, fitnessLimits.targetSets, `Enter from 1 to ${fitnessLimits.targetSets} sets.`),
  reps: wholeNumber(1, fitnessLimits.targetReps, `Enter from 1 to ${fitnessLimits.targetReps} reps.`),
  kind: exerciseKind.optional(),
  seconds: setSeconds(1).optional(),
});

const routineFields = {
  name: title(fitnessLimits.name, "a name"),
  exercises: z
    .array(routineExercise, { error: "Send the routine's exercises." })
    .min(1, { error: "Add at least one exercise." })
    .max(fitnessLimits.exercises, { error: `A routine can have up to ${fitnessLimits.exercises} exercises.` }),
  notes: fitnessNotes,
};

/** A new routine: its name and exercises. */
export const routineCreate = z.object({
  id: uuid.optional(),
  name: routineFields.name,
  exercises: routineFields.exercises,
  notes: routineFields.notes.default(""),
});

/** A change to a routine: any of its fields. */
export const routinePatch = z.object(routineFields).partial();

const workoutSet = z.object({
  reps: wholeNumber(0, fitnessLimits.reps, `Enter from 0 to ${fitnessLimits.reps} reps.`).nullable(),
  weightKg: z
    .number({ error: `Enter a weight from 0 to ${fitnessLimits.weightKg} kg.` })
    .min(0, { error: `Enter a weight from 0 to ${fitnessLimits.weightKg} kg.` })
    .max(fitnessLimits.weightKg, { error: `Enter a weight from 0 to ${fitnessLimits.weightKg} kg.` })
    .transform((kg) => Math.round(kg * 100) / 100)
    .nullable(),
  seconds: setSeconds(0).nullable().optional(),
  done: z.boolean({ error: "Mark the set done or not." }),
});

const workoutExercise = z.object({
  id: uuid,
  name: exerciseName,
  sets: z
    .array(workoutSet, { error: "Send the exercise's sets." })
    .max(fitnessLimits.sets, { error: `An exercise can have up to ${fitnessLimits.sets} sets.` }),
  kind: exerciseKind.optional(),
});

/** A change to an exercise wherever it is written: its name, and how it is counted. */
export const exerciseChange = z.object({ from: exerciseName, to: exerciseName, kind: exerciseKind.optional() });

const workoutFields = {
  date: fitnessDate,
  name: title(fitnessLimits.name, "a name"),
  exercises: z
    .array(workoutExercise, { error: "Send the workout's exercises." })
    .max(fitnessLimits.exercises, { error: `A workout can have up to ${fitnessLimits.exercises} exercises.` }),
  notes: fitnessNotes,
  durationS: wholeNumber(1, fitnessLimits.workoutMaxS, "Enter a time up to 24 hours.").nullable(),
};

/** A new workout: its day and name; from a routine (routineId), with exercises, or empty. */
export const workoutCreate = z.object({
  id: uuid.optional(),
  date: workoutFields.date,
  name: workoutFields.name,
  routineId: uuid.nullable().default(null),
  exercises: workoutFields.exercises.default([]),
  notes: workoutFields.notes.default(""),
  durationS: workoutFields.durationS.default(null),
});

/** A change to a workout: its day, name, exercises (all of them, with their sets), notes or how long it took. */
export const workoutPatch = z.object(workoutFields).partial();

const goalPace = wholeNumber(fitnessLimits.paceMinS, fitnessLimits.paceMaxS, "Enter a pace from 2:00 to 30:00 a km.");

const runFields = {
  date: fitnessDate,
  distanceM: wholeNumber(
    fitnessLimits.distanceMinM,
    fitnessLimits.distanceMaxM,
    `Enter a distance from 0.01 to ${fitnessLimits.distanceMaxM / 1000} km.`,
  ),
  durationS: wholeNumber(1, fitnessLimits.durationMaxS, "Enter a time from 1 second to 99:59:59."),
  notes: fitnessNotes,
  kind: z.enum(runKinds, { error: "Choose training, a casual race or an official race." }),
  // Only a race has one.
  name: z
    .string({ error: "Enter the race's name." })
    .trim()
    .max(fitnessLimits.name, { error: `The name must be at most ${fitnessLimits.name} characters.` }),
  goalPaceS: goalPace.nullable(),
  raceId: uuid.nullable(),
};

/** A new run: its day, distance (metres) and time (seconds); training unless it says it was a race. */
export const runCreate = z.object({
  id: uuid.optional(),
  date: runFields.date,
  distanceM: runFields.distanceM,
  durationS: runFields.durationS,
  notes: runFields.notes.default(""),
  kind: runFields.kind.default("training"),
  name: runFields.name.default(""),
  goalPaceS: runFields.goalPaceS.default(null),
  raceId: runFields.raceId.default(null),
});

export const runPatch = z.object(runFields).partial();

const raceFields = {
  date: fitnessDate,
  name: title(fitnessLimits.name, "a name"),
  kind: z.enum(["casual", "official"], { error: "Choose a casual or an official race." }),
  distanceM: runFields.distanceM,
  goalS: runFields.durationS.nullable(),
  notes: fitnessNotes,
};

/** A race to run: its day, name, kind and distance, and the time to aim for. */
export const raceCreate = z.object({
  id: uuid.optional(),
  ...raceFields,
  goalS: raceFields.goalS.default(null),
  notes: raceFields.notes.default(""),
});

export const racePatch = z.object(raceFields).partial();

const liftGoalFields = {
  exercise: exerciseName,
  measure: z.enum(liftMeasures, { error: "Choose what the goal counts." }),
  target: z
    .number({ error: "Enter what to aim for." })
    .positive({ error: "Enter what to aim for." })
    .max(fitnessLimits.setSeconds, { error: "That is more than a goal can be." })
    .transform((target) => Math.round(target * 100) / 100)
    .refine((target) => target > 0, { error: "Enter what to aim for." }),
  reps: wholeNumber(1, fitnessLimits.reps, `Enter from 1 to ${fitnessLimits.reps} reps.`),
  byDate: fitnessDate.nullable(),
};

/** A goal for an exercise: a weight for some reps, a number of reps, or a time. */
export const liftGoalCreate = z.object({
  id: uuid.optional(),
  ...liftGoalFields,
  reps: liftGoalFields.reps.default(1),
  byDate: liftGoalFields.byDate.default(null),
});

export const liftGoalPatch = z.object(liftGoalFields).partial();

/** A new supplement: its name. (A dose, which older versions sent, is left out.) */
export const supplementCreate = z.object({
  id: uuid.optional(),
  name: title(fitnessLimits.supplementName, "a name"),
});

const mealFields = {
  title: title(fitnessLimits.mealTitle, "what you ate"),
  kcal: wholeNumber(
    0,
    fitnessLimits.mealKcal,
    `Enter from 0 to ${fitnessLimits.mealKcal.toLocaleString("en")} kcal, as a whole number.`,
  ),
};

/** A new meal: its day, what it was and its kcal. */
export const mealCreate = z.object({ id: uuid.optional(), date: fitnessDate, ...mealFields });

/** A change to a meal: what it was, its kcal, or both. */
export const mealPatch = z.object(mealFields).partial();

/** What the daily maintenance is worked out from; null for none any more. */
export const maintenanceInput = z.object({
  maintenance: z
    .object(
      {
        sex: z.enum(sexes, { error: "Choose male or female." }),
        // An adult's: the formula isn't for anyone younger.
        birthYear: wholeNumber(fitnessLimits.birthYearMin, 2999, "Enter the year you were born.").refine(
          (year) => new Date().getUTCFullYear() - year >= fitnessLimits.adultAge,
          { error: `The calculator is for adults, from ${fitnessLimits.adultAge}.` },
        ),
        heightCm: wholeNumber(
          fitnessLimits.heightMinCm,
          fitnessLimits.heightMaxCm,
          `Enter a height from ${fitnessLimits.heightMinCm} to ${fitnessLimits.heightMaxCm} cm.`,
        ),
        activity: z.enum(activityLevels, { error: "Choose how active you are." }),
      },
      { error: "Fill in the calculator." },
    )
    .nullable(),
});

/**
 * A change to a day of the log: any of its fields; null clears the steps or the weight.
 */
export const dayPatch = z.object({
  steps: wholeNumber(0, fitnessLimits.steps, `Enter from 0 to ${fitnessLimits.steps.toLocaleString("en")} steps.`)
    .nullable()
    .optional(),
  waterMl: wholeNumber(
    0,
    fitnessLimits.waterMl,
    `Enter from 0 to ${fitnessLimits.waterMl.toLocaleString("en")} ml of water.`,
  ).optional(),
  weightKg: z
    .number({ error: `Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg.` })
    .min(fitnessLimits.bodyWeightMin, {
      error: `Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg.`,
    })
    .max(fitnessLimits.bodyWeightMax, {
      error: `Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg.`,
    })
    .transform((kg) => Math.round(kg * 10) / 10)
    .nullable()
    .optional(),
  taken: z
    .array(uuid, { error: "Send the supplements taken." })
    .max(fitnessLimits.supplements, { error: "Too many supplements." })
    .transform((ids) => [...new Set(ids)])
    .optional(),
});

/** Whether body weight and supplements may be kept. */
export const healthConsentPatch = z.object({
  allowed: z.boolean({ error: "Say whether they may be kept." }),
});

const clockTime = z
  .string({ error: "Enter a time as hh:mm." })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: "Enter a time as hh:mm." });

/** A change to how Fitness is set up: the cards hidden, the rest timer, the days to train and what to be told. */
export const fitnessSettingsPatch = z
  .object({
    hiddenCards: z
      .array(z.enum(hideableCards), { error: "Choose the cards to hide." })
      .transform((cards) => [...new Set(cards)]),
    restSeconds: wholeNumber(0, fitnessLimits.restSeconds, "Enter a rest of up to an hour."),
    restSound: z.boolean({ error: "Turn the sound on or off." }),
    eveningAt: clockTime.nullable(),
    trainDays: z
      .array(wholeNumber(0, 6, "Choose the days to train."), { error: "Choose the days to train." })
      .transform((days) => [...new Set(days)].sort()),
    trainAt: clockTime.nullable(),
    recap: z.boolean({ error: "Turn the week's summary on or off." }),
  })
  .partial();

const bodyWeightGoal = z
  .number({ error: `Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg.` })
  .min(fitnessLimits.bodyWeightMin, {
    error: `Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg.`,
  })
  .max(fitnessLimits.bodyWeightMax, {
    error: `Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg.`,
  })
  .transform((kg) => Math.round(kg * 10) / 10);

/** A change to the goals: any of them; null for no goal, where there can be none. */
export const goalsPatch = z.object({
  waterMl: wholeNumber(
    fitnessLimits.waterGoalMin,
    fitnessLimits.waterGoalMax,
    `Enter a water goal from ${fitnessLimits.waterGoalMin} to ${fitnessLimits.waterGoalMax.toLocaleString("en")} ml.`,
  ).optional(),
  steps: wholeNumber(
    fitnessLimits.stepsGoalMin,
    fitnessLimits.stepsGoalMax,
    `Enter a steps goal from ${fitnessLimits.stepsGoalMin} to ${fitnessLimits.stepsGoalMax.toLocaleString("en")}.`,
  ).optional(),
  weightKg: bodyWeightGoal.nullable().optional(),
  weightStartKg: bodyWeightGoal.nullable().optional(),
  workoutsWeek: wholeNumber(
    1,
    fitnessLimits.workoutsWeekMax,
    `Enter from 1 to ${fitnessLimits.workoutsWeekMax} workouts a week.`,
  ).optional(),
  runWeekM: wholeNumber(
    fitnessLimits.runWeekMinM,
    fitnessLimits.runWeekMaxM,
    `Enter from ${fitnessLimits.runWeekMinM / 1000} to ${fitnessLimits.runWeekMaxM / 1000} km a week.`,
  )
    .nullable()
    .optional(),
  runPaceS: goalPace.nullable().optional(),
});
