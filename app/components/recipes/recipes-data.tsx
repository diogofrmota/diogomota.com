"use client";
import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo } from "react";
import { defineChanges, setupChanges, unlessGone, useChanges } from "@/components/common/changes";
import type { useUndo } from "@/components/common/Undo";
import { isShown, showGroup, shownGroup } from "@/components/planner/shown-group";
import { apiRequest, ApiError } from "@/lib/api-request";
import { loadPlanner } from "@/lib/planner-pages";
import { forgetRefused, returnDraft } from "@/lib/recipe-draft";
import { mergeRecipe } from "@/lib/recipe-merge";
import { stillAsSent, type NewTask } from "@/lib/recipe-tasks";
import type { BinnedRecipe, ImportedRecipe, Recipe, RecipeChange, RecipeFields } from "@/lib/recipe-types";
import { shrinkPhoto } from "@/lib/shrink-photo";
import type { TaskList } from "@/lib/task-types";

// The Recipes app's data for the whole app (RecipesApp): the group's recipes,
// loaded with the app, again when the page is shown again, and kept in this
// browser for offline use (components/common/QueryProvider).
//
// Changes show at once, and wait in this browser for the connection
// (components/common/changes.ts). Photos added, or made the cover, need the
// connection: they are sent at once, and say so when they can't be. So does the bin.

/** Calls /api/recipes{path} about the group shown (or `group`) and returns its data, or throws an ApiError with its message. */
export function recipesRequest<T>(
  path: string,
  options: { method?: string; body?: object | FormData; signal?: AbortSignal; group?: string; queued?: boolean } = {},
): Promise<T> {
  return apiRequest<T>(`/api/recipes${path}`, {
    group: shownGroup(),
    ...options,
    fallback: "Something went wrong. Try again.",
  });
}

export const recipesKey = ["recipes", "/"] as const;
/** The deleted ones that can be put back (RecipeBin). */
export const binKey = ["recipes", "bin"] as const;
export const binQuery = queryOptions({
  queryKey: binKey,
  queryFn: ({ signal }) => recipesRequest<BinnedRecipe[]>("/bin", { signal }),
});
/** The group's task lists, to send ingredients to (AddToTasks). */
export const listsKey = ["recipe-lists"] as const;

/**
 * Those lists. Loaded with Recipes (ListsKept) and kept on this device, not only as
 * Add to a task list opens: offline there, none to choose from would mean a second shopping list.
 */
export const listsQuery = queryOptions({
  queryKey: listsKey,
  queryFn: async ({ signal }) => {
    const lists = await apiRequest<TaskList[]>("/api/planner/tasks", {
      signal,
      group: shownGroup(),
      fallback: "Could not load your task lists.",
    });
    return lists.map(({ id, name }) => ({ id, name }));
  },
  meta: { persist: true },
});

/** Loads them, and keeps them: shows nothing, and is by itself so that nothing else renders for them. */
export function ListsKept() {
  useQuery(listsQuery);
  return null;
}

/** A new recipe as the form makes it: its fields, and the id and time it was made on this device. */
export type NewRecipe = RecipeFields & { id: string; createdAt: string };

// A change, as plain data: it can wait in this browser for the connection and
// be sent after a reload. Each is safe to send twice (the server answers a
// create with an id it has with what is there, and a delete of what's gone is
// no matter), and is about the group it was made in (`group`).
type Change = { group?: string } & (
  | { kind: "create"; recipe: NewRecipe }
  // was: what those fields were before it (none from an older release), so nobody else's change is lost.
  | { kind: "update"; id: string; fields: RecipeChange; was?: RecipeChange }
  | { kind: "delete"; id: string }
  | { kind: "photo-remove"; id: string }
  // Ingredients sent to a task list, a new one or not; and its Undo (only `ids` from an older release).
  | { kind: "tasks-add"; list: ListChoice; tasks: NewTask[] }
  | { kind: "tasks-remove"; list: ListChoice; ids: string[]; tasks?: NewTask[] }
);
/** One of the group's task lists, or one to make (isNew) with the first ingredients. */
export type ListChoice = { id: string; name: string; isNew: boolean };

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
      return recipes.map((r) =>
        r.id === change.id ? { ...r, ...change.fields, ...mergeRecipe(r, change.was ?? {}, change.fields).fields } : r,
      );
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

/** Adds the tasks one by one, through the task lists' own API; one that is there already is no matter. */
async function sendTasks(change: Extract<Change, { kind: "tasks-add" | "tasks-remove" }>): Promise<null> {
  const ask = (path: string, method: string, body?: object) =>
    apiRequest(`/api/planner/tasks${path}`, {
      method,
      body,
      group: change.group,
      queued: true,
      fallback: "Could not reach your tasks. Try again.",
    });
  const { list } = change;
  if (change.kind === "tasks-add") {
    if (list.isNew) await ask("/lists", "POST", { id: list.id, name: list.name });
    for (const task of change.tasks) await ask(`/lists/${list.id}/tasks`, "POST", task);
  } else {
    const ids = change.tasks ? stillAsSent((await ask("", "GET")) as TaskList[], list.id, change.tasks) : change.ids;
    for (const id of ids) await ask(`/${id}`, "DELETE").catch(unlessGone);
    // A list made for them goes with them, unless someone has put something of theirs in it meanwhile.
    if (list.isNew) {
      const lists = (await ask("", "GET")) as TaskList[];
      if (lists.some(({ id, tasks }) => id === list.id && !tasks.length))
        await ask(`/lists/${list.id}`, "DELETE").catch(unlessGone);
    }
  }
  return null;
}

