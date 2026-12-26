"use client";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { newId } from "@/components/common/changes";
import { useOnce } from "@/components/common/form-guards";
import { ChevronDownIcon } from "@/components/common/icons";
import { FormFooter } from "@/components/common/parts";
import { Skeleton } from "@/components/common/States";
import { SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import type { NewTask } from "@/lib/recipe-tasks";
import { countOf, isHeading, scaleIngredient, servingsFactor, type Recipe } from "@/lib/recipe-types";
import { listsQuery, useRecipes, type ListChoice } from "./recipes-data";
import { Sheet } from "./Sheet";
import type { useCooking } from "./useCooking";
import styles from "./Recipes.module.css";

/** The longest title of a task (lib/schemas.ts); a longer ingredient is whole in the task's notes. */
const titleMax = 200;
const listNameMax = 80;
/** A list that sounds like the one for shopping is the one offered first. */
const forShopping = /shop|grocer|supermarket|food|compras|mercearia|supermercado|mercado/i;
const makeNew = "new";

/** What was just sent, for the recipe's page to say, with its Undo. */
export type SentToTasks = { list: ListChoice; tasks: NewTask[] };

/**
 * Sends a recipe's ingredients to one of the group's task lists, or a new one (panel
 * shop:<id>, over the recipe's page): the ones chosen, all but those ticked off
 * to start with, each a task, in the amounts for the servings shown.
 */
export function AddToTasks({
  recipe,
  cooking,
  onSent,
}: {
  recipe: Recipe;
  cooking: ReturnType<typeof useCooking>;
  onSent: (sent: SentToTasks) => void;
}) {
  const { addTasks, newLists } = useRecipes();
  const { closePanel } = useAppView();
  const form = useId();
  const once = useOnce();
  // Loaded with Recipes, and kept (ListsKept): here at once, and offline.
  const loaded = useQuery(listsQuery);
  const known = loaded.data ?? [];
  // With those made here that the server doesn't have yet (no connection).
  const lists = [...known, ...newLists.filter((list) => !known.some(({ id }) => id === list.id))];
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState("Shopping");
  const [left, setLeft] = useState<ReadonlySet<number>>(
    () => new Set(recipe.ingredients.flatMap((_, i) => (cooking.isDone(i) ? [i] : []))),
  );
  const factor = servingsFactor(recipe, cooking.servings);
  const lines = recipe.ingredients.flatMap((line, i) =>
    isHeading(line) ? [] : [{ i, text: scaleIngredient(line, factor) }],
  );
  const chosen = lines.filter(({ i }) => !left.has(i));
  const list = picked ?? (lists.find(({ name }) => forShopping.test(name)) ?? lists[0])?.id ?? makeNew;

  function send() {
    const existing = lists.find(({ id }) => id === list);
    const to: ListChoice = existing
      ? { id: existing.id, name: existing.name, isNew: false }
      : { id: newId(), name: name.trim(), isNew: true };
    const tasks = chosen.map(({ text }) => ({
      id: newId(),
      title: text.length > titleMax ? `${text.slice(0, titleMax - 1).trimEnd()}…` : text,
      notes: text.length > titleMax ? text : "",
    }));
    addTasks(to, tasks);
    onSent({ list: to, tasks });
    closePanel();
  }

  // Asked and not answered yet: the lists would change under a choice made now.
  const waiting = loaded.isPending && loaded.fetchStatus === "fetching";
  return (
    <Sheet
      title="Add to a task list"
      onClose={closePanel}
      foot={
        <FormFooter
          form={form}
          save={`Add ${countOf(chosen.length, "ingredient")}`}
          disabled={waiting || !chosen.length || (list === makeNew && !name.trim())}
        />
      }
    >
      <form
        id={form}
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          // Two quick taps would add everything twice, each with ids of its own.
          once(send);
        }}
      >
        {waiting ? (
          <div className={styles.loadingLists}>
            <SrOnly>
              <span role="status">Loading your lists…</span>
            </SrOnly>
            <Skeleton height="var(--control-height)" radius="var(--radius-md)" />
          </div>
        ) : (
          <label>
            List
            <span className={styles.pick}>
              <select value={list} onChange={(e) => setPicked(e.target.value)}>
                {lists.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
                <option value={makeNew}>New list…</option>
              </select>
              <ChevronDownIcon />
            </span>
          </label>
        )}
        {!waiting && !loaded.data && (
          <p className={ui.muted}>Your lists couldn&rsquo;t be loaded: only a new one can be made for now.</p>
        )}
        {!waiting && list === makeNew && (
          <label>
            The new list&rsquo;s name
            <input value={name} maxLength={listNameMax} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <fieldset className={styles.toBuy}>
          <legend>Ingredients for {countOf(cooking.servings, "serving")}</legend>
          {lines.map(({ i, text }) => (
            <label key={i} className={styles.tickLine}>
              <input
                type="checkbox"
                checked={!left.has(i)}
                onChange={(e) => {
                  const next = new Set(left);
                  if (e.target.checked) next.delete(i);
                  else next.add(i);
                  setLeft(next);
                }}
              />
              <span>{text}</span>
            </label>
          ))}
        </fieldset>
      </form>
    </Sheet>
  );
}
