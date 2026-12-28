"use client";
import { Fragment } from "react";
import { HeartIcon, MoreIcon } from "@/components/common/icons";
import { successPulse } from "@/components/common/motion";
import type { useLongPress } from "@/components/shows/LibraryGrid";
import type { Anchor } from "@/components/shows/QuickActions";
import cardStyles from "./Cards.module.css";
import styles from "./ProgressCard.module.css";

/** The list ProgressCards go in (LibrarySection, `wide`). */
export const progressListClass = styles.list;

/**
 * A title or book in progress, as a wide card: its poster, where the user is in
 * it, how much is left, and the next thing to do with one tap (`action`), or
 * what it waits for (`waiting`). As the grids' cards, its button is the poster
 * and the title and covers the rest, a long press or a right click opens its
 * quick actions, and so does ⋯, there with a mouse and for screen readers.
 */
export function ProgressCard({
  title,
  label,
  poster,
  isFavourite = false,
  facts,
  share,
  note,
  action,
  waiting,
  onOpen,
  longPress,
  onActions,
}: {
  title: string;
  /** Names the card: what it shows, in words. */
  label: string;
  poster: React.ReactNode;
  isFavourite?: boolean;
  /** Under the title, a dot between them. */
  facts: readonly string[];
  /** How far, 0 to 1; without, there is no saying (a movie). */
  share?: number;
  /** Under the bar: "5 episodes left". */
  note?: string;
  /** The next thing to do: its icon, what is under it, and its whole name, with that in it. */
  action?: {
    icon: React.ReactNode;
    caption: string;
    label: string;
    onClick: (anchor: Anchor) => void;
    opens?: boolean;
  };
  /** Nothing to do yet: why, instead of the action. Decorative: the label says it. */
  waiting?: { icon: React.ReactNode; caption: string };
  onOpen: () => void;
  longPress: ReturnType<typeof useLongPress>;
  onActions: (anchor: Anchor) => void;
}) {
  return (
    <div className={styles.card} data-waiting={!!waiting || undefined}>
      <button type="button" className={styles.open} aria-label={label} onClick={onOpen} {...longPress}>
        <span className={styles.art}>
          {poster}
          {isFavourite && (
            <span className={styles.heart} aria-hidden="true">
              <HeartIcon filled />
            </span>
          )}
        </span>
        <span className={styles.title}>{title}</span>
      </button>
      {/* One text, but each fact unbroken. */}
      <span className={styles.meta}>
        {facts.map((fact, i) => (
          <Fragment key={i}>
            {i > 0 && " "}
            <span>{i < facts.length - 1 ? `${fact} ·` : fact}</span>
          </Fragment>
        ))}
      </span>
      {share !== undefined && (
        <span className={styles.bar} aria-hidden="true">
          <span
            className={styles.fill}
            data-testid="progress-line"
            style={{ "--share": share } as React.CSSProperties}
          />
        </span>
      )}
      {note && <span className={styles.note}>{note}</span>}
      {action ? (
        <button
          type="button"
          className={styles.action}
          aria-label={action.label}
          aria-haspopup={action.opens ? "dialog" : undefined}
          onClick={(event) => {
            if (!action.opens) {
              successPulse(event.currentTarget.firstElementChild);
              // Felt too, where the phone can: a short one, as a key's.
              navigator.vibrate?.(10);
            }
            action.onClick(event.currentTarget.getBoundingClientRect());
          }}
        >
          <span className={styles.mark}>{action.icon}</span>
          {action.caption}
        </button>
      ) : (
        waiting && (
          <span className={styles.wait} aria-hidden="true">
            <span className={styles.mark}>{waiting.icon}</span>
            {waiting.caption}
          </span>
        )
      )}
      <button
        type="button"
        className={`${cardStyles.cardMenu} ${styles.menu}`}
        aria-label={`Quick actions for ${title}`}
        aria-haspopup="dialog"
        onClick={(event) => onActions(event.currentTarget.getBoundingClientRect())}
      >
        <MoreIcon />
      </button>
    </div>
  );
}

/** Grey cards in place of them while they load. */
export function ProgressSkeleton({ count }: { count: number }) {
  const grey = cardStyles.skeleton;
  return (
    <ul className={styles.list} aria-hidden="true" data-testid="skeleton">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <div className={styles.card}>
            <span className={styles.art}>
              <span className={`${cardStyles.poster} ${grey}`} />
            </span>
            <span className={`${styles.title} ${styles.skeletonText} ${grey}`} style={{ width: "75%" }} />
            <span className={`${styles.meta} ${styles.skeletonText} ${grey}`} style={{ width: "45%", marginTop: 8 }} />
            <span className={styles.bar} />
            <span className={`${styles.skeletonMark} ${grey}`} />
          </div>
        </li>
      ))}
    </ul>
  );
}
