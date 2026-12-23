import { HttpError } from "@/lib/http";
import { friendsWithBook, socialRoute } from "@/lib/social";

// GET /api/social/books/{OL…W}: your friends who have this book of Open Library's.
export const GET = socialRoute({}, ({ user, params }) => {
  if (!/^OL\d{1,20}W$/.test(params.id)) throw new HttpError("Book not found.", 404);
  return friendsWithBook(user.id, params.id);
});
