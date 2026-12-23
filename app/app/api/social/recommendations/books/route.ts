import { recommendedBooks } from "@/lib/recommendations";
import { socialRoute } from "@/lib/social";

// GET /api/social/recommendations/books: the books friends recommended to you, for Books' Discover.
// (The movies and TV shows are one of Discover's sections, /api/shows/discover/tv/recommended.)
export const GET = socialRoute({}, ({ user }) => recommendedBooks(user.id));
