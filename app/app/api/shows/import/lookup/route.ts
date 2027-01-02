import { importLookup } from "@/lib/schemas";
import { showsRoute } from "@/lib/shows";
import { lookUpTitles } from "@/lib/title-import";

// POST /api/shows/import/lookup {titles: [{type: "movie", title, year}]}: up to 20 movies of a
// Letterboxd file, each as TMDB's ({title, sure, there}) or null. Adds nothing.
export const POST = showsRoute({ body: importLookup }, ({ user, body }) => lookUpTitles(user.id, body));
