"use client";
import { useMutation, useMutationState, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useUndo } from "@/components/common/Undo";
import { apiRequest, ApiError } from "@/lib/api-request";
import { returnDraft } from "@/lib/recipe-draft";
import type { Recipe, RecipeChange, RecipeFields, ShoppingItem } from "@/lib/recipe-types";
import { pauseLoading } from "@/lib/refetch-after-changes";

// The Recipes app's data for the whole app (RecipesApp): the group's recipes,
// loaded with the app, again when the page is shown again, and kept in this
// browser for offline use (components/common/QueryProvider).
//
// Changes show at once: what is shown is the last state the server sent with
// the changes not yet confirmed (those waiting for the connection too) applied
// on top. Each change is plain data, sent one at a time in the order made
// (one scope: a recipe is created before it is changed), and can wait in this
// browser for the connection, even across a reload. Photos added, or made the
// cover, need the connection: they are sent at once, and say so when they can't be.

/** Calls /api/recipes{path} and returns its data, or throws an ApiError with its message. */
export function recipesRequest<T>(
  path: string,
  options: { method?: string; body?: object | FormData; signal?: AbortSignal } = {},
): Promise<T> {
  return apiRequest<T>(`/api/recipes${path}`, { ...options, fallback: "Something went wrong. Try again." });
}

export const recipesKey = ["recipes", "/"] as const;
const changeKey = ["recipes", "change"] as const;
const scope = { id: "recipes" };

/** A new recipe as the form makes it: its fields, and the id and time it was made on this device. */
export type NewRecipe = RecipeFields & { id: string; createdAt: string };

// A change, as plain data: it can wait in this browser for the connection and
// be sent after a reload. Each is safe to send twice (the server answers a
// create with an id it has with what is there, and a delete of what's gone is
// no matter).
type Change =
  | { kind: "create"; recipe: NewRecipe }
  | { kind: "update"; id: string; fields: RecipeChange }
  | { kind: "delete"; id: string }
  | { kind: "photo-remove"; id: string }
  // The shopping list, which is no longer shown: only ones still waiting from an older release.
  | { kind: "shop-add"; items: ShoppingItem[] }
  | { kind: "shop-update"; id: string; fields: Partial<Pick<ShoppingItem, "text" | "isChecked">> }
  | { kind: "shop-remove"; ids: string[] };

/** The recipe a new one is shown as until the server has it. */
const draftRecipe = ({ createdAt, ...recipe }: NewRecipe): Recipe => ({
  ...recipe,
  photos: [],
  createdAt,
  updatedAt: createdAt,
});

// A change applied on screen, before the server has it.
function applyChange(recipes: Recipe[], change: Change): Recipe[] {
  switch (change.kind) {
    case "create":
      return [draftRecipe(change.recipe), ...recipes.filter((r) => r.id !== change.recipe.id)];
    case "update":
      return recipes.map((r) => (r.id === change.id ? { ...r, ...change.fields } : r));
    case "delete":
      return recipes.filter((r) => r.id !== change.id);
    case "photo-remove":
      return recipes.map((r) =>
        r.photos.some((photo) => photo.id === change.id)
          ? { ...r, photos: r.photos.filter((photo) => photo.id !== change.id) }
          : r,
      );
    default:
      return recipes;
  }
}

// What is gone already is no matter: a delete sent twice, or after another device's.
const unlessGone = (error: unknown) => {
  if (error instanceof ApiError && error.status === 404) return null;
  throw error;
};