function send(change: Change): Promise<unknown> {
  const about = { group: change.group, queued: true };
  switch (change.kind) {
    case "create":
      return recipesRequest<Recipe>("", { method: "POST", body: change.recipe, ...about });
    case "update":
      return recipesRequest<Recipe>(`/${change.id}`, {
        method: "PATCH",
        body: { ...change.fields, was: change.was },
        ...about,
      });
    case "delete":
      return recipesRequest<null>(`/${change.id}`, { method: "DELETE", ...about }).catch(unlessGone);
    case "photo-remove":
      return recipesRequest<Recipe>(`/photos/${change.id}`, { method: "DELETE", ...about }).catch(unlessGone);
    case "tasks-add":
    case "tasks-remove":
      return sendTasks(change);
    // One an older release left waiting, for the shopping list there once was: nothing to send.
    default:
      return Promise.resolve(null);
  }
}

/** A recipe as the server has it, put in what it last sent, keeping the photos known here (they change on their own). */
function withRecipe(recipes: Recipe[], recipe: Recipe, keepPhotos: boolean): Recipe[] {
  const known = recipes.find((r) => r.id === recipe.id);
  const merged = keepPhotos && known ? { ...recipe, photos: known.photos } : recipe;
  return known ? recipes.map((r) => (r.id === recipe.id ? merged : r)) : [merged, ...recipes];
}

/** Of each refused change, where what was typed in it is. */
const whereTyped = new WeakMap<Change, string>();

const recipeChanges = defineChanges<Recipe[], Change>({
  queryKey: recipesKey,
  changeKey: ["recipes", "change"],
  scope: "recipes",
  apply: applyChange,
  send,
  keep: (recipes, change, answer) =>
    change.kind === "create" || change.kind === "update"
      ? withRecipe(recipes, answer as Recipe, true)
      : applyChange(recipes, change),
  isShown,
  reloadKey: ["recipes"],
  undone: (change) =>
    whereTyped.get(change) ??
    (change.kind === "tasks-add" ? "Not all the ingredients were added to the list." : "Your change was undone."),
  onSaved: (client, { kind }) => {
    if (kind === "delete") void client.invalidateQueries({ queryKey: binKey });
    if (kind === "tasks-add" || kind === "tasks-remove") void client.invalidateQueries({ queryKey: listsKey });
  },
});

/** How changes to recipes are sent. What was typed in one the server refuses goes back in its form, as a draft. */
export const sendRecipes = (client: QueryClient, userId: string) =>
  setupChanges(client, {
    ...recipeChanges,
    onSaved: (client, change, answer) => {
      if (change.kind === "update") forgetRefused(userId, change.id);
      recipeChanges.onSaved?.(client, change, answer);
    },
    onRefused: (client, change, error) => {
      if (change.kind === "create") {
        const next = returnDraft(userId, undefined, change.recipe);
        whereTyped.set(
          change,
          next
            ? "The recipe wasn't saved: New recipe opens with what you typed."
            : "The recipe wasn't saved. It is kept: New recipe opens with it after the one that is half typed there.",
        );
      } else if (change.kind === "update") {
        const recipes = client.getQueryData<Recipe[]>(recipesKey);
        const recipe = recipes?.find((r) => r.id === change.id);
        // None loaded: it was sent from home (WaitingElsewhere).
        if (!returnDraft(userId, change.id, change.fields, recipe, change.was)) return;
        const gone = error instanceof ApiError && error.status === 404;
        whereTyped.set(
          change,
          gone
            ? "It may have been deleted. Restore it from the bin, and Edit opens with what you typed."
            : "Your change was undone: Edit opens with what you typed.",
        );
      } else if (change.kind === "tasks-add") void client.invalidateQueries({ queryKey: listsKey });
    },
  });

/** QueryProvider's setup. */
export function setupRecipes(client: QueryClient, userId: string, group: string) {
  showGroup(group);
  sendRecipes(client, userId);
}

