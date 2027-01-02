import { getSession } from "@/auth";
import { readAvatar } from "@/lib/avatars";
import { query, transaction } from "@/lib/db";
import { listBooks } from "@/lib/books";
import { readPins } from "@/lib/event-pins";
import { listStoredEvents } from "@/lib/events";
import { readFitness } from "@/lib/fitness";
import { readPhotoFile } from "@/lib/recipe-photos";
import { exportRecipes } from "@/lib/recipes";
import { listFollowed } from "@/lib/followed-calendars";
import { readGroupsInTransaction } from "@/lib/groups";
import { exportLimit } from "@/lib/rate-limit";
import { readDeletedLists, readLists } from "@/lib/tasks";
import { zipStream, type ZipFile } from "@/lib/zip";

// GET /api/account/export: everything the site keeps about you, as a zip file
// (Account, Data / Privacy page): data.json, with your account and the devices
// logged in, your Shows library, the days something was watched or read, your goals, friends, blocked people,
// recommendations and cheers, what you did (the
// activity feeds), your groups' calendars, tasks and recipes, which you share with
// their people (and any recipes you kept outside a group), how many tasks you ticked off
// each day, your books with what you read each day, and your fitness log
// (routines, workouts, runs, races, meals, what the kcal calculator was told, supplements, the days logged with their steps,
// and the goals: the day's, the week's, each lift's and the body weight's); your
// profile picture; and the recipes' photos, each named in its recipe. Not what
// would open the account or the calendar to whoever has the file: the password,
// the sessions' tokens, the addresses notifications are sent to, the calendar link and the links of the calendars your
// groups follow.

