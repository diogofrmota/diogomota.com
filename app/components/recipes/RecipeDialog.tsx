"use client";
import Image from "next/image";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import {
  ExternalIcon,
  MinusIcon,
  PencilIcon,
  PhotoIcon,
  PlusIcon,
  TasksIcon,
  TrashIcon,
} from "@/components/common/icons";
import { InlineSpinner, Spinner } from "@/components/common/Spinner";
import { Alert, Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { useWakeLock } from "@/hooks/useWakeLock";
import {
  binDays,
  countOf,
  isHeading,
  photoSrc,
  recipeLimits,
  scaleIngredient,
  servingsFactor,
  sourceHost,
  type Recipe,
} from "@/lib/recipe-types";
import { AddToTasks, type SentToTasks } from "./AddToTasks";
import { useRecipes } from "./recipes-data";
import { Sheet } from "./Sheet";
import { useCooking } from "./useCooking";
import styles from "./Recipes.module.css";

/** What a photo waiting for its Undo is called, among the ids hidden meanwhile (RecipesApp keeps its message in here). */
export const photoUndoId = (photoId: string) => `photo:${photoId}`;
/** The same for the ingredients just sent to a task list. */
export const tasksUndoId = (recipeId: string) => `tasks:${recipeId}`;

/** The cover, across the top: low enough on a phone that the ingredients are in sight under it. */
function Cover({ recipe }: { recipe: Recipe }) {
  const { hidden } = useRecipes();
  const cover = recipe.photos.find((photo) => !hidden.has(photoUndoId(photo.id)));
  if (!cover) return null;
  return (
    <a href={photoSrc(cover)} target="_blank" rel="noopener noreferrer" className={styles.topCover}>
      <Image
        src={photoSrc(cover)}
        alt={`Photo of ${recipe.title}`}
        fill
        sizes="(min-width: 48rem) 56rem, 100vw"
        unoptimized
        loading="eager"
      />
      <SrOnly> (full size, opens in a new tab)</SrOnly>
    </a>
  );
}

/**
 * A recipe's photos, after everything that is cooked from: thumbnails, then Add a
 * photo. One picked shows large, with Make cover and Remove under it. Photos need
 * the connection, and the recipe saved on the server first. A photo removed
 * waits for its Undo, which is here (the dialog is modal: the page's Undo
 * message behind it can't be reached until it closes).
 */
function Photos({ recipe }: { recipe: Recipe }) {
  const { addPhoto, removePhoto, makeCover, isSaved, undo, hidden } = useRecipes();
  const photos = recipe.photos.filter((photo) => !hidden.has(photoUndoId(photo.id)));
  const removing = recipe.photos.some((photo) => undo.pending?.id === photoUndoId(photo.id));
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const heading = useId();
  const picked = photos.find((photo) => photo.id === pickedId);
  const saved = isSaved(recipe.id);
  const room = recipeLimits.photos - photos.length - uploading;

  async function upload(files: File[]) {
    setError("");
    if (!saved) return;
    // Some systems give no type for an iPhone's photo (HEIC): tried, and said why if it can't be opened.
    const chosen = files.filter((file) => !file.type || file.type.startsWith("image/"));
    const images = chosen.slice(0, Math.max(0, room));
    if (!images.length) {
      setError(
        files.length && room > 0
          ? "Choose a photo: a JPEG, PNG or WebP."
          : `A recipe can have up to ${recipeLimits.photos} photos.`,
      );
      return;
    }
    // Said at once, and kept unless one of them fails (which matters more).
    if (images.length < chosen.length)
      setError(
        `Only ${images.length} of the ${chosen.length} photos ${images.length === 1 ? "is" : "are"} added: a recipe can have up to ${recipeLimits.photos}.`,
      );
    for (const file of images) {
      setUploading((n) => n + 1);
      try {
        await addPhoto(recipe.id, file);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  const choose = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      multiple
      hidden
      aria-label="Add a photo"
      onChange={(e) => {
        void upload([...(e.target.files ?? [])]);
        e.target.value = "";
      }}
    />
  );
  const dropHandlers = {
    onDragOver: (e: React.DragEvent) => {
      if (!saved || !e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: React.DragEvent) => {
      if (!saved) return;
      e.preventDefault();
      setDragging(false);
      void upload([...e.dataTransfer.files]);
    },
  };
  const notSaved = !saved && (
    <p className={ui.note}>Photos can be added once the recipe is saved, with a connection.</p>
  );
  const failed = error && <Alert onDismiss={() => setError("")}>{error}</Alert>;
  const removed = removing && (
    <div role="status" className={styles.photoRemoved} {...undo.hold}>
      Photo removed.
      <Button variant="quiet" onClick={undo.undo}>
        Undo
      </Button>
    </div>
  );

  if (!photos.length && !uploading)
    return (
      <section className={styles.photos} aria-labelledby={heading}>
        <h3 id={heading}>Photos</h3>
        {choose}
        <button
          type="button"
          className={styles.dropZone}
          data-dragging={dragging || undefined}
          disabled={!saved}
          onClick={() => input.current?.click()}
          {...dropHandlers}
        >
          <PhotoIcon />
          <span className={styles.dropTitle}>Add a photo</span>
          <span className={styles.dropHint}>Drop one here, or choose it</span>
        </button>
        {removed}
        {notSaved}
        {failed}
      </section>
    );

  return (
    <section
      className={styles.photos}
      aria-labelledby={heading}
      data-dragging={dragging || undefined}
      {...dropHandlers}
    >
      <h3 id={heading}>Photos</h3>
      {choose}
      <ul className={styles.thumbs} aria-label="Photos" data-scrolls-sideways>
        {photos.map((photo, i) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-pressed={photo === picked}
              aria-label={`Photo ${i + 1}${i === 0 ? " (cover)" : ""}`}
              onClick={() => setPickedId(photo === picked ? null : photo.id)}
            >
              <Image src={photoSrc(photo, "thumb")} alt="" fill sizes="5rem" unoptimized loading="eager" />
            </button>
          </li>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <li key={`uploading-${i}`}>
            <span className={styles.thumbUploading} role="status">
              <InlineSpinner />
              <SrOnly>Adding the photo…</SrOnly>
            </span>
          </li>
        ))}
        {room > 0 && (
          <li>
            <button
              type="button"
              className={styles.addThumb}
              disabled={!saved}
              aria-label="Add a photo"
              onClick={() => input.current?.click()}
            >
              <PlusIcon />
            </button>
          </li>
        )}
      </ul>
      {picked && (
        <figure className={styles.picked}>
          <a href={photoSrc(picked)} target="_blank" rel="noopener noreferrer" className={styles.photo}>
            <Image
              src={photoSrc(picked)}
              alt={`Photo ${photos.indexOf(picked) + 1} of ${recipe.title}`}
              fill
              sizes="(min-width: 48rem) 56rem, 100vw"
              unoptimized
              loading="eager"
            />
            <SrOnly> (full size, opens in a new tab)</SrOnly>
          </a>
          <figcaption className={ui.actions}>
            {picked !== photos[0] && (
              <Button onClick={() => makeCover(picked.id).catch((err: Error) => setError(err.message))}>
                Make cover
              </Button>
            )}
            <Button
              variant="remove"
              onClick={() => {
                setPickedId(null);
                undo.schedule({
                  label: "Removed a photo",
                  id: photoUndoId(picked.id),
                  commit: () => removePhoto(picked.id),
                });
              }}
            >
              <TrashIcon />
              Remove photo
            </Button>
          </figcaption>
        </figure>
      )}
      {removed}
      {notSaved}
      {failed}
    </section>
  );
}

/** Servings, with − and + (1 to 100): the ingredients are scaled to them. */
function Servings({ value, written, onChange }: { value: number; written: number; onChange: (n: number) => void }) {
  const id = useId();
  return (
    <div className={styles.servings} role="group" aria-labelledby={id}>
      <span id={id}>Servings</span>
      <button type="button" aria-label="Fewer servings" disabled={value <= 1} onClick={() => onChange(value - 1)}>
        <MinusIcon />
      </button>
      <output aria-live="polite">{value}</output>
      <button
        type="button"
        aria-label="More servings"
        disabled={value >= recipeLimits.servings}
        onClick={() => onChange(value + 1)}
      >
        <PlusIcon />
      </button>
      {value !== written && (
        <button type="button" className={styles.reset} onClick={() => onChange(written)}>
          Reset to {written}
        </button>
      )}
    </div>
  );
}

/**
 * The ingredients, scaled to the servings chosen, each to tick off as it goes in;
 * headings ("For the sauce:") as headings. Both are kept on this device (useCooking).
 * Then Add to a task list, and what came of it.
 */
function Ingredients({
  recipe,
  cooking,
  sent,
}: {
  recipe: Recipe;
  cooking: ReturnType<typeof useCooking>;
  sent: SentToTasks | null;
}) {
  const { undo } = useRecipes();
  const { openPanel } = useAppView();
  const { servings, setServings } = cooking;
  const factor = servingsFactor(recipe, servings);
  const lines = recipe.ingredients.map((line) => ({
    heading: isHeading(line),
    text: scaleIngredient(line, factor),
  }));
  const heading = useId();

  return (
    <section className={styles.ingredients} aria-labelledby={heading}>
      <div className={styles.sectionHeader}>
        <h3 id={heading}>Ingredients</h3>
        <Servings value={servings} written={recipe.servings} onChange={setServings} />
      </div>
      {!lines.length ? (
        <p className={ui.muted}>No ingredients yet. Edit the recipe to add them.</p>
      ) : (
        <ul className={styles.ingredientList}>
          {lines.map(({ heading: isHead, text }, i) =>
            isHead ? (
              <li key={i} className={styles.ingredientHeading}>
                {text.slice(0, -1)}
              </li>
            ) : (
              <li key={i}>
                <label className={styles.tickLine}>
                  <input
                    type="checkbox"
                    checked={cooking.isDone(i)}
                    onChange={(e) => cooking.tick(i, e.target.checked)}
                  />
                  <span>{text}</span>
                </label>
              </li>
            ),
          )}
        </ul>
      )}
      {lines.some((line) => !line.heading) && (
        <div className={ui.actions}>
          <Button onClick={() => openPanel(`shop:${recipe.id}`)}>
            <TasksIcon />
            Add to a task list
          </Button>
          {cooking.anyDone && (
            <Button variant="quiet" onClick={cooking.untickAll}>
              Untick all
            </Button>
          )}
        </div>
      )}
      {sent && (
        <div role="status" className={styles.sent} {...undo.hold}>
          <span>
            Added {countOf(sent.ids.length, "ingredient")} to{" "}
            <Link href="/tasks" className={styles.inlineLink}>
              {sent.list.name}
            </Link>
            .
          </span>
          {undo.pending?.id === tasksUndoId(recipe.id) && (
            <Button variant="quiet" onClick={undo.undo}>
              Undo
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * A recipe's page (panel recipe:<id>): its cover, title, where it's from and Edit;
 * the ingredients (scaled to the servings chosen) beside the method; notes, tags
 * and photos; and Delete recipe, which closes it with Undo.
 */
export function RecipeDialog({ id, userId }: { id: string; userId: string }) {
  const { find, recipes, loadError, error, hidden } = useRecipes();
  const { closePanel } = useAppView();
  // Read while cooking, with nobody touching the screen.
  useWakeLock();
  const recipe = hidden.has(id) ? undefined : find(id);
  if (recipe) return <RecipePage recipe={recipe} userId={userId} />;
  return (
    <Sheet title={recipes || loadError ? "Recipe not found" : "Recipe"} onClose={closePanel}>
      {recipes || loadError ? (
        // A new one the server refused: why, here too (the page's message is behind this).
        <p className={ui.muted}>
          {loadError || error || "It may have been deleted, on this device or another. The bin has it for a while."}
        </p>
      ) : (
        <Spinner label="Loading the recipe…" />
      )}
    </Sheet>
  );
}

function RecipePage({ recipe, userId }: { recipe: Recipe; userId: string }) {
  const { remove, undo, error, dismissError, removeTasks } = useRecipes();
  const { panels, closePanel, openPanel } = useAppView();
  const cooking = useCooking(userId, recipe);
  const [sent, setSent] = useState<SentToTasks | null>(null);
  const { id, steps } = recipe;
  return (
    <>
      <Sheet title={recipe.title} onClose={closePanel} wide>
        {/* Why a change was refused: the page's message is behind this. */}
        {error && (
          <Alert className={styles.pageError} onDismiss={dismissError}>
            {error}
          </Alert>
        )}
        <Cover recipe={recipe} />
        <div className={styles.recipeTop}>
          <p className={styles.recipeMeta}>
            <span>Serves {recipe.servings}</span>
            {recipe.sourceUrl && (
              <span>
                From{" "}
                <a href={recipe.sourceUrl} target="_blank" rel="noopener noreferrer" className={styles.source}>
                  {sourceHost(recipe.sourceUrl)}
                  <ExternalIcon />
                  <SrOnly> (opens in a new tab)</SrOnly>
                </a>
              </span>
            )}
          </p>
          <Button onClick={() => openPanel(`edit:${id}`)}>
            <PencilIcon />
            Edit
          </Button>
        </div>
        <div className={styles.columns}>
          <Ingredients recipe={recipe} cooking={cooking} sent={sent} />
          <section className={styles.method} aria-labelledby={`${id}-method`}>
            <h3 id={`${id}-method`}>Method</h3>
            {steps.length ? (
              <ol className={styles.steps}>
                {steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            ) : (
              <p className={ui.muted}>No steps yet. Edit the recipe to add them.</p>
            )}
          </section>
        </div>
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
        <Photos recipe={recipe} />
        <div className={styles.deleteRow}>
          <Button
            variant="remove"
            onClick={() => {
              closePanel();
              undo.schedule({ label: `Deleted “${recipe.title}”`, id, commit: () => remove(id) });
            }}
          >
            <TrashIcon />
            Delete recipe
          </Button>
          <p className={ui.muted}>It stays in the bin for {binDays} days.</p>
        </div>
      </Sheet>
      {panels.at(-1) === `shop:${id}` && (
        <AddToTasks
          recipe={recipe}
          cooking={cooking}
          onSent={(next) => {
            setSent(next);
            // Sent already: its Undo takes them off again.
            undo.schedule({
              label: `Added ${countOf(next.ids.length, "ingredient")} to ${next.list.name}`,
              id: tasksUndoId(id),
              commit: () => {},
              onUndo: () => {
                removeTasks(next.list, next.ids);
                setSent(null);
              },
            });
          }}
        />
      )}
    </>
  );
}
