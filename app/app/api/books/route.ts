import { apiRoute } from "@/lib/http";
import { createBook, listBooks } from "@/lib/books";
import { booksRequestLimit } from "@/lib/rate-limit";
import { bookCreate } from "@/lib/schemas";

export const GET = apiRoute({ label: "Loading books", limit: booksRequestLimit }, ({ user }) => listBooks(user.id));
export const POST = apiRoute(
  { label: "Adding a book", body: bookCreate, status: 201, limit: booksRequestLimit },
  ({ user, body }) => createBook(user.id, body),
);
