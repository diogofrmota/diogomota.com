"use client";
import Image from "next/image";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { InlineUndo } from "@/components/common/InlineUndo";
import { ExternalIcon, FlameIcon, PencilIcon, PhotoIcon, TasksIcon, TrashIcon } from "@/components/common/icons";
import { focusAfterDelete } from "@/components/common/refocus";
import { Skeleton, SkeletonRows, Loading } from "@/components/common/States";
import { Alert, Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { shownGroup } from "@/components/planner/shown-group";
import { useAppView } from "@/hooks/useAppView";
import { useWakeLock } from "@/hooks/useWakeLock";
import { binDays, countOf, isHeading, photoSrc, sourceHost, type Recipe } from "@/lib/recipe-types";
import { AddToTasks, type SentToTasks } from "./AddToTasks";
import { cookUndoId } from "./CookMode";
import { IngredientList, Servings } from "./Ingredients";
import { PhotoInput, Photos, usePhotos } from "./Photos";
import { NotFound } from "./PutBack";
import { useRecipes } from "./recipes-data";
import { Sheet } from "./Sheet";
import { StepText, Timers } from "./timers";
import { useCooking } from "./useCooking";
import styles from "./Recipes.module.css";

/** The Undo of the ingredients just sent to a task list. */
const tasksUndoId = (recipeId: string) => `tasks:${recipeId}`;

/** Tasks opens on the list kept here (components/planner/Tasks.tsx): the one just named, not the last one used. */
function openOnList(id: string) {
  try {
    localStorage.setItem("shared-tasks-list", id);
  } catch {
    // It opens on another, with this one among its lists.
  }
}

/** What was sent to a task list, with the way there and its Undo. */
function Sent({ recipeId, sent }: { recipeId: string; sent: SentToTasks }) {
  const { undo } = useRecipes();
  const id = tasksUndoId(recipeId);
  // About this page's group, whichever is open by now in another tab.
  const group = shownGroup();
  const href = group ? `/tasks?group=${encodeURIComponent(group)}` : "/tasks";
  const said = (
    <>
      Added {countOf(sent.tasks.length, "ingredient")} to{" "}
      <Link href={href} className={styles.inlineLink} onClick={() => openOnList(sent.list.id)}>
        {sent.list.name}
      </Link>
      .
    </>
  );
  if (undo.pending?.id !== id)
    return (
      <p role="status" className={styles.sent}>
        {said}
      </p>
    );
  return (
    <InlineUndo undo={undo} id={id}>
      {said}
    </InlineUndo>
  );
}

/** The ingredients, with how many for over them, and under them the way to a task list, and what came of it. */
function Ingredients({
  recipe,
  cooking,
  children,
}: {
  recipe: Recipe;
  cooking: ReturnType<typeof useCooking>;
  children: ReactNode;
}) {
  const { openPanel } = useAppView();
  const heading = useId();
  return (
    <section className={styles.ingredients} aria-labelledby={heading}>
      <div className={styles.sectionHeader}>
        <h3 id={heading}>Ingredients</h3>
        <Servings recipe={recipe} cooking={cooking} />
      </div>
      {recipe.ingredients.length ? (
        <IngredientList recipe={recipe} cooking={cooking} />
      ) : (
        <p className={ui.muted}>None yet. Add them in Edit.</p>
      )}
      {recipe.ingredients.some((line) => !isHeading(line)) && (
        <div className={ui.actions}>
          <Button variant="soft" onClick={() => openPanel(`shop:${recipe.id}`)}>
            <TasksIcon />
            Add to a task list
          </Button>
          {cooking.anyDone && (
            <Button variant="quiet" className={styles.untick} onClick={cooking.untickAll}>
              Untick all
            </Button>
          )}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * A recipe's page (panel recipe:<id>): its cover, its title and where it is from;
 * the ingredients beside the method; notes, tags and photos; Delete recipe last,
 * which closes it with Undo. Cook is always in sight at its foot. One sheet, loading,
 * loaded or gone: another one opened in its place would cover what is open over it (its form).
 */
export function RecipeDialog({ id }: { id: string }) {
  const { find, recipes, loadError, waiting, error, hidden } = useRecipes();
  const { panels, closePanel } = useAppView();
  const [sent, setSent] = useState<SentToTasks | null>(null);
  // Read while cooking, with nobody touching the screen.
  useWakeLock();
  const recipe = hidden.has(id) ? undefined : find(id);
  const known = !!recipes || !!loadError || waiting;
  return (
    <>
      <Sheet
        title={recipe?.title ?? "Recipe"}
        onClose={closePanel}
        wide
        timers={!recipe}
        foot={recipe && <RecipeFoot recipe={recipe} />}
      >
        {recipe ? (
          <RecipePage recipe={recipe} sent={sent} />
        ) : known ? (
          <NotFound
            id={id}
            // A new one the server refused: why, here too (the page's message is behind this).
            why={error || undefined}
          />
        ) : (
          <Loading label="Loading the recipe…">
            <Skeleton height="12rem" radius="var(--radius-xl)" />
            <SkeletonRows rows={6} lines={1} />
          </Loading>
        )}
      </Sheet>
      {recipe && panels.at(-1) === `shop:${id}` && <SendIngredients recipe={recipe} onSent={setSent} />}
    </>
  );
}

/** Cook, or where cooking has got to; over it the timers, and the Undo of Done. */
function RecipeFoot({ recipe }: { recipe: Recipe }) {
  const { userId, undo } = useRecipes();
  const { panels, openPanel } = useAppView();
  const { id, steps } = recipe;
  const step = useCooking(userId, recipe).step ?? 0;
  return (
    <div className={styles.pageFoot}>
      {/* Under cook mode, that has them. */}
      {panels.at(-1) === `recipe:${id}` && <Timers recipeId={id} />}
      <InlineUndo undo={undo} id={cookUndoId(id)}>
        Done cooking. Your place and ticks are cleared.
      </InlineUndo>
      {steps.length ? (
        <Button variant="go" onClick={() => openPanel(`cook:${id}`)}>
          <FlameIcon />
          {step > 0 ? `Continue, step ${step + 1}` : "Cook"}
        </Button>
      ) : (
        <Button variant="go" onClick={() => openPanel(`edit:${id}`)}>
          Add the method
        </Button>
      )}
    </div>
  );
}

/** Add to a task list, over the page. */
function SendIngredients({ recipe, onSent }: { recipe: Recipe; onSent: (sent: SentToTasks | null) => void }) {
  const { userId, undo, removeTasks } = useRecipes();
  const cooking = useCooking(userId, recipe);
  return (
    <AddToTasks
      recipe={recipe}
      cooking={cooking}
      onSent={(next) => {
        onSent(next);
        // Sent already: its Undo takes them off again.
        undo.schedule({
          label: `Added ${countOf(next.tasks.length, "ingredient")} to ${next.list.name}`,
          id: tasksUndoId(recipe.id),
          commit: () => {},
          onUndo: () => {
            removeTasks(next.list, next.tasks);
            onSent(null);
          },
        });
      }}
    />
  );
}

function RecipePage({ recipe, sent }: { recipe: Recipe; sent: SentToTasks | null }) {
  const { userId, remove, undo, error, dismissError } = useRecipes();
  const { closePanel, openPanel } = useAppView();
  const cooking = useCooking(userId, recipe);
  const photos = usePhotos(recipe);
  const { id, steps } = recipe;
  const cover = photos.photos[0];
  const edit = () => openPanel(`edit:${id}`);
  const step = cooking.step ?? 0;
  return (
    <>
      <PhotoInput input={photos.input} upload={photos.upload} />
      <div className={styles.recipeTop}>
        {recipe.sourceUrl && (
          <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer" className={styles.source}>
            <span>{sourceHost(recipe.sourceUrl)}</span>
            <ExternalIcon />
            <SrOnly> (opens in a new tab)</SrOnly>
          </a>
        )}
        <Button variant="quiet" onClick={edit}>
          <PencilIcon />
          Edit
        </Button>
        {!photos.photos.length && photos.saved && (
          <Button variant="quiet" busy={photos.uploading > 0} onClick={() => photos.input.current?.click()}>
            <PhotoIcon />
            {photos.uploading ? "Adding…" : "Add a photo"}
          </Button>
        )}
      </div>
      {/* Why a change was refused: the page's message is behind this. */}
      {error && (
        <Alert className={styles.pageError} onDismiss={dismissError}>
          {error}
        </Alert>
      )}
      <div className={styles.side}>
        {cover && (
          <div className={styles.topCover} style={{ backgroundImage: `url("${photoSrc(cover, "thumb")}")` }}>
            <Image
              src={photoSrc(cover)}
              alt={`Photo of ${recipe.title}`}
              fill
              sizes="(min-width: 48rem) 24rem, 100vw"
              unoptimized
              loading="eager"
            />
          </div>
        )}
        <Ingredients recipe={recipe} cooking={cooking}>
          {sent && <Sent recipeId={id} sent={sent} />}
        </Ingredients>
      </div>
      <section className={styles.method} aria-labelledby={`${id}-method`}>
        <h3 id={`${id}-method`}>Method</h3>
        {steps.length ? (
          <ol className={styles.steps}>
            {steps.map((_, i) => (
              <li key={i} data-now={(step > 0 && i === step) || undefined}>
                <span>
                  {step > 0 && i === step && <SrOnly>You are here: </SrOnly>}
                  <StepText recipe={recipe} step={i} />
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={ui.muted}>No steps yet.</p>
        )}
      </section>
      <div className={styles.after}>
        {recipe.notes && (
          <section className={styles.notes} aria-labelledby={`${id}-notes`}>
            <h3 id={`${id}-notes`}>Notes</h3>
            <p>{recipe.notes}</p>
          </section>
        )}
        {recipe.tags.length > 0 && (
          <ul className={styles.tags} aria-label="Tags">
            {recipe.tags.map((tag) => (
              <li key={tag}>{tag}</li>
            ))}
          </ul>
        )}
        <Photos recipe={recipe} state={photos} />
        <div className={styles.deleteRow}>
          <Button
            variant="remove"
            onClick={() => {
              focusAfterDelete(id);
              closePanel();
              undo.schedule({ label: `Deleted “${recipe.title}”`, id, commit: () => remove(id) });
            }}
          >
            <TrashIcon />
            Delete recipe
          </Button>
          <p className={ui.muted}>It stays in the bin for {binDays} days.</p>
        </div>
      </div>
    </>
  );
}
