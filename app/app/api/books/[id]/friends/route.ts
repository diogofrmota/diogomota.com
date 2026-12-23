import { setBookForFriends } from "@/lib/books";
import { bookForFriends } from "@/lib/schemas";
import { socialRoute } from "@/lib/social";

// PATCH /api/books/{id}/friends {thumb?, hidden?}: your thumb on a book (1, -1 or null), and
// whether friends see the book. Answers with the book.
export const PATCH = socialRoute({ body: bookForFriends }, ({ user, params, body }) =>
  setBookForFriends(user.id, params.id, body),
);
