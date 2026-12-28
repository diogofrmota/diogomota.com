"use client";
import { CloseIcon } from "@/components/common/icons";
import { TitleTiles } from "@/components/social/TitleSocial";
import { stopAsking } from "@/components/trackers/asked";
import { titleKey, type LibraryItem } from "@/lib/show-types";
import styles from "./HowWasIt.module.css";

/** In the place of the card of what was just finished: a thumb, a favourite, or a friend to recommend it to. */
export function HowWasIt({ item }: { item: LibraryItem }) {
  return (
    <div className={styles.card} role="group" aria-label={`How was ${item.title}?`}>
      <div className={styles.head}>
        <strong>How was {item.title}?</strong>
        <button
          type="button"
          className={styles.close}
          aria-label={`Close: how was ${item.title}?`}
          onClick={() => stopAsking(titleKey(item))}
        >
          <CloseIcon />
        </button>
      </div>
      <TitleTiles title={item} item={item} />
    </div>
  );
}
