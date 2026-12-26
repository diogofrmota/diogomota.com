"use client";
import { memo, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { BookIcon, CloseIcon, PlusIcon, SearchIcon, TrashIcon } from "@/components/common/icons";
import { useSettled } from "@/components/common/motion";
import { AddButton, ScrollRow } from "@/components/common/parts";
import chips from "@/components/common/parts.module.css";
import { focusAfterUndo } from "@/components/common/refocus";
import {
  EmptyState,
  FailedState,
  Loading,
  OfflineLine,
  OfflineState,
  Skeleton,
  Welcome,
} from "@/components/common/States";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAddKey } from "@/components/common/useAddKey";
import { PlannerBar } from "@/components/planner/parts/layout";
import { useAppView } from "@/hooks/useAppView";
import {
  countOf,
  fold,
  hasTag,
  matchesSearch,
  sortRecipes,
  tagsByUse,
  type Recipe,
  type RecipeSort,
} from "@/lib/recipe-types";
import { CookingNow } from "./CookingNow";
import { useListVisit } from "./list-visit";
import { RecipeCard } from "./RecipeCard";
import { useRecipes } from "./recipes-data";
import styles from "./Recipes.module.css";

/** The last refused change (or photo), with a button to dismiss it. */
export function ChangeError() {
  const { error, dismissError } = useRecipes();
  if (!error) return null;
  return (
    <Alert className={styles.viewError} onDismiss={dismissError}>
      {error}
    </Alert>
  );
}

const sorts: Record<RecipeSort, string> = { newest: "Newest", az: "A–Z" };

/** Lines getting shorter, in the apps' icon style (components/common/icons.tsx): an order. */
function SortIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4.5 7h15M7.5 12h9M10.5 17h3" />
    </svg>
  );
}

/** The one row over the list: the search, how it is sorted, and on a wide screen New recipe (a phone has the round +). */
function Bar({ onAdd }: { onAdd: () => void }) {
  const { userId } = useRecipes();
  const [{ search, sort }, change] = useListVisit(userId);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <PlannerBar
      end={
        <>
          <span className={styles.sort} data-changed={sort !== "newest" || undefined}>
            <SortIcon />
            <span aria-hidden="true">{sorts[sort]}</span>
            {/* The menu itself is the browser's, over all of the button and see-through. */}
            <select
              aria-label="Sort"
              title="Sort"
              value={sort}
              onChange={(e) => change({ sort: e.target.value as RecipeSort })}
            >
              {Object.entries(sorts).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </span>
          <Button variant="go" className={styles.newRecipe} onClick={onAdd}>
            <PlusIcon />
            New recipe
          </Button>
        </>
      }
    >
      <form role="search" className={styles.search} onSubmit={(e) => e.preventDefault()}>
        <SearchIcon />
        <label htmlFor={id} className={ui.srOnly}>
          Search your recipes
        </label>
        <input
          ref={field}
          id={id}
          type="search"
          value={search}
          placeholder="Search recipes"
          autoComplete="off"
          enterKeyHint="search"
          onChange={(e) => change({ search: e.target.value })}
          onKeyDown={(e) => e.key === "Escape" && change({ search: "" })}
        />
        {search && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              change({ search: "" });
              field.current?.focus();
            }}
          >
            <CloseIcon />
          </button>
        )}
      </form>
    </PlannerBar>
  );
}