function send(change: Change): Promise<unknown> {
  switch (change.kind) {
    case "create":
      return recipesRequest<Recipe>("", { method: "POST", body: change.recipe });
    case "update":
      return recipesRequest<Recipe>(`/${change.id}`, { method: "PATCH", body: change.fields });
    case "delete":
      return recipesRequest<null>(`/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "photo-remove":
      return recipesRequest<Recipe>(`/photos/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "shop-add":
      return recipesRequest<ShoppingItem[]>("/shopping", {
        method: "POST",
        body: { items: change.items.map(({ id, text, recipeId }) => ({ id, text, recipeId })) },
      });
    case "shop-update":
      return recipesRequest<ShoppingItem>(`/shopping/${change.id}`, { method: "PATCH", body: change.fields });
    case "shop-remove":
      return recipesRequest<null>("/shopping/remove", { method: "POST", body: { ids: change.ids } });
  }
}

/** Puts the server's copy of a recipe in what it last sent, keeping the photos known here (they change on their own). */
function keepRecipe(client: QueryClient, recipe: Recipe, keepPhotos: boolean) {
  client.setQueryData<Recipe[]>(recipesKey, (recipes) => {
    if (!recipes) return recipes;
    const known = recipes.find((r) => r.id === recipe.id);
    const merged = keepPhotos && known ? { ...recipe, photos: known.photos } : recipe;
    return known ? recipes.map((r) => (r.id === recipe.id ? merged : r)) : [merged, ...recipes];
  });
}

/**
 * Registers how changes are sent (QueryProvider's setup), so the ones kept from
 * before a reload go out too. Once the server has one, it is put in what it
 * last sent; one it refused is dropped, which undoes it on screen (what was
 * typed goes back in its form, as a draft), and the recipes load again after a
 * 404 or 409 (changed on another device meanwhile).
 */
export function setupRecipes(client: QueryClient, userId: string) {
  client.setMutationDefaults(changeKey, {
    mutationFn: (change: Change) => send(change),
    scope,
    onSuccess: async (data, change) => {
      await pauseLoading(client, recipesKey, changeKey);
      if (change.kind === "create" || change.kind === "update") keepRecipe(client, data as Recipe, true);
      else client.setQueryData<Recipe[]>(recipesKey, (recipes) => recipes && applyChange(recipes, change));
    },
    onError: (error, change) => {
      if (change.kind === "create") returnDraft(userId, undefined, change.recipe);
      else if (change.kind === "update") {
        const recipe = client.getQueryData<Recipe[]>(recipesKey)?.find((r) => r.id === change.id);
        if (recipe) returnDraft(userId, change.id, change.fields, recipe);
      }
      if (error instanceof ApiError && [404, 409].includes(error.status))
        void client.invalidateQueries({ queryKey: ["recipes"] });
    },
  });
}

export type RecipesData = {
  /** The user's recipes, the newest first; null until they have loaded. */
  recipes: Recipe[] | null;
  /** Why the last load failed ("" once one works), also while what was kept from before is shown. */
  loadError: string;
  /** Why the last refused change was undone. */
  error: string;
  dismissError: () => void;
  reload: () => void;
  find: (id: string) => Recipe | undefined;
  /** Whether the server has the recipe (photos can only be added then). */
  isSaved: (id: string) => boolean;
  create: (recipe: NewRecipe) => void;
  update: (id: string, fields: RecipeChange) => void;
  remove: (id: string) => void;
  /** Adds a photo to a recipe (the connection is needed); rejects with why it couldn't. */
  addPhoto: (recipeId: string, file: File) => Promise<void>;
  removePhoto: (photoId: string) => void;
  makeCover: (photoId: string) => Promise<void>;
  /** Deletes wait for their Undo (components/common/Undo). */
  undo: ReturnType<typeof useUndo>;
  /** What is waiting for its Undo, hidden meanwhile: recipes' ids, and photo:<id>. */
  hidden: ReadonlySet<string>;
};

const RecipesContext = createContext<RecipesData | null>(null);

export function useRecipes(): RecipesData {
  const data = useContext(RecipesContext);
  if (!data) throw new Error("useRecipes must be used inside a RecipesProvider");
  return data;
}

export function RecipesProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const recipesQuery = useQuery({
    queryKey: recipesKey,
    queryFn: ({ signal }) => recipesRequest<Recipe[]>("", { signal }),
    meta: { persist: true },
  });
  // Out of the group (left it in another tab): the page again from the server,
  // which offers creating or joining one instead (app/recipes).
  const router = useRouter();
  const outOfGroup = recipesQuery.error instanceof ApiError && recipesQuery.error.status === 403;
  useEffect(() => {
    if (outOfGroup) router.refresh();
  }, [outOfGroup, router]);
  const pending = useMutationState({
    filters: { mutationKey: changeKey, status: "pending" },
    select: (mutation) => mutation.state.variables as Change,
  });
  const refused = useMutationState({
    filters: { mutationKey: changeKey, status: "error" },
    select: (mutation) => ({
      kind: (mutation.state.variables as Change).kind,
      at: mutation.state.submittedAt,
      message: (mutation.state.error as Error | null)?.message,
    }),
  }).at(-1);
  const [dismissedAt, setDismissedAt] = useState(0);
  const undone =
    refused?.kind === "create"
      ? "The recipe wasn't saved: New recipe opens with what you typed."
      : refused?.kind === "update"
        ? "Your change was undone: Edit opens with what you typed."
        : "Your change was undone.";
  const error = refused && refused.at >= dismissedAt ? `${refused.message} ${undone}` : "";
  const { mutate } = useMutation<unknown, Error, Change>({ mutationKey: changeKey });
  const undo = useUndo();

  const shown = useMemo(
    () => (recipesQuery.data ? pending.reduce(applyChange, recipesQuery.data) : null),
    [recipesQuery.data, pending],
  );

  const hiddenKey = undo.pending?.id ?? "";
  const hidden = useMemo(() => new Set(hiddenKey.split(" ").filter(Boolean)), [hiddenKey]);
  const creating = useMemo(
    () => new Set(pending.flatMap((change) => (change.kind === "create" ? [change.recipe.id] : []))),
    [pending],
  );

  const data = useMemo<RecipesData>(() => {
    const change = (next: Change) => {
      setDismissedAt(Date.now());
      mutate(next);
    };
    // Photos: sent at once, and their answer (the recipe) put in what the server last sent.
    const photoRequest = async (request: () => Promise<Recipe>) => {
      setDismissedAt(Date.now());
      try {
        const recipe = await request();
        // An answer from before the photo would take it off again.
        await client.cancelQueries({ queryKey: recipesKey });
        keepRecipe(client, recipe, false);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) void client.invalidateQueries({ queryKey: recipesKey });
        throw err;
      }
    };
    return {
      recipes: shown,
      loadError: recipesQuery.error?.message ?? "",
      error,
      dismissError: () => setDismissedAt(Date.now()),
      reload: () => void client.invalidateQueries({ queryKey: ["recipes"] }),
      find: (id) => shown?.find((recipe) => recipe.id === id),
      isSaved: (id) => !creating.has(id) && !!recipesQuery.data?.some((recipe) => recipe.id === id),
      create: (recipe) => change({ kind: "create", recipe }),
      update: (id, fields) => change({ kind: "update", id, fields }),
      remove: (id) => change({ kind: "delete", id }),
      addPhoto: (recipeId, file) => {
        const form = new FormData();
        form.append("photo", file);
        return photoRequest(() => recipesRequest<Recipe>(`/${recipeId}/photos`, { method: "POST", body: form }));
      },
      removePhoto: (photoId) => change({ kind: "photo-remove", id: photoId }),
      makeCover: (photoId) =>
        photoRequest(() => recipesRequest<Recipe>(`/photos/${photoId}/cover`, { method: "POST", body: {} })),
      undo,
      hidden,
    };
  }, [shown, recipesQuery.data, recipesQuery.error, error, client, creating, mutate, undo, hidden]);

  return <RecipesContext value={data}>{children}</RecipesContext>;
}
