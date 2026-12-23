import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/auth";
import { BooksApp } from "@/components/books/BooksApp";
import { appViewport } from "@/lib/apps";
import { booksViews, viewFromParams } from "@/lib/app-views";
import { friendRequests } from "@/lib/badges";
import { findUserById } from "@/lib/users";

export const metadata: Metadata = { title: "Trackers: Books", robots: { index: false } };
export const viewport = appViewport;

export default async function BooksPage({ params, searchParams }: PageProps<"/books/[[...view]]">) {
  const [{ view }, { p }] = await Promise.all([params, searchParams]);
  if (view?.length === 1 && ["want-to-read", "currently-reading", "finished"].includes(view[0])) redirect("/books");
  const initial = viewFromParams(booksViews, view, p);
  if (!initial) notFound();
  const { id } = await requireUser(view ? `/books/${view.join("/")}` : "/books");
  const [user, requests] = await Promise.all([findUserById(id), friendRequests(id)]);
  if (!user) notFound();
  return (
    <BooksApp
      user={{ id, username: user.username, name: user.name, avatarUrl: user.avatarUrl }}
      theme={user.themePreference}
      initial={initial}
      friendRequests={requests}
      version={process.env.APP_VERSION ?? "dev"}
    />
  );
}
