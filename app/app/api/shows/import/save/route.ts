import { importSave } from "@/lib/schemas";
import { showsRoute } from "@/lib/shows";
import { saveImported } from "@/lib/title-import";

// POST /api/shows/import/save {titles: [{type: "movie", tmdbId, status, ...}]}: adds up to 20 of them
// to your library, but for those already in it, and answers with how many ({added, there, gone}).
export const POST = showsRoute({ body: importSave }, ({ user, body }) => saveImported(user.id, body));