export type RecipesData = {
  /** Whose what is kept on this device is: how far cooking has got, the timers. */
  userId: string;
  /** The user's recipes, the newest first; null until they have loaded. */
  recipes: Recipe[] | null;
  /** Why the last load failed ("" once one works), also while what was kept from before is shown. */
  loadError: string;
  /** When they were loaded; and whether they wait for a connection, with none kept here. */
  loadedAt: number;
  waiting: boolean;
  /** Why the last refused change was undone. */
  error: string;
  dismissError: () => void;
  reload: () => void;
  find: (id: string) => Recipe | undefined;
  /** Whether the server has the recipe (photos can only be added then). */
  isSaved: (id: string) => boolean;
  create: (recipe: NewRecipe) => void;
  /** Changes the fields given; `was` is what they were as they were typed over. */
  update: (id: string, fields: RecipeChange, was: RecipeChange) => void;
  remove: (id: string) => void;
  /** Adds a photo to a recipe (the connection is needed); rejects with why it couldn't. */
  addPhoto: (recipeId: string, file: File) => Promise<void>;
  removePhoto: (photoId: string) => void;
  makeCover: (photoId: string) => Promise<void>;
  /** Reads the recipe on a web page (the connection is needed); rejects with why it couldn't. */
  readPage: (url: string) => Promise<ImportedRecipe>;
  /** Takes a recipe out of the bin (the connection is needed). */
  restore: (id: string) => Promise<void>;
  /** Deletes one that is in it, for good. */
  deleteForGood: (id: string) => Promise<void>;
  /** Adds tasks to one of the group's lists, and takes off again those nobody has touched since. */
  addTasks: (list: ListChoice, tasks: NewTask[]) => void;
  removeTasks: (list: ListChoice, tasks: NewTask[]) => void;
  /** The lists that are still to be made. */
  newLists: ListChoice[];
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

export function RecipesProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const client = useQueryClient();
  const recipesQuery = useQuery({
    queryKey: recipesKey,
    queryFn: ({ signal }) => recipesRequest<Recipe[]>("", { signal }),
    meta: { persist: true },
  });
  // Out of the group (left it in another tab): the page again, on the one open now.
  const outOfGroup = recipesQuery.error instanceof ApiError && recipesQuery.error.status === 403;
  useEffect(() => {
    if (outOfGroup) void loadPlanner("/recipes");
  }, [outOfGroup]);
  const { shown, pending, change, error, dismissError, reload, undo, hidden } = useChanges(
    recipeChanges,
    recipesQuery.data,
  );
  const creating = useMemo(
    () => new Set(pending.flatMap((change) => (change.kind === "create" ? [change.recipe.id] : []))),
    [pending],
  );

  const newLists = useMemo(
    () => pending.flatMap((change) => (change.kind === "tasks-add" && change.list.isNew ? [change.list] : [])),
    [pending],
  );

  const waiting = !recipesQuery.data && recipesQuery.fetchStatus === "paused";
  const data = useMemo<RecipesData>(() => {
    const make = (next: Change) => change({ ...next, group: shownGroup() });
    // Photos: sent at once, and their answer (the recipe) put in what the server last sent.
    const photoRequest = async (request: () => Promise<Recipe>) => {
      dismissError();
      try {
        const recipe = await request();
        // An answer from before the photo would take it off again.
        await client.cancelQueries({ queryKey: recipesKey });
        client.setQueryData<Recipe[]>(recipesKey, (recipes) => recipes && withRecipe(recipes, recipe, false));
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) void client.invalidateQueries({ queryKey: recipesKey });
        throw err;
      }
    };
    return {
      userId,
      recipes: shown ?? null,
      loadError: recipesQuery.error?.message ?? "",
      loadedAt: recipesQuery.dataUpdatedAt,
      waiting,
      error,
      dismissError,
      reload,
      find: (id) => shown?.find((recipe) => recipe.id === id),
      isSaved: (id) => !creating.has(id) && !!recipesQuery.data?.some((recipe) => recipe.id === id),
      create: (recipe) => make({ kind: "create", recipe }),
      update: (id, fields, was) => make({ kind: "update", id, fields, was }),
      remove: (id) => make({ kind: "delete", id }),
      addPhoto: async (recipeId, file) => {
        const form = new FormData();
        form.append("photo", await shrinkPhoto(file));
        return photoRequest(() => recipesRequest<Recipe>(`/${recipeId}/photos`, { method: "POST", body: form }));
      },
      removePhoto: (photoId) => make({ kind: "photo-remove", id: photoId }),
      makeCover: (photoId) =>
        photoRequest(() => recipesRequest<Recipe>(`/photos/${photoId}/cover`, { method: "POST", body: {} })),
      readPage: (url) => recipesRequest<ImportedRecipe>("/import", { method: "POST", body: { url } }),
      restore: async (id) => {
        await recipesRequest(`/${id}/restore`, { method: "POST", body: {} });
        await client.invalidateQueries({ queryKey: ["recipes"] });
      },
      deleteForGood: async (id) => {
        await recipesRequest(`/bin/${id}`, { method: "DELETE" }).catch(unlessGone);
        await client.invalidateQueries({ queryKey: binKey });
      },
      addTasks: (list, tasks) => make({ kind: "tasks-add", list, tasks }),
      removeTasks: (list, tasks) => make({ kind: "tasks-remove", list, ids: tasks.map(({ id }) => id), tasks }),
      newLists,
      undo,
      hidden,
    };
  }, [
    userId,
    shown,
    recipesQuery.data,
    recipesQuery.dataUpdatedAt,
    waiting,
    recipesQuery.error,
    error,
    dismissError,
    reload,
    client,
    creating,
    newLists,
    change,
    undo,
    hidden,
  ]);

  return <RecipesContext value={data}>{children}</RecipesContext>;
}
