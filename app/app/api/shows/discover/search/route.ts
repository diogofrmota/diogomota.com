import { search, showsRoute } from "@/lib/shows";

// GET /api/shows/discover/search?type=tv|movie&q=: the TV shows or movies matching q.
export const GET = showsRoute({}, ({ searchParams }) => search(searchParams.get("type"), searchParams.get("q")));
