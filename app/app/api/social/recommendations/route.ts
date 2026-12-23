import { recommend } from "@/lib/recommendations";
import { recommendInput } from "@/lib/schemas";
import { showsRoute } from "@/lib/shows";

// POST /api/social/recommendations {friendIds, note?, type, tmdbId | catalogId, title, author, coverId}:
// recommends a movie, a TV show or a book to those friends, and nobody else sees it. (showsRoute:
// a title the site doesn't have yet is fetched from TMDB.)
export const POST = showsRoute({ body: recommendInput, status: 201 }, ({ user, body }) => recommend(user.id, body));
