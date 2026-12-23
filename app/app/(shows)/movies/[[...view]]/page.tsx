import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { ShowsApp } from "@/components/shows/ShowsApp";
import { appViewport } from "@/lib/apps";
import { showsViews, viewFromParams } from "@/lib/app-views";
import { friendRequests } from "@/lib/badges";
import { findUserById } from "@/lib/users";

// Trackers' Movies: the Shows app for movies. proxy.ts keeps logged-out users out.
export const metadata: Metadata = { title: "Trackers: Movies", robots: { index: false } };

export const viewport = appViewport;

// /movies, /movies/discover, /movies/profile, with the open panels in ?p=
// (hooks/useAppView.ts): the server renders the view and panels of the URL.
export default async function MoviesPage({ params, searchParams }: PageProps<"/movies/[[...view]]">) {
  const [{ view }, { p }] = await Promise.all([params, searchParams]);
  const initial = viewFromParams(showsViews, view, p);
  if (!initial) notFound();
  const { id } = await requireUser(view ? `/movies/${view.join("/")}` : "/movies");
  const [user, requests] = await Promise.all([findUserById(id), friendRequests(id)]);
  if (!user) notFound();

  const { username, name, avatarUrl } = user;
  return (
    <ShowsApp
      type="movie"
      user={{ id, username, name, avatarUrl }}
      theme={user.themePreference}
      initial={initial}
      friendRequests={requests}
      version={process.env.APP_VERSION ?? "dev"}
    />
  );
}
