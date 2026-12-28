import "server-only";
import { calendarZone, localParts } from "./calendar";
import { query } from "./db";
import { memberName, type Named } from "./names";
import { evening, type PushMessage } from "./notification-types";
import { sendPush } from "./push";
import { titleKey, type MediaType } from "./show-types";
import { instantIn } from "./time-zones";
import { count, streakOf } from "./tracker-progress";
import { readDays } from "./trackers";

// What Trackers tells people's devices besides new episodes (lib/episode-alerts.ts): what
// friends do for them, within a minute or two of it, and in the evening that a streak would
// end with the day, for whoever asked for that. lib/reminders.ts looks every minute. Each is
// told once: taking it (told_at) and sending it are one, whether or not its person wants to
// be told or has a device, so turning them on later doesn't send what is past.

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
/** For how long a device that is off gets it once it is on, in seconds. */
const ttl = 24 * 3600;
/** A cheer waits this long, in case it was a stray tap. */
const cheerWait = "1 minute";
/** What is older than this isn't news: something went wrong for a while. */
const newsFor = "1 day";

type From = Named & { fromId: string };
type Subject = {
  /** A title's; null for a book. */
  type: MediaType | null;
  tmdbId: number | null;
  title: string;
  catalogId: string | null;
};

/** The columns of a Subject, from `shows s` and what a book's row is called. */
const subjectColumns = (book: string, title = "title") =>
  `s.type, s.tmdb_id AS "tmdbId", coalesce(s.title, ${book}.${title}) AS title, ${book}.catalog_id AS "catalogId"`;

/** Where a title or a book opens. */
const pageOf = ({ type, tmdbId, catalogId }: Subject) =>
  type && tmdbId !== null
    ? `${type === "movie" ? "/movies" : "/shows"}?${new URLSearchParams({ p: `title:${titleKey({ type, tmdbId })}` })}`
    : catalogId
      ? `/books?${new URLSearchParams({ p: `work:${catalogId}` })}`
      : "/books";
const keyOf = ({ type, tmdbId, catalogId, title }: Subject) =>
  type && tmdbId !== null ? titleKey({ type, tmdbId }) : (catalogId ?? title);

/** "Severance", "Severance and Dune", "Severance, Dune and 3 more". */
const titlesOf = (subjects: readonly Subject[]) => {
  const names = [...new Set(subjects.map((subject) => subject.title))];
  return names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : list.format(names);
};

/** Tells each person who wants to know, once for everything with the same `keys`. */
async function tellEach<Row extends { userId: string; wanted: boolean }>(
  rows: readonly Row[],
  keys: (row: Row) => string,
  message: (rows: Row[]) => PushMessage,
) {
  for (const group of Map.groupBy(rows, (row) => `${row.userId} ${keys(row)}`).values())
    if (group[0].wanted) await sendPush(group[0].userId, message(group), { ttl });
}

/** Friend requests, to whoever is asked; and that they were accepted, to whoever asked. */
async function tellRequests() {
  const { rows } = await query<From & { userId: string; wanted: boolean; accepted: boolean }>(
    `WITH told AS (UPDATE friendships SET told_at = now() WHERE told_at IS NULL RETURNING user_id, friend_id, status)
     SELECT me.id AS "userId", me.notify_friends AS wanted, status = 'accepted' AS accepted,
       u.id AS "fromId", u.username, u.name
     FROM told JOIN users me ON me.id = CASE WHEN status = 'accepted' THEN told.user_id ELSE told.friend_id END
       JOIN users u ON u.id = CASE WHEN status = 'accepted' THEN told.friend_id ELSE told.user_id END`,
  );
  await tellEach(
    rows,
    (row) => row.fromId,
    ([row]) =>
      row.accepted
        ? {
            title: `${memberName(row)} is now your friend`,
            body: "See what they’re watching and reading.",
            url: `/shows/profile/${row.fromId}`,
            tag: `friend:${row.fromId}`,
          }
        : {
            title: `${memberName(row)} wants to be your friend`,
            body: "Accept in Trackers to see what the other watches and reads.",
            url: "/shows/profile",
            tag: `friend:${row.fromId}`,
          },
  );
}

/** What friends recommended, but for what is in their library already. */
async function tellRecommendations() {
  const { rows } = await query<From & Subject & { userId: string; wanted: boolean; note: string | null }>(
    `WITH told AS (UPDATE recommendations SET told_at = now() WHERE told_at IS NULL RETURNING *)
     SELECT me.id AS "userId", me.notify_friends AS wanted, u.id AS "fromId", u.username, u.name, told.note,
       ${subjectColumns("told", "book_title")}
     FROM told JOIN users me ON me.id = told.to_user JOIN users u ON u.id = told.from_user
       LEFT JOIN shows s ON s.id = told.show_id
     WHERE told.created_at > now() - interval '${newsFor}'
       AND NOT EXISTS (SELECT 1 FROM user_shows us WHERE us.user_id = told.to_user AND us.show_id = told.show_id)
       AND NOT EXISTS (SELECT 1 FROM books b WHERE b.user_id = told.to_user AND b.catalog_id = told.catalog_id)
     ORDER BY told.created_at`,
  );
  await tellEach(
    rows,
    (row) => row.fromId,
    (sent) => ({
      title: `${memberName(sent[0])} recommends ${titlesOf(sent)}`,
      body: sent.length === 1 && sent[0].note ? `“${sent[0].note}”` : "It’s in Discover, for when you want it.",
      url: pageOf(sent[0]),
      tag: `recommended:${sent[0].fromId}:${keyOf(sent[0])}`,
    }),
  );
}

