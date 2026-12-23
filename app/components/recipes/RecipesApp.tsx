"use client";
import type { QueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { AppShell } from "@/components/common/AppShell";
import { BookIcon } from "@/components/common/icons";
import { OpenAfterCloseProvider, useOpenQueuedPanel } from "@/components/common/OpenAfterClose";
import { QueryProvider } from "@/components/common/QueryProvider";
import { UndoToast } from "@/components/common/Undo";
import { useAppView } from "@/hooks/useAppView";
import { GroupSettingsLink, sharedNav } from "@/components/shared/SharedNav";
import type { AppViewState } from "@/lib/app-views";
import type { Theme } from "@/lib/themes";
import { photoUndoId, RecipeDialog } from "./RecipeDialog";
import { RecipeForm } from "./RecipeForm";
import { RecipeList } from "./RecipeList";
import { RecipesProvider, setupRecipes, useRecipes } from "./recipes-data";

// The panels, in the URL (hooks/useAppView.ts): a recipe's page
// (recipe:<id>), its form over it (edit:<id>), and a new recipe's form (new).
// A new recipe's page opens once its form has closed (useOpenAfterClose).

function Panels({ userId }: { userId: string }) {
  const { panels } = useAppView();
  const { undo } = useRecipes();
  useOpenQueuedPanel();
  const recipe = panels.find((panel) => panel.startsWith("recipe:"))?.slice(7);
  const top = panels.at(-1);
  const edit = top?.startsWith("edit:") ? top.slice(5) : null;
  // A photo's Undo is in its recipe's page while that is open (behind the modal, the page's can't be reached).
  const photoUndoInPage = !!recipe && !!undo.pending?.id?.startsWith(photoUndoId(""));
  return (
    <>
      {recipe && <RecipeDialog key={`recipe:${recipe}`} id={recipe} />}
      {top === "new" && <RecipeForm key="new" userId={userId} />}
      {edit && <RecipeForm key={`edit:${edit}`} id={edit} userId={userId} />}
      {!photoUndoInPage && <UndoToast undo={undo} />}
    </>
  );
}

// Recipes, one page (one view), under Planner's tabs as Calendar and Tasks are. Its open panels are
// in the URL: /recipes?p=recipe:<id>.
export function RecipesApp({
  user,
  theme,
  initial,
  tasksDue,
  version,
}: {
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  /** For the Tasks tab, as the page was rendered (lib/badges.ts). */
  tasksDue: number;
  version: string;
}) {
  const tabs = useMemo(() => [{ id: "recipes", label: "Recipes", icon: <BookIcon />, view: <RecipeList /> }], []);
  const setup = useCallback((client: QueryClient) => setupRecipes(client, user.id), [user.id]);
  return (
    <QueryProvider app="recipes" userId={user.id} version={version} setup={setup} theme={theme}>
      <RecipesProvider>
        <OpenAfterCloseProvider>
          <AppShell
            name="Recipes"
            basePath="/recipes"
            initial={initial}
            username={user.username}
            userName={user.name}
            avatarUrl={user.avatarUrl}
            theme={theme}
            title="Planner"
            beside={<GroupSettingsLink />}
            siblings={sharedNav("recipes", tasksDue)}
            tabs={tabs}
          >
            <Panels userId={user.id} />
          </AppShell>
        </OpenAfterCloseProvider>
      </RecipesProvider>
    </QueryProvider>
  );
}
