import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/auth";
import { ShowsApp } from "@/components/shows/ShowsApp";
import { appViewport } from "@/lib/apps";
import { showsViews, viewFromParams } from "@/lib/app-views";
import { fromFriends } from "@/lib/badges";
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
  const [user, waiting] = await Promise.all([findUserById(id), fromFriends(id)]);
  if (!user) notFound();

  const { username, name, avatarUrl } = user;
  return (
    <ShowsApp
      type="movie"
      user={{ id, username, name, avatarUrl }}
      theme={user.themePreference}
      initial={initial}
      fromFriends={waiting}
      version={process.env.APP_VERSION ?? "dev"}
    />
  );
}