/** The tags most recipes have, one of them on; the rest a tap away. */
const tagsShown = 12;
function Tags({
  tags,
  picked,
  onPick,
}: {
  tags: string[];
  picked: string | null;
  onPick: (tag: string | null) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? tags : tags.slice(0, tagsShown);
  // The one on is always there to be seen, and to be pressed again.
  const row = picked && !shown.includes(picked) ? [...shown, picked] : shown;
  return (
    <ScrollRow label="Tags" follow={picked ?? ""}>
      <button type="button" className={chips.chip} aria-pressed={!picked} onClick={() => onPick(null)}>
        <span>All</span>
      </button>
      {row.map((tag) => (
        <button
          key={tag}
          type="button"
          className={chips.chip}
          aria-pressed={tag === picked}
          onClick={() => onPick(tag === picked ? null : tag)}
        >
          <span>{tag}</span>
        </button>
      ))}
      {tags.length > row.length && (
        <button type="button" className={`${chips.chip} ${styles.moreTags}`} onClick={() => setAll(true)}>
          <span>{tags.length - row.length} more</span>
        </button>
      )}
    </ScrollRow>
  );
}

/** Drawn at first, and added each time the end of them comes near: a screen or two, never a thousand at once. */
const batch = 30;

/** The recipes' cards. By itself, so typing in the search draws them again only once it can (useDeferredValue). */
const Grid = memo(function Grid({ recipes }: { recipes: Recipe[] }) {
  const { openPanel } = useAppView();
  const settled = useSettled();
  const [drawn, setDrawn] = useState(batch);
  const end = useRef<HTMLDivElement>(null);
  const more = recipes.length > drawn;
  useEffect(() => {
    if (!more) return;
    const watch = new IntersectionObserver(([entry]) => entry.isIntersecting && setDrawn((n) => n + batch), {
      rootMargin: "1200px",
    });
    watch.observe(end.current!);
    return () => watch.disconnect();
    // Watched again after each batch: still near, it adds the next.
  }, [more, drawn]);
  const open = useCallback((id: string) => openPanel(`recipe:${id}`), [openPanel]);
  return (
    <>
      <ul className={styles.grid} aria-label="Recipes">
        {recipes.slice(0, drawn).map((recipe, i) => (
          <RecipeCard key={recipe.id} recipe={recipe} index={i} settled={settled} onOpen={open} />
        ))}
      </ul>
      {more && <div ref={end} aria-hidden="true" />}
    </>
  );
});

/** While they load for the first time: the tags' row and the cards, grey, where they will be. */
function ListLoading() {
  return (
    <Loading label="Loading your recipes…" className={styles.loading}>
      <div className={styles.loadingTags}>
        {["3.5rem", "6rem", "5.5rem", "7rem"].map((width, i) => (
          <Skeleton key={i} width={width} height="var(--control-height)" round />
        ))}
      </div>
      <div className={styles.grid}>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className={styles.loadingCard}>
            <Skeleton height="auto" className={styles.loadingCover} radius="var(--radius-xl)" />
            <Skeleton width={`${80 - ((i * 19) % 35)}%`} height="1rem" />
            <Skeleton width={`${50 - ((i * 7) % 20)}%`} height="0.75rem" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** The focus goes back to a recipe that Undo has put back in the list. */
function useFocusOnReturn(hidden: ReadonlySet<string>, recipes: readonly Recipe[] | null) {
  const before = useRef(hidden);
  useEffect(() => {
    for (const id of before.current)
      if (!hidden.has(id) && recipes?.some((recipe) => recipe.id === id)) focusAfterUndo(id);
    before.current = hidden;
  }, [hidden, recipes]);
}

/**
 * Recipes, the app's one page: what is being cooked now, then all of them, to
 * search (title, tags, ingredients and notes), sort, or see by tag; and the
 * bin. A recipe opens its page (recipe:<id>); New recipe its form.
 */
export function RecipeList() {
  const { userId, recipes, loadError, loadedAt, waiting, reload, hidden, undo } = useRecipes();
  const { openPanel } = useAppView();
  const [visit, change] = useListVisit(userId);
  // Typing goes ahead of the list, which follows when there is time for it.
  const search = useDeferredValue(visit.search);
  const add = () => openPanel("new");
  useAddKey(add);
  useFocusOnReturn(hidden, recipes);

  const shown = useMemo(() => recipes?.filter((recipe) => !hidden.has(recipe.id)) ?? null, [recipes, hidden]);
  const tags = useMemo(() => (shown ? tagsByUse(shown) : []), [shown]);
  // A tag no recipe here has any more (its last one deleted) isn't picked.
  const picked = visit.tag && (tags.find((tag) => fold(tag) === fold(visit.tag!)) ?? null);
  const found = useMemo(
    () =>
      shown &&
      sortRecipes(
        shown.filter((recipe) => (!picked || hasTag(recipe, picked)) && matchesSearch(recipe, search)),
        visit.sort,
      ),
    [shown, picked, search, visit.sort],
  );
  const empty = shown?.length === 0;
  const filtering = !!found && !!shown && (!!picked || !!search.trim());

  return (
    <div className={styles.view}>
      {/* The tab shows which view this is. */}
      <h1 className={ui.srOnly}>Recipes</h1>
      {recipes && <OfflineLine asOf={loadedAt} />}
      {!empty && <Bar onAdd={add} />}
      <div className={styles.list}>
        <ChangeError />
        {loadError && shown && <Alert onRetry={reload}>{loadError}</Alert>}
        {!shown && loadError && <FailedState message="Your recipes couldn’t be loaded." onRetry={reload} />}
        {!shown && !loadError && (waiting ? <OfflineState what="Your recipe book loads" /> : <ListLoading />)}
        <CookingNow recipes={shown} />
        {empty && (
          <Welcome
            icon={<BookIcon />}
            heading="Your recipes, in one place"
            actions={
              <Button variant="go" onClick={add}>
                <PlusIcon />
                Add your first recipe
              </Button>
            }
          >
            Paste a link to one you like, or type in your own. Then cook from it a step at a time, and send what it
            needs to a task list.
          </Welcome>
        )}
        {tags.length > 0 && <Tags tags={tags} picked={picked} onPick={(tag) => change({ tag })} />}
        {/* Always there, so screen readers say what comes in it. */}
        <p className={filtering && found.length ? styles.count : ui.srOnly} aria-live="polite">
          {filtering && `${found.length} of ${countOf(shown.length, "recipe")}`}
        </p>
        {!!found?.length && <Grid key={`${picked}:${visit.sort}:${!!search.trim()}`} recipes={found} />}
        {filtering && !found.length && (
          <EmptyState
            icon={<SearchIcon />}
            text={`No recipes match${search.trim() ? ` “${search.trim()}”` : ""}${picked ? ` in ${picked}` : ""}.`}
          >
            <Button onClick={() => change({ search: "", tag: null })}>Show them all</Button>
          </EmptyState>
        )}
        {shown && (
          <Button variant="quiet" className={styles.openBin} onClick={() => openPanel("bin")}>
            <TrashIcon />
            Bin
          </Button>
        )}
      </div>
      {shown && !empty && <AddButton label="New recipe" undo={undo} onClick={add} />}
    </div>
  );
}