/** Cheers, all of those of a minute together: "Ana and Rita cheered you", for finishing Severance. */
async function tellCheers() {
  const { rows } = await query<From & Subject & { userId: string; wanted: boolean }>(
    `WITH told AS (UPDATE cheers SET told_at = now()
       WHERE told_at IS NULL AND created_at <= now() - interval '${cheerWait}' RETURNING *)
     SELECT me.id AS "userId", me.notify_friends AND told.seen_at IS NULL AS wanted, u.id AS "fromId",
       u.username, u.name, ${subjectColumns("b")}
     FROM told JOIN users me ON me.id = told.to_user JOIN users u ON u.id = told.from_user
       LEFT JOIN shows s ON s.id = told.show_id LEFT JOIN books b ON b.id = told.book_id
     WHERE told.created_at > now() - interval '${newsFor}' ORDER BY told.created_at`,
  );
  await tellEach(
    rows,
    () => "",
    (cheers) => ({
      title: `${list.format(new Set(cheers.map(memberName)))} cheered you`,
      body: `For finishing ${titlesOf(cheers)}.`,
      url: "/shows/profile",
      tag: `cheers:${cheers[0].fromId}`,
    }),
  );
}

/** That a friend finished what someone recommended to them, as the activity says it (nothing they hide). */
async function tellLanded() {
  const { rows } = await query<From & Subject & { userId: string; wanted: boolean }>(
    `WITH landed AS (
       SELECT r.id FROM recommendations r JOIN activity a ON a.user_id = r.to_user AND a.created_at > r.created_at
         LEFT JOIN books b ON b.id = a.book_id
       WHERE r.finished_told_at IS NULL AND a.created_at > now() - interval '${newsFor}'
         -- Not one ticked by mistake, whose Undo is still there.
         AND a.created_at <= now() - interval '${cheerWait}'
         AND ((a.kind = 'completed' AND a.show_id = r.show_id)
           OR (a.kind = 'book-finished' AND b.catalog_id = r.catalog_id AND NOT b.hidden))
         AND EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'accepted'
           AND ((f.user_id = r.from_user AND f.friend_id = r.to_user) OR (f.user_id = r.to_user AND f.friend_id = r.from_user)))),
     told AS (UPDATE recommendations SET finished_told_at = now()
       WHERE finished_told_at IS NULL AND id IN (SELECT id FROM landed) RETURNING *)
     SELECT me.id AS "userId", me.notify_friends AS wanted, u.id AS "fromId", u.username, u.name,
       ${subjectColumns("told", "book_title")}
     FROM told JOIN users me ON me.id = told.from_user JOIN users u ON u.id = told.to_user
       LEFT JOIN shows s ON s.id = told.show_id ORDER BY told.created_at`,
  );
  await tellEach(
    rows,
    (row) => row.fromId,
    (landed) => ({
      title: `${memberName(landed[0])} finished ${titlesOf(landed)}`,
      body: "You recommended it. Ask them how it was.",
      url: `/shows/profile/${landed[0].fromId}`,
      tag: `landed:${landed[0].fromId}:${keyOf(landed[0])}`,
    }),
  );
}

/** Tells people what friends did for them since the last look. */
export async function sendSocialAlerts(): Promise<void> {
  await tellRequests();
  await tellRecommendations();
  await tellCheers();
  await tellLanded();
}

/** The shortest streak worth an evening's word. */
const worthKeeping = 3;

/**
 * In the evening, when it is after `from` and by `now`: tells whoever asked for it that their
 * streak would end with the day. Not when today counts already, or can be the week's day off.
 */
export async function sendStreaks(from: Date, now: Date): Promise<void> {
  const day = localParts(now).date;
  const at = instantIn(calendarZone, Date.parse(`${day}T${evening}:00Z`));
  if (at <= from.getTime() || at > now.getTime()) return;
  const { rows } = await query<{ id: string; reads: boolean; watches: boolean }>(
    `SELECT u.id, EXISTS (SELECT 1 FROM books b WHERE b.user_id = u.id AND b.shelf = 'currently-reading') AS reads,
       EXISTS (SELECT 1 FROM user_shows us WHERE us.user_id = u.id AND us.status = 'watching') AS watches
     FROM users u WHERE u.notify_streak AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)`,
  );
  for (const { id, reads, watches } of rows) {
    const { days, endsToday } = streakOf(await readDays(id), day);
    if (!endsToday || days < worthKeeping) continue;
    await sendPush(
      id,
      {
        title: `Your streak is at ${count(days, "day")}`,
        body:
          reads && !watches ? "A few pages tonight keep it going." : "An episode or a few pages tonight keep it going.",
        url: reads && !watches ? "/books" : "/shows",
        tag: "streak",
      },
      // Not once the day is over.
      { ttl: 3 * 3600 },
    );
  }
}
