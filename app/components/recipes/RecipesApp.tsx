"use client";
import type { QueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { AppShell } from "@/components/common/AppShell";
import { BookIcon } from "@/components/common/icons";
import { OpenAfterCloseProvider, useOpenQueuedPanel } from "@/components/common/OpenAfterClose";
import { QueryProvider } from "@/components/common/QueryProvider";
import { UndoToast } from "@/components/common/Undo";
import { useAppView } from "@/hooks/useAppView";
import { plannerVersion, useDeviceRenewal } from "@/components/planner/PlannerData";
import { PlannerLinks, PlannerTitle, plannerNav } from "@/components/planner/PlannerNav";
import type { AppViewState } from "@/lib/app-views";
import type { GroupSummary } from "@/lib/group-types";
import type { Theme } from "@/lib/themes";
import { CookMode } from "./CookMode";
import { RecipeBin } from "./RecipeBin";
import { RecipeDialog } from "./RecipeDialog";
import { RecipeForm } from "./RecipeForm";
import { RecipeList } from "./RecipeList";
import { ListsKept, RecipesProvider, setupRecipes, useRecipes } from "./recipes-data";
import { TimerAlarm } from "./timers";

// The panels, in the URL (hooks/useAppView.ts): a recipe's page
// (recipe:<id>), its form over it (edit:<id>), sending its ingredients to a task
// list (shop:<id>, by the recipe's page), cooking it a step at a time, over its page
// or the list (cook:<id>), a new recipe's form (new) and the bin (bin).
// A new recipe's page opens once its form has closed (useOpenAfterClose).

function Panels({ userId }: { userId: string }) {
  const { panels } = useAppView();
  const { undo } = useRecipes();
  useOpenQueuedPanel();
  // The last: a recipe that is gone for good, saved again as a new one, opens over the page it had.
  const recipe = panels.findLast((panel) => panel.startsWith("recipe:"))?.slice(7);
  const top = panels.at(-1);
  const edit = top?.startsWith("edit:") ? top.slice(5) : null;
  const cook = top?.startsWith("cook:") ? top.slice(5) : null;
  return (
    <>
      {recipe && <RecipeDialog key={`recipe:${recipe}`} id={recipe} />}
      {top === "bin" && <RecipeBin />}
      {top === "new" && <RecipeForm key="new" userId={userId} />}
      {edit && <RecipeForm key={`edit:${edit}`} id={edit} userId={userId} />}
      {cook && <CookMode key={`cook:${cook}`} id={cook} />}
      {/* What was done in a recipe's page has its Undo there (InlineUndo), and this stays away meanwhile. */}
      <UndoToast undo={undo} />
      <TimerAlarm />
      <ListsKept />
    </>
  );
}

// Recipes, one page (one view), under Planner's tabs as Calendar and Tasks are. Its open panels are
// in the URL: /recipes?p=recipe:<id>.
export function RecipesApp({
  user,
  theme,
  initial,
  groupId,
  groups,
  unseen,
  tasksDue,
  version,
}: {
  user: { id: string; username: string; name: string | null; avatarUrl: string | null };
  theme: Theme;
  initial: AppViewState;
  /** The group whose recipes these are, all of the user's, and how many of the others' changes they haven't seen. */
  groupId: string;
  groups: readonly GroupSummary[];
  unseen: number;
  /** For the Tasks tab, as the page was rendered (lib/badges.ts). */
  tasksDue: number;
  version: string;
}) {
  const tabs = useMemo(() => [{ id: "recipes", label: "Recipes", icon: <BookIcon />, view: <RecipeList /> }], []);
  const setup = useCallback((client: QueryClient) => setupRecipes(client, user.id, groupId), [user.id, groupId]);
  useDeviceRenewal();
  return (
    <QueryProvider
      app="recipes"
      userId={user.id}
      version={plannerVersion(version, groupId)}
      setup={setup}
      theme={theme}
    >
      <RecipesProvider userId={user.id}>
        <OpenAfterCloseProvider>
          <AppShell
            name="Recipes"
            basePath="/recipes"
            initial={initial}
            username={user.username}
            userName={user.name}
            avatarUrl={user.avatarUrl}
            theme={theme}
            title={<PlannerTitle groups={groups} groupId={groupId} userId={user.id} />}
            beside={<PlannerLinks unseen={unseen} />}
            siblings={plannerNav("recipes", tasksDue)}
            tabs={tabs}
          >
            <Panels userId={user.id} />
          </AppShell>
        </OpenAfterCloseProvider>
      </RecipesProvider>
    </QueryProvider>
  );
}
