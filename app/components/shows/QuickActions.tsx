"use client";
import ui from "@/components/common/ui.module.css";
import { useId, useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { CloseIcon } from "@/components/common/icons";
import { Spinner } from "@/components/common/Spinner";
import { useAppView } from "@/hooks/useAppView";
import { rubberBand } from "@/lib/motion";
import {
  episodesWatched,
  formatEpisode,
  newEpisodes,
  progressOf,
  statusChange,
  titleKey,
  type LibraryItem,
  type MediaType,
  type TitleSummary,
} from "@/lib/show-types";
import { EpisodePicker } from "./EpisodePicker";
import { lengthFacts } from "./facts";
import { ChangeError, useLibrary } from "./library";
import { CompletedNote, NewEpisodesOffer, NextEpisode, StatusPicker } from "./LibraryControls";
import { UndoProgress, useEpisodeProgress } from "./progress";
import { LoadError, Poster } from "./TitleGrid";
import { TitleTiles } from "@/components/social/TitleSocial";
import controlStyles from "@/components/trackers/Controls.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";

export type Anchor = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
// Where each menu was opened from: the ⋯ button, or the point of a right click
// or long press. A menu reopened with forward has none and is centered.
const anchors = new Map<string, Anchor>();

/** Opens a library title's quick actions (panel id "actions:tv:123") next to `anchor`. */
export function useOpenActions() {
  const { openPanel } = useAppView();
  return (title: Pick<TitleSummary, "type" | "tmdbId">, anchor: Anchor) => {
    anchors.set(titleKey(title), anchor);
    openPanel(`actions:${titleKey(title)}`);
  };
}

// On a wide screen, the menu opens beside its anchor, towards the side with the
// most room; on a phone it is a sheet from the bottom (Dialog.module.css).
export function placement(anchor: Anchor | undefined): React.CSSProperties | undefined {
  if (!anchor || !window.matchMedia("(min-width: 48rem)").matches) return undefined;
  const { innerWidth: width, innerHeight: height } = window;
  const gap = 4;
  const below = anchor.bottom < height * 0.6;
  return {
    ...((anchor.left + anchor.right) / 2 < width / 2 ? { left: anchor.left } : { right: width - anchor.right }),
    ...(below
      ? { top: anchor.bottom + gap, maxHeight: height - anchor.bottom - 3 * gap }
      : { bottom: height - anchor.top + gap, maxHeight: anchor.top - 3 * gap }),
  };
}

/** Pulled down further than this, the sheet closes. */
const closeAfter = 72;

/**
 * On a phone, the sheet's top part pulls it down, and lets go closed, or back
 * where it was. It follows the finger, and hardly gives upwards. Nothing with
 * a mouse: there it is a menu beside its card.
 */
function useDragToClose(onClose: () => void) {
  const start = useRef<number | null>(null);
  const pull = (event: React.PointerEvent<HTMLElement>, by: number | null) => {
    const sheet = event.currentTarget.closest("dialog");
    if (!sheet) return;
    if (by === null) {
      sheet.style.removeProperty("--drag");
      delete sheet.dataset.dragging;
    } else {
      sheet.style.setProperty("--drag", `${by < 0 ? rubberBand(by, 60) : by}px`);
      sheet.dataset.dragging = "true";
    }
  };
  const end = (event: React.PointerEvent<HTMLElement>) => {
    if (start.current === null) return;
    const by = event.clientY - start.current;
    start.current = null;
    // Closed from where it is: it leaves from there.
    if (event.type === "pointerup" && by > closeAfter) onClose();
    else pull(event, null);
  };
  return {
    onPointerDown(event: React.PointerEvent<HTMLElement>) {
      if (event.pointerType === "mouse" || (event.target as Element).closest("button")) return;
      start.current = event.clientY;
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: React.PointerEvent<HTMLElement>) {
      if (start.current !== null) pull(event, event.clientY - start.current);
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}

/** The top of a quick actions menu: the poster, the title and where the user is with it, and the ×. */
export function MenuHeader({
  id,
  title,
  where,
  poster,
  onClose,
}: {
  id: string;
  title: string;
  where?: string;
  poster?: React.ReactNode;
  onClose: () => void;
}) {
  const drag = useDragToClose(onClose);
  return (
    <div className={dialogStyles.drag} {...drag}>
      <span className={dialogStyles.grabber} aria-hidden="true" />
      <div className={dialogStyles.dialogHeader}>
        <div className={dialogStyles.of}>
          {poster}
          <div>
            <h2 id={id}>{title}</h2>
            {where && <p>{where}</p>}
          </div>
        </div>
        <button type="button" className={dialogStyles.close} aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
    </div>
  );
}

const isWatchedByEpisode = (item: LibraryItem) =>
  item.type === "tv" && item.library.status === "watching" && !!item.episodesPerSeason?.length;

/** "S2 E3 · 13 of 18 episodes" of a TV show being watched, else its year and its length. */
function whereIn(item: LibraryItem): string {
  if (!isWatchedByEpisode(item)) return [item.year, lengthFacts(item)].filter(Boolean).join(" · ");
  const progress = progressOf(item.library);
  const total = item.episodesPerSeason!.reduce((sum, count) => sum + count, 0);
  return progress
    ? `${formatEpisode(progress)} · ${Math.min(total, episodesWatched(item))} of ${total} episodes`
    : `Not started · ${total} episodes`;
}

/** Of a TV show being watched: its next episode, with Undo beside it (so nothing moves as it comes), then its season and episode. */
function Episodes({ item }: { item: LibraryItem }) {
  const { set, undoable } = useEpisodeProgress(item);
  const next = useRef<HTMLButtonElement>(null);
  const season = useRef<HTMLSelectElement>(null);
  return (
    <>
      <div className={controlStyles.withUndo}>
        <NextEpisode item={item} buttonRef={next} />
        <UndoProgress undoable={undoable} onUndone={() => (next.current ?? season.current)?.focus()} />
      </div>
      <EpisodePicker
        seasons={item.episodesPerSeason!}
        progress={progressOf(item.library)}
        onChange={(episode) => set(episode)}
        firstRef={season}
      />
    </>
  );
}

/**
 * Quick status change of a title in the library, from its card (the Watchlist,
 * Profile, a tick on a Discover poster): with the next episode of a TV show
 * being watched, and the season and the episode to set by hand.
 */
export function QuickActions({ title }: { title: { type: MediaType; tmdbId: number } }) {
  const { closePanel } = useAppView();
  const library = useLibrary();
  const headingId = useId();
  const item = library.find(title);
  const [anchor] = useState(() => anchors.get(titleKey(title)));
  const [style] = useState(() => placement(anchor));
  // Finished here: how it was, where that was said.
  const [was] = useState(item?.library.status);
  const justFinished = !!was && was !== "completed" && item?.library.status === "completed";
  // A menu: as quick as a dropdown, and out of where it was opened (the ⋯, or the point of a right click).
  return (
    <Dialog
      className={`${dialogStyles.dialog} ${dialogStyles.menuDialog} ${style ? dialogStyles.anchored : ""}`}
      style={style}
      kind="menu"
      origin={
        anchor && {
          left: anchor.left,
          top: anchor.top,
          width: anchor.right - anchor.left,
          height: anchor.bottom - anchor.top,
        }
      }
      aria-labelledby={headingId}
      onClose={closePanel}
    >
      <div className={dialogStyles.dialogBody}>
        <MenuHeader
          id={headingId}
          title={item?.title ?? (library.items ? "Not in your library" : "Quick actions")}
          where={item && whereIn(item)}
          poster={item && <Poster title={item} sizes="44px" className={dialogStyles.thumb} />}
          onClose={closePanel}
        />
        <div className={controlStyles.quick}>
          <ChangeError className={controlStyles.changeError} />
          {item ? (
            <>
              <StatusPicker
                status={item.library.status}
                offer={newEpisodes(item)?.label}
                onChange={(status) => library.change(item, statusChange(item, status))}
              />
              <NewEpisodesOffer item={item} />
              <CompletedNote item={item} />
              {justFinished && (
                <div className={controlStyles.howWasIt} role="group" aria-label="How was it?">
                  <p>How was it?</p>
                  <TitleTiles title={item} item={item} />
                </div>
              )}
              {isWatchedByEpisode(item) && <Episodes item={item} />}
            </>
          ) : library.items ? (
            <p className={ui.muted}>This title isn&rsquo;t in your library anymore.</p>
          ) : library.loadError ? (
            <LoadError message={library.loadError} onRetry={library.reload} />
          ) : (
            <Spinner label="Loading your library…" />
          )}
        </div>
      </div>
    </Dialog>
  );
}
