"use client";
import { ChevronRightIcon, PlusIcon } from "@/components/common/icons";
import { AddMark } from "@/components/shows/AddToLibrary";
import cardStyles from "./Cards.module.css";
import chooserStyles from "./Chooser.module.css";
import styles from "./Discover.module.css";

/**
 * How a title or book to find is drawn:
 * - `poster`: its poster, with the title and the facts under it (a row, a grid);
 * - `lead`: a wide card on its poster's colors, the first few of a page's first row;
 * - `message`: what a friend sent, as they said it, with the title under it;
 * - `line`: a small poster with the title and the facts beside it (search results).
 */
export type CardLook = "poster" | "lead" | "message" | "line";

/** The + on a card, or once it's in the library, the tick. Without one, the card only opens. */
type AddButton = {
  ref: React.Ref<HTMLButtonElement>;
  label: string;
  added: boolean;
  busy: boolean;
  onPress: (button: HTMLButtonElement) => void;
};

/**
 * A movie, TV show or book in Discover and in search, in one of its looks. The
 * card's button is its poster and title; the facts are outside it but covered
 * by it, so a tap there opens the card too (Cards.module.css). Its label says
 * the facts in words, and what a control shows has to be in its label, in
 * order, for speech input (WCAG 2.5.3). Cards fade in one after another (--i,
 * their place in the list).
 */
export function MediaCard({
  look,
  index,
  label,
  title,
  facts,
  status,
  note,
  message,
  error,
  picture,
  backdrop,
  onPoster,
  add,
  chooser,
  onOpen,
}: {
  look: CardLook;
  index: number;
  label: string;
  title: string;
  facts: string;
  /** Its status or shelf, in words, where the card has room for them beside the tick. */
  status?: string;
  /** "From Ana", and what she said: “Ana: the last hour!”. */
  note?: string;
  message?: string;
  error?: string;
  picture: React.ReactNode;
  /** A small copy of the picture, for a lead card's colors. */
  backdrop?: string | null;
  /** The badge and the progress line, over the poster. */
  onPoster?: React.ReactNode;
  add?: AddButton;
  /** The status or shelf chooser, over the card while it's open, in the +'s place. */
  chooser?: React.ReactNode;
  onOpen: () => void;
}) {
  const place = { "--i": index } as React.CSSProperties;
  const problem = error && (
    <span role="alert" className={cardStyles.cardError}>
      {error}
    </span>
  );
  const button = (className: string, titleClass: string) => (
    <button type="button" className={`${cardStyles.card} ${className}`} aria-label={label} onClick={onOpen}>
      {picture}
      <span className={titleClass}>{title}</span>
    </button>
  );
  // Not disabled while adding: it keeps focus, which a choice hands back to it.
  const addButton = (className: string, face: React.ReactNode) =>
    add && (
      <button
        ref={add.ref}
        type="button"
        className={className}
        aria-busy={add.busy || undefined}
        aria-label={add.label}
        aria-haspopup={add.added ? "dialog" : undefined}
        aria-expanded={add.added ? undefined : !!chooser}
        onClick={(e) => add.onPress(e.currentTarget)}
      >
        {face}
      </button>
    );
  const mark = add && <AddMark added={add.added} busy={add.busy} />;

  if (look === "poster")
    return (
      <li className={cardStyles.cardItem} style={place}>
        {button("", cardStyles.cardTitle)}
        {problem || <span className={cardStyles.cardMeta}>{facts}</span>}
        {note && <span className={cardStyles.cardNote}>{note}</span>}
        {message && <span className={cardStyles.cardNote}>{message}</span>}
        <span className={chooserStyles.posterSpot}>
          {!chooser && onPoster}
          {chooser || addButton(chooserStyles.addButton, mark)}
        </span>
      </li>
    );

  if (look === "line")
    return (
      <li className={`${cardStyles.cardItem} ${styles.line}`} style={place}>
        {button(styles.lineButton, styles.lineTitle)}
        <span className={styles.lineAside}>
          {problem || (
            <span className={styles.lineFacts}>
              {facts}
              {status && <span className={styles.lineStatus}>{status}</span>}
            </span>
          )}
        </span>
        <span className={chooserStyles.cardSpot} data-shape="line">
          {chooser || addButton(`${chooserStyles.addButton} ${styles.lineAdd}`, mark) || (
            <span className={styles.lineMore} aria-hidden="true">
              <ChevronRightIcon />
            </span>
          )}
        </span>
      </li>
    );

  // Added (or being added): the tick, with the status beside it, in the place of "+ Add".
  const has = !!add && (add.added || add.busy);
  return (
    <li className={`${cardStyles.cardItem} ${styles.feature}`} data-look={look} style={place}>
      {look === "lead" && backdrop && (
        <span className={styles.backdrop} style={{ backgroundImage: `url("${backdrop}")` }} aria-hidden="true" />
      )}
      {look === "message" && (
        <span className={styles.said}>
          <span
            className={styles.from}
            data-initial={note
              ?.replace(/^From /, "")
              .charAt(0)
              .toUpperCase()}
          >
            {note}
          </span>
          {message && <span className={styles.quote}>{message}</span>}
        </span>
      )}
      {button(styles.featureButton, styles.featureTitle)}
      <span className={styles.featureAside}>
        {problem || <span className={styles.featureFacts}>{facts}</span>}
        <span className={styles.featureAction}>
          {addButton(
            styles.featureAdd,
            has ? (
              mark
            ) : (
              <span className={styles.addFace}>
                <PlusIcon />
                Add
              </span>
            ),
          )}
          {has && <span>{add.busy ? "Adding…" : status}</span>}
        </span>
      </span>
      {chooser && <span className={chooserStyles.cardSpot}>{chooser}</span>}
    </li>
  );
}