/** A photo's name in the file: "Grandma's soup" is photos/grandma-s-soup-1a2b3c4d.webp. */
function photoName(title: string, id: string): string {
  const words = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-|-$/g, "");
  return `photos/${words || "recipe"}-${id}.webp`;
}

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ error: "Please log in again." }, { status: 401 });
  const userId = session.user.id;
  if (!exportLimit(userId))
    return Response.json(
      { error: "You downloaded your data a few times already. Wait 15 minutes and try again." },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(exportLimit.retryAfter(userId)) } },
    );

  const pins = new Set(await readPins(userId));
  const [
    account,
    library,
    friends,
    recommendations,
    blocked,
    declined,
    activity,
    [groups, recipes],
    fitness,
    books,
    devices,
    goals,
    readingDays,
    otherDays,
    ticked,
    cheers,
  ] = await Promise.all([
    query(
      `SELECT username, name, email, email_verified AS "emailVerified", theme_preference AS theme,
         created_at AS "createdAt", avatar_updated_at AS "pictureSetAt",
         health_consent_at AS "healthDataAllowedAt", event_reminder_minutes AS "remindMinutesBefore",
         notify_tasks AS "notifiedOfTasks", notify_changes AS "notifiedOfChanges",
         notify_episodes AS "notifiedOfEpisodes", notify_friends AS "notifiedOfFriends",
         notify_streak AS "notifiedOfStreak", notify_evening AS "notifiedInTheEvening"
       FROM users WHERE id = $1`,
      [userId],
    ),
    query(
      `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.year, us.status, us.current_season AS "currentSeason",
         us.current_episode AS "currentEpisode", us.is_favourite AS "isFavourite", us.thumb,
         us.hidden AS "hiddenFromFriends",
         us.completed_episodes AS "completedEpisodes", us.finished_on::text AS "finishedOn",
         (SELECT coalesce(json_agg(json_build_object('season', w.season, 'episode', w.episode, 'watchedOn', w.watched_on)
             ORDER BY w.season, w.episode), '[]')
           FROM episode_watches w WHERE w.user_show_id = us.id
             -- Those past the progress are only kept for an Undo (lib/shows.ts, updateLibraryEntry).
             AND (w.season, w.episode) <= (coalesce(us.current_season, 0), coalesce(us.current_episode, 0))
         ) AS "episodesWatched",
         us.updated_at AS "updatedAt"
       FROM user_shows us JOIN shows s ON s.id = us.show_id WHERE us.user_id = $1 ORDER BY us.updated_at DESC`,
      [userId],
    ),
    query(
      `SELECT u.username, u.name, f.status, CASE WHEN f.user_id = $1 THEN 'sent' ELSE 'received' END AS request,
         f.created_at AS "since"
       FROM friendships f JOIN users u ON u.id = CASE WHEN f.user_id = $1 THEN f.friend_id ELSE f.user_id END
       WHERE f.user_id = $1 OR f.friend_id = $1 ORDER BY u.username`,
      [userId],
    ),
    query(
      `SELECT CASE WHEN r.from_user = $1 THEN 'sent' ELSE 'received' END AS direction,
         u.username AS "with", coalesce(s.type, 'book') AS type, s.tmdb_id AS "tmdbId", r.catalog_id AS "catalogId",
         coalesce(s.title, r.book_title) AS title, r.note, r.created_at AS "at"
       FROM recommendations r LEFT JOIN shows s ON s.id = r.show_id
         JOIN users u ON u.id = CASE WHEN r.from_user = $1 THEN r.to_user ELSE r.from_user END
       WHERE r.from_user = $1 OR r.to_user = $1 ORDER BY r.created_at DESC`,
      [userId],
    ),
    query(
      `SELECT u.username, b.created_at AS "at" FROM user_blocks b JOIN users u ON u.id = b.blocked_id
       WHERE b.user_id = $1 ORDER BY u.username`,
      [userId],
    ),
    query(
      `SELECT CASE WHEN d.user_id = $1 THEN 'sent' ELSE 'received' END AS request, u.username, d.declined_at AS "declinedAt"
       FROM declined_requests d JOIN users u ON u.id = CASE WHEN d.user_id = $1 THEN d.friend_id ELSE d.user_id END
       WHERE $1 IN (d.user_id, d.friend_id) ORDER BY d.declined_at DESC`,
      [userId],
    ),
    query(
      `SELECT kind, data - 'key' AS data, book_id AS "bookId", created_at AS "at" FROM activity WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    ),
    transaction(async (db) => {
      const groups = [];
      const recipes = [...(await exportRecipes(db, userId, null))];
      for (const group of await readGroupsInTransaction(db, userId)) {
        groups.push({
          name: group.name,
          members: group.members.map(({ username, name, role }) => ({ username, name, role })),
          events: (await listStoredEvents(db, group)).map((event) => ({ ...event, pinnedToHome: pins.has(event.id) })),
          taskLists: await readLists(db, group),
          deletedTaskLists: await readDeletedLists(db, group),
          // Without their links, which are secrets, as the calendar's own is.
          followedCalendars: (await listFollowed(db, group)).map(({ name, site, addedBy, syncedAt }) => ({
            name,
            site,
            addedByYou: addedBy === userId,
            lastCheckedAt: syncedAt,
          })),
        });
        recipes.push(...(await exportRecipes(db, userId, group.id)));
      }
      return [groups, recipes] as const;
    }),
    readFitness(userId),
    listBooks(userId),
    query(
      `SELECT created_at AS "loggedInAt", updated_at AS "lastExtendedAt", expires_at AS "endsAt",
         ip_address AS "ipAddress", user_agent AS browser,
         EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.session_id = sessions.id) AS "getsNotifications"
       FROM sessions WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    ),
    query(`SELECT year, movies, shows, books FROM tracker_goals WHERE user_id = $1 ORDER BY year`, [userId]),
    query(
      `SELECT d.book_id AS "bookId", b.title, d.read_on::text AS "readOn", d.pages, d.percent
       FROM reading_days d JOIN books b ON b.id = d.book_id WHERE b.user_id = $1 ORDER BY d.read_on DESC, b.title`,
      [userId],
    ),
    query(`SELECT day::text AS day FROM tracker_days WHERE user_id = $1 ORDER BY day DESC`, [userId]),
    query(
      `SELECT done_on::text AS day, count(*)::int AS tasks FROM task_ticks WHERE user_id = $1
       GROUP BY done_on ORDER BY done_on DESC`,
      [userId],
    ),
    query(
      `SELECT CASE WHEN c.from_user = $1 THEN 'sent' ELSE 'received' END AS direction, u.username AS "with",
         coalesce(s.title, b.title) AS title, c.created_at AS "at"
       FROM cheers c LEFT JOIN shows s ON s.id = c.show_id LEFT JOIN books b ON b.id = c.book_id
         JOIN users u ON u.id = CASE WHEN c.from_user = $1 THEN c.to_user ELSE c.from_user END
       WHERE $1 IN (c.from_user, c.to_user) ORDER BY c.created_at DESC`,
      [userId],
    ),
  ]);

  const data = {
    exportedAt: new Date().toISOString(),
    account: account.rows[0],
    devicesLoggedIn: devices.rows,
    shows: { library: library.rows, friends: friends.rows, recommendations: recommendations.rows },
    social: {
      friends: friends.rows,
      blocked: blocked.rows,
      declinedRequests: declined.rows,
      cheers: cheers.rows,
    },
    trackers: {
      goals: goals.rows,
      pagesReadByDay: readingDays.rows,
      // Kept when what they were of was removed: that something was watched or read, not what.
      otherDaysWatchedOrRead: otherDays.rows.map(({ day }) => day),
    },
    planner: { groups, tasksTickedOffByDay: ticked.rows },
    recipes: {
      recipes: recipes.map(({ photos, ...recipe }) => ({
        ...recipe,
        photos: photos.map((photo) => photoName(recipe.title, photo.id)),
      })),
    },
    fitness,
    books,
    activity: activity.rows,
  };
  // Read one at a time, as they are sent. One whose file is gone is left out.
  async function* files(): AsyncGenerator<ZipFile> {
    yield { name: "data.json", data: Buffer.from(JSON.stringify(data, null, 2)) };
    const picture = account.rows[0]?.pictureSetAt ? await readAvatar(userId) : null;
    if (picture) yield { name: "profile-picture.webp", data: picture };
    for (const recipe of recipes) {
      for (const { id } of recipe.photos) {
        const photo = await readPhotoFile(id, "large");
        if (photo) yield { name: photoName(recipe.title, id), data: photo };
      }
    }
  }
  const day = data.exportedAt.slice(0, 10);
  return new Response(zipStream(files()), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="diogomota-data-${day}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
