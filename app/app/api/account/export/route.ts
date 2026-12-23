import { getSession } from "@/auth";
import { readAvatar } from "@/lib/avatars";
import { query, transaction } from "@/lib/db";
import { listBooks } from "@/lib/books";
import { listEvents } from "@/lib/events";
import { readFitness } from "@/lib/fitness";
import { readPhotoFile } from "@/lib/recipe-photos";
import { exportRecipes } from "@/lib/recipes";
import { readSpaceInTransaction } from "@/lib/spaces";
import { readLists } from "@/lib/tasks";
import { zipStream, type ZipFile } from "@/lib/zip";

// GET /api/account/export: everything the site keeps about you, as a zip file
// (Account, Data / Privacy page): data.json, with your account and the devices
// logged in, your Shows library, friends and recommendations, what you did (the
// activity feeds), your group's calendar, tasks and recipes, which you share with
// your partner (or without a group, the recipes you kept on your own; and the
// lines of the shopping list there once was), your books, and your fitness log
// (routines, workouts, runs, supplements, the days logged and the goals); your
// profile picture; and the recipes' photos, each named in its recipe. Not what
// would open the account or the calendar to whoever has the file: the password,
// the sessions' tokens and the calendar link.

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

  const [
    account,
    library,
    friends,
    recommendations,
    activity,
    [planner, { recipes, shopping }],
    fitness,
    books,
    devices,
  ] = await Promise.all([
    query(
      `SELECT username, name, email, email_verified AS "emailVerified", theme_preference AS theme,
         created_at AS "createdAt", avatar_updated_at AS "pictureSetAt",
         health_consent_at AS "healthDataAllowedAt"
       FROM users WHERE id = $1`,
      [userId],
    ),
    query(
      `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.year, us.status, us.current_season AS "currentSeason",
         us.current_episode AS "currentEpisode", us.is_favourite AS "isFavourite",
         us.completed_episodes AS "completedEpisodes", us.updated_at AS "updatedAt"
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
         u.username AS "with", s.type, s.tmdb_id AS "tmdbId", s.title, r.created_at AS "at"
       FROM recommendations r JOIN shows s ON s.id = r.show_id
         JOIN users u ON u.id = CASE WHEN r.from_user = $1 THEN r.to_user ELSE r.from_user END
       WHERE r.from_user = $1 OR r.to_user = $1 ORDER BY r.created_at DESC`,
      [userId],
    ),
    query(
      `SELECT kind, data - 'key' AS data, book_id AS "bookId", created_at AS "at" FROM activity WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    ),
    transaction(async (db) => {
      const space = await readSpaceInTransaction(db, userId);
      return [
        space
          ? {
              members: space.members.map(({ username, name, role }) => ({ username, name, role })),
              events: await listEvents(db, space),
              taskLists: await readLists(db, space),
            }
          : null,
        await exportRecipes(db, userId, space?.id ?? null),
      ] as const;
    }),
    readFitness(userId),
    listBooks(userId),
    query(
      `SELECT created_at AS "loggedInAt", updated_at AS "lastExtendedAt", expires_at AS "endsAt",
         ip_address AS "ipAddress", user_agent AS browser FROM sessions WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    ),
  ]);

  const data = {
    exportedAt: new Date().toISOString(),
    account: account.rows[0],
    devicesLoggedIn: devices.rows,
    shows: { library: library.rows, friends: friends.rows, recommendations: recommendations.rows },
    social: { friends: friends.rows },
    planner,
    recipes: {
      recipes: recipes.map(({ photos, ...recipe }) => ({
        ...recipe,
        photos: photos.map((photo) => photoName(recipe.title, photo.id)),
      })),
      shoppingList: shopping.map(({ text, isChecked, recipeId }) => ({ text, isChecked, recipeId })),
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
