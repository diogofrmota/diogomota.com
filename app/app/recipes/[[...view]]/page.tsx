import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/auth";
import { RecipesApp } from "@/components/recipes/RecipesApp";
import { appViewport } from "@/lib/apps";
import { recipesViews, viewFromParams } from "@/lib/app-views";
import { tasksDue } from "@/lib/badges";
import { unseenChanges } from "@/lib/notifications";
import { openPlanner } from "@/lib/groups";
import { findUserById } from "@/lib/users";

// The Recipes app, the group's (Planner, docs/decisions/0023). proxy.ts keeps logged-out users out.
export const metadata: Metadata = { title: "Recipes", robots: { index: false } };

export const viewport = appViewport;

// /recipes, with the open panels in ?p=
// (hooks/useAppView.ts): the server renders the view and panels of the URL.
// ?group= opens that one of the user's groups first (a notification's link).
export default async function RecipesPage({ params, searchParams }: PageProps<"/recipes/[[...view]]">) {
  const [{ view }, { p, group: asked }] = await Promise.all([params, searchParams]);
  // Old links to Favourites and the shopping list, which are no more: the recipes.
  if (view?.length === 1 && (view[0] === "favourites" || view[0] === "shopping")) redirect("/recipes");
  const initial = viewFromParams(recipesViews, view, p);
  if (!initial) notFound();
  const { id } = await requireUser(view ? `/recipes/${view.join("/")}` : "/recipes");
  // First: with no group yet, it makes one.
  const { group, groups } = await openPlanner(id, asked);
  const [user, due, unseen] = await Promise.all([findUserById(id), tasksDue(id), unseenChanges(id)]);
  if (!user) notFound();
  return (
    <RecipesApp
      user={{ id, username: user.username, name: user.name, avatarUrl: user.avatarUrl }}
      theme={user.themePreference}
      initial={initial}
      groupId={group.id}
      groups={groups}
      unseen={unseen}
      tasksDue={due}
      version={process.env.APP_VERSION ?? "dev"}
    />
  );
}
