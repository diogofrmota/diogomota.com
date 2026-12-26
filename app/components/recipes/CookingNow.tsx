"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CloseIcon } from "@/components/common/icons";
import { IconButton } from "@/components/common/parts";
import { Button } from "@/components/common/ui";
import { NextCard } from "@/components/planner/parts/layout";
import { useAppView } from "@/hooks/useAppView";
import { findStep } from "@/lib/recipe-cooking";
import { clock } from "@/lib/recipe-times";
import type { Recipe } from "@/lib/recipe-types";
import { SmallCover } from "./RecipeCard";
import { cookUndoId } from "./CookMode";
import { useRecipes } from "./recipes-data";
import { leftOf, TimerPill, useNow, useTimers } from "./timers";
import { stopCooking, useStepsKept } from "./useCooking";
import styles from "./Recipes.module.css";

/** More than this at once, and they would be the list. */
const most = 3;

/** What is being cooked: the recipes past their first step, or with a timer, the last touched first. */
export function useCookingNow(recipes: readonly Recipe[] | null) {
  const { userId } = useRecipes();
  const steps = useStepsKept(userId);
  const timers = useTimers();
  return useMemo(() => {
    if (!recipes || (!steps.size && !timers.length)) return [];
    return recipes
      .flatMap((recipe) => {
        const kept = steps.get(recipe.id);
        const step = kept && recipe.steps.length ? findStep(kept.step, recipe.steps).n : 0;
        const timer = timers.find(({ recipeId }) => recipeId === recipe.id);
        return step > 0 || timer ? [{ recipe, step, timer, at: kept?.at ?? 0 }] : [];
      })
      .sort((a, b) => b.at - a.at)
      .slice(0, most);
  }, [recipes, steps, timers]);
}

/**
 * Cooking now, first on the page: each recipe with a step or a timer kept here, and
 * Continue. The × is for one that wasn't really: its place goes, with Undo. Once they
 * are scrolled out of sight, a timer goes on as a pill at the bottom.
 */
export function CookingNow({ recipes }: { recipes: readonly Recipe[] | null }) {
  const { userId, undo } = useRecipes();
  const { openPanel } = useAppView();
  const cooking = useCookingNow(recipes);
  const now = useNow(cooking.some(({ timer }) => timer));
  const place = useRef<HTMLDivElement>(null);
  const [inSight, setInSight] = useState(false);
  const any = cooking.length > 0;
  useEffect(() => {
    if (!any) return;
    const watch = new IntersectionObserver(([entry]) => setInSight(entry.isIntersecting), { threshold: 0.5 });
    watch.observe(place.current!);
    return () => watch.disconnect();
  }, [any]);
  return (
    <>
      {any && (
        <div ref={place} className={styles.cookingNow}>
          {cooking.map(({ recipe, step, timer }) => {
            const left = timer && leftOf(timer, now);
            return (
              <NextCard
                key={recipe.id}
                label={`Cooking now: ${recipe.title}`}
                overline="Cooking now"
                title={recipe.title}
                facts={[
                  <>
                    {`Step ${step + 1} of ${recipe.steps.length}`}
                    {timer && (
                      <strong className={styles.cookingTimer}>
                        {left ? ` · ${clock(left)} left` : " · Time’s up"}
                      </strong>
                    )}
                  </>,
                ]}
                people={<SmallCover recipe={recipe} />}
                action={
                  <>
                    <Button variant="go" onClick={() => openPanel(`cook:${recipe.id}`)}>
                      Continue
                    </Button>
                    {!timer && (
                      <IconButton
                        label={`Stop cooking ${recipe.title}`}
                        onClick={() => {
                          const putBack = stopCooking(userId, recipe);
                          undo.schedule({
                            id: cookUndoId(recipe.id),
                            label: `Stopped cooking “${recipe.title}”`,
                            commit: () => {},
                            onUndo: putBack,
                          });
                        }}
                      >
                        <CloseIcon />
                      </IconButton>
                    )}
                  </>
                }
                onOpen={() => openPanel(`cook:${recipe.id}`)}
              />
            );
          })}
        </div>
      )}
      {!(any && inSight) && <TimerPill raised={!!undo.pending} />}
    </>
  );
}
