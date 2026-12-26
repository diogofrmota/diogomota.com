"use client";
import Image from "next/image";
import { memo } from "react";
import { stagger } from "@/components/common/motion";
import { markOf } from "@/lib/recipe-cooking";
import { photoSrc, type Recipe } from "@/lib/recipe-types";
import styles from "./Recipes.module.css";

/** How many tints a cover without a photo comes in (Recipes.module.css, data-tint). */
const tints = 6;
/** The one of a recipe: from its id, so it never changes, whatever it is called. */
export const tintOf = (id: string) => parseInt(markOf(id), 36) % tints;

/** A recipe's picture, small: its cover, or the first letter of its title on its tint. Decorative: its title is beside it. */
export function SmallCover({ recipe }: { recipe: Recipe }) {
  const cover = recipe.photos[0];
  return (
    <span className={styles.smallCover} data-tint={cover ? undefined : tintOf(recipe.id)} aria-hidden="true">
      {cover ? (
        <Image src={photoSrc(cover, "thumb")} alt="" fill sizes="5rem" unoptimized loading="eager" />
      ) : (
        firstLetter(recipe.title)
      )}
    </span>
  );
}

const firstLetter = (title: string) => (Array.from(title.replace(/[^\p{L}\p{N}]+/gu, ""))[0] ?? "").toLocaleUpperCase();

/**
 * A recipe in the list: its photo with its title under it; without one, the title
 * itself is the cover, large, on a quiet tint of the recipe's own, as tall as its
 * neighbour with a photo. Its tags are under both. Memoised: with a thousand of
 * them, only the ones that change are drawn again.
 */
export const RecipeCard = memo(function RecipeCard({
  recipe,
  index,
  settled,
  onOpen,
}: {
  recipe: Recipe;
  index: number;
  settled: boolean;
  onOpen: (id: string) => void;
}) {
  const cover = recipe.photos[0];
  const isLong = recipe.title.length > 36;
  return (
    <li className={styles.cardItem} data-row={recipe.id} style={stagger(index, settled)}>
      <button type="button" className={styles.card} onClick={() => onOpen(recipe.id)}>
        {cover ? (
          <>
            <span className={styles.cover}>
              <Image
                src={photoSrc(cover, "thumb")}
                alt=""
                fill
                sizes="(min-width: 48rem) 16rem, 50vw"
                unoptimized
                // The first rows are on the screen as it opens.
                loading={index < 8 ? "eager" : "lazy"}
              />
            </span>
            <span className={styles.cardTitle}>{recipe.title}</span>
          </>
        ) : (
          <span className={styles.titleCover} data-tint={tintOf(recipe.id)}>
            {/* A long title takes its room. */}
            {!isLong && (
              <span className={styles.letter} aria-hidden="true">
                {firstLetter(recipe.title)}
              </span>
            )}
            <span className={styles.cardTitleLarge} data-long={isLong || undefined}>
              {recipe.title}
            </span>
          </span>
        )}
        {recipe.tags.length > 0 && <span className={styles.cardTags}>{recipe.tags.join(" · ")}</span>}
      </button>
    </li>
  );
});
