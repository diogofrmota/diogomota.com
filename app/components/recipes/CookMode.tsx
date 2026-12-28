"use client";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { throwConfetti } from "@/components/common/confetti";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, ChevronUpIcon, TasksIcon } from "@/components/common/icons";
import { Sheet } from "@/components/common/Sheet";
import { Loading, SkeletonRows } from "@/components/common/States";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { useMedia } from "@/hooks/useMedia";
import { binDays, type Recipe } from "@/lib/recipe-types";
import { IngredientList, Servings } from "./Ingredients";
import { NotFound, PutBack } from "./PutBack";
import { useRecipes } from "./recipes-data";
import { Sheet as RecipeSheet } from "./Sheet";
import { StepText, Timers } from "./timers";
import { stopCooking, useCooking } from "./useCooking";
import { useScreenOn } from "./useScreenOn";
import styles from "./Cook.module.css";

/** The Undo of Done, and of the card's ×: what they cleared is hidden nowhere, but says so where it was. */
export const cookUndoId = (recipeId: string) => `cook:${recipeId}`;

/** Sooner than this after one step, in ms, the next press is a knuckle that bounced, not another step. */
const bounceMs = 350;

/**
 * Cook mode (panel cook:<id>): the whole screen for one step at a time, read from
 * across the worktop, with Back and Next for a knuckle. The step, the servings and
 * the ticks are kept on this device (useCooking), so going back, a reload or the
 * phone locking lose nothing. Someone changing the recipe meanwhile, or deleting it,
 * doesn't take it away from who is cooking it: it says so, on the same step.
 */
export function CookMode({ id }: { id: string }) {
  const { find, recipes, loadError, waiting, hidden } = useRecipes();
  const { closePanel } = useAppView();
  const found = hidden.has(id) ? undefined : find(id);
  const [last, setLast] = useState(found);
  if (found && found !== last) setLast(found);
  const recipe = found ?? last;
  if (recipe?.steps.length) return <Cooking recipe={recipe} deleted={!found && !!recipes} />;
  const known = recipes || loadError || waiting;
  return (
    <RecipeSheet title={recipe?.title ?? "Recipe"} onClose={closePanel} timers={false} foot={<Timers />}>
      {recipe ? (
        <p className={ui.muted}>It has no method to cook from. Add its steps in Edit.</p>
      ) : known ? (
        <NotFound id={id} />
      ) : (
        <Loading label="Loading the recipe…">
          <SkeletonRows rows={4} lines={1} lead={false} />
        </Loading>
      )}
    </RecipeSheet>
  );
}

