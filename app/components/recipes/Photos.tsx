"use client";
import Image from "next/image";
import { useId, useRef, useState, type RefObject } from "react";
import { InlineUndo } from "@/components/common/InlineUndo";
import { PlusIcon, TrashIcon } from "@/components/common/icons";
import { InlineSpinner } from "@/components/common/Spinner";
import { Alert, Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { photoSrc, recipeLimits, type Recipe } from "@/lib/recipe-types";
import { useRecipes } from "./recipes-data";
import styles from "./Recipes.module.css";

/** What a photo waiting for its Undo is called, among the ids hidden meanwhile. */
const photoUndoId = (photoId: string) => `photo:${photoId}`;

/**
 * A recipe's photos, but for one waiting for its Undo, and adding to them. They need
 * the connection, and the recipe saved on the server first.
 */
export function usePhotos(recipe: Recipe) {
  const { addPhoto, isSaved, hidden } = useRecipes();
  const photos = recipe.photos.filter((photo) => !hidden.has(photoUndoId(photo.id)));
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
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
  return { photos, uploading, error, setError, input, saved, room, upload };
}

/** The file picker behind every way to add a photo, once in the page. */
export function PhotoInput({
  input,
  upload,
}: {
  input: RefObject<HTMLInputElement | null>;
  upload: (files: File[]) => Promise<void>;
}) {
  return (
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
}

/** Dropping photos on what has these adds them. */
function useDrop(state: ReturnType<typeof usePhotos>) {
  const [dragging, setDragging] = useState(false);
  return {
    "data-dragging": dragging || undefined,
    onDragOver: (e: React.DragEvent) => {
      if (!state.saved || !e.dataTransfer.types.includes("Files")) return;
      e.preventDefault();
      setDragging(true);
    },
    onDragLeave: () => setDragging(false),
    onDrop: (e: React.DragEvent) => {
      if (!state.saved) return;
      e.preventDefault();
      setDragging(false);
      void state.upload([...e.dataTransfer.files]);
    },
  };
}

/**
 * The photos, after everything that is cooked from: thumbnails, then + for more. One
 * picked shows large, with Make cover and Remove under it, and its Undo. Not
 * there without any: Add a photo is at the top of the page then.
 */
export function Photos({ recipe, state }: { recipe: Recipe; state: ReturnType<typeof usePhotos> }) {
  const { removePhoto, makeCover, undo } = useRecipes();
  const { photos, uploading, error, setError, input, saved, room } = state;
  const [pickedId, setPickedId] = useState<string | null>(null);
  const heading = useId();
  const drop = useDrop(state);
  const picked = photos.find((photo) => photo.id === pickedId);
  const removing = recipe.photos.find((photo) => undo.pending?.id === photoUndoId(photo.id));
  if (!photos.length && !uploading && !removing && !error) return null;
  return (
    <section className={styles.photos} aria-labelledby={heading} {...drop}>
      <h3 id={heading}>Photos</h3>
      {(photos.length > 0 || uploading > 0) && (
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
      )}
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
      {removing && (
        <InlineUndo undo={undo} id={photoUndoId(removing.id)}>
          Photo removed.
        </InlineUndo>
      )}
      {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
    </section>
  );
}