function Cooking({ recipe, deleted }: { recipe: Recipe; deleted: boolean }) {
  const { userId, undo } = useRecipes();
  const { closePanel } = useAppView();
  const cooking = useCooking(userId, recipe);
  const screenOn = useScreenOn();
  // Room for the ingredients beside the step; on a narrow screen they open under it.
  const wide = useMedia("(min-width: 44rem)");
  const [showing, setShowing] = useState(false);
  const [direction, setDirection] = useState<"on" | "back" | null>(null);
  const movedAt = useRef(0);
  const area = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { id, steps } = recipe;
  const step = cooking.step ?? 0;
  const isLast = step === steps.length - 1;
  const lines = recipe.ingredients.length;

  // From here on it is being cooked: what someone changes in it is said.
  const begin = useEffectEvent(() => {
    if (cooking.step === null) cooking.goTo(0);
  });
  useEffect(() => begin(), []);

  function move(by: 1 | -1) {
    const now = performance.now();
    if (now - movedAt.current < bounceMs) return;
    if (by < 0 && step === 0) return;
    movedAt.current = now;
    if (by > 0 && isLast) {
      const putBack = stopCooking(userId, recipe);
      throwConfetti();
      undo.schedule({
        id: cookUndoId(id),
        label: `Finished “${recipe.title}”`,
        commit: () => {},
        onUndo: putBack,
      });
      return closePanel();
    }
    setDirection(by > 0 ? "on" : "back");
    cooking.goTo(step + by);
    // Each step from its first word.
    area.current?.closest("[data-kind=full] > div")?.scrollTo(0, 0);
    area.current?.scrollTo(0, 0);
  }
  const onArrow = useEffectEvent((event: KeyboardEvent) => {
    if (event.repeat || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    if ((event.target as Element).closest?.("select, textarea, input:not([type=checkbox])")) return;
    event.preventDefault();
    // Never Done from a key: that is a button to mean.
    if (event.key === "ArrowRight" && isLast) return;
    move(event.key === "ArrowRight" ? 1 : -1);
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => onArrow(event);
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);

  // Opened under it, the list takes room from the step: with large text, all of it but for the top of the page.
  const stepText = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const text = stepText.current;
    const page = text?.closest("[data-kind=full] > div");
    if (!showing || !text || !page) return;
    const inSight = page.getBoundingClientRect().bottom - text.getBoundingClientRect().top;
    if (inSight < 3 * parseFloat(getComputedStyle(text.lastElementChild!).fontSize))
      text.scrollIntoView({ block: "start" });
  }, [showing]);

  const ingredients = (
    <section id={listId} className={styles.ingredients} aria-label="Ingredients">
      <Servings recipe={recipe} cooking={cooking} />
      <IngredientList recipe={recipe} cooking={cooking} />
    </section>
  );
  return (
    <Sheet
      full
      title={recipe.title}
      onClose={closePanel}
      styles={cookSheet}
      foot={
        <div className={styles.foot}>
          <Timers recipeId={id} />
          {!wide && showing && ingredients}
          <div className={styles.controls} data-with-list={(!wide && lines > 0) || undefined}>
            {!wide && lines > 0 && (
              <button
                type="button"
                className={styles.listButton}
                aria-expanded={showing}
                aria-controls={showing ? listId : undefined}
                onClick={() => setShowing(!showing)}
              >
                <TasksIcon />
                <span>Ingredients</span>
                <ChevronUpIcon />
              </button>
            )}
            {/* Not disabled on the first step: the focus would be lost on coming back to it. */}
            <button
              type="button"
              className={styles.back}
              aria-disabled={step === 0 || undefined}
              onClick={() => move(-1)}
            >
              <ChevronLeftIcon />
              <span>Back</span>
            </button>
            <button type="button" className={styles.next} onClick={() => move(1)}>
              <span>{isLast ? "Done" : "Next"}</span>
              {isLast ? <CheckIcon /> : <ChevronRightIcon />}
            </button>
          </div>
        </div>
      }
    >
      <div className={styles.columns} data-wide={wide || undefined}>
        {wide && lines > 0 && ingredients}
        <div ref={area} className={styles.stepArea}>
          <div className={styles.progress}>
            <p className={styles.where} aria-hidden="true">
              Step {step + 1} <span>of {steps.length}</span>
            </p>
            {screenOn !== null && (
              <p className={styles.screen}>{screenOn ? "Screen stays on" : "Your screen may turn off"}</p>
            )}
            <span className={styles.bar} aria-hidden="true">
              <span style={{ scale: `${(step + 1) / steps.length} 1` }} />
            </span>
          </div>
          {(deleted || cooking.changed) && (
            <div className={styles.changed}>
              <span role="status">
                {deleted
                  ? `This recipe has just been deleted. You can finish cooking it here; it stays in the bin for ${binDays} days.`
                  : cooking.changed}
              </span>
              {deleted ? (
                <PutBack id={id} />
              ) : (
                <Button variant="quiet" onClick={() => cooking.goTo(step)}>
                  OK
                </Button>
              )}
            </div>
          )}
          <div ref={stepText} aria-live="polite" aria-atomic="true">
            <p className={ui.srOnly}>
              Step {step + 1} of {steps.length}
            </p>
            <p key={step} className={styles.step} data-direction={direction ?? undefined}>
              <StepText recipe={recipe} step={step} />
            </p>
          </div>
          <p className={styles.after}>
            {isLast ? (
              "The last step."
            ) : (
              <>
                <strong>Next</strong> {steps[step + 1]}
              </>
            )}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

const cookSheet = {
  dialogBody: styles.sheetBody,
  dialogHeader: styles.sheetHeader,
  dialogFoot: styles.sheetFoot,
};
