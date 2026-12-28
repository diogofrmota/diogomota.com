"use client";
import { useEffect } from "react";
import { Button } from "@/components/common/ui";
import type { Undoable, useUndo } from "@/components/common/Undo";
import ui from "@/components/common/ui.module.css";
import controlStyles from "@/components/trackers/Controls.module.css";
import {
  episodesBetween,
  formatEpisode,
  progressChange,
  progressOf,
  titleKey,
  type Episode,
  type LibraryItem,
} from "@/lib/show-types";
import { useLibrary } from "./library";

/** Which title each Undo made here is about, so only its page offers it. */
const aboutTitle = new WeakMap<Undoable, string>();

/**
 * Setting how far a TV show is: Mark watched, a season's episodes, the selects.
 * Each is done at once, with Undo, in the page (UndoProgress) and, once it is
 * closed, in the app's message. A planned show starts being watched, and the last
 * episode completes one (progressChange).
 */
export function useEpisodeProgress(item: LibraryItem) {
  const { change, undo } = useLibrary();
  const { pending } = undo;
  return {
    /** `watchedOn` for Mark watched and a few episodes on: the rest can be catching up on what was seen long ago. */
    set(episode: Episode | null, watchedOn?: string) {
      const { status, currentSeason, currentEpisode } = item.library;
      const next = !!episode && episodesBetween(item.episodesPerSeason ?? [], progressOf(item.library), episode) === 1;
      const fields = progressChange(item, episode);
      change(item, { ...fields, ...(watchedOn && { watchedOn }) });
      const done: Undoable = {
        label: episode
          ? fields.status === "completed"
            ? `Completed “${item.title}”`
            : `Watched ${watchedOn && next ? "" : "up to "}${formatEpisode(episode)} of “${item.title}”`
          : `“${item.title}” not started`,
        // Done already: nothing is left for when the Undo goes.
        commit: () => {},
        onUndo: () => change(item, { ...(fields.status && { status }), currentSeason, currentEpisode, undo: true }),
      };
      aboutTitle.set(done, titleKey(item));
      undo.schedule(done);
    },
    /** The Undo of the last of them, while there is one. */
    undoable: pending && aboutTitle.get(pending) === titleKey(item) ? { ...undo, label: pending.label } : null,
  };
}

/**
 * Undo for the last change of progress, beside where it was made. Its place is
 * always there, so screen readers say what comes in it. The button goes once
 * pressed: `onUndone` says where the focus goes on to, with the page as it is once undone.
 */
export function UndoProgress({
  undoable,
  onUndone,
}: {
  undoable: (Pick<ReturnType<typeof useUndo>, "undo" | "hold" | "resume"> & { label: string }) | null;
  onUndone?: () => void;
}) {
  // Gone with the pointer or focus on it (its panel closed), its Undo, the toast from then on, would wait forever.
  const resume = undoable?.resume;
  useEffect(() => () => resume?.(), [resume]);
  return (
    <span aria-live="polite" className={controlStyles.undoPlace}>
      {undoable && (
        <>
          <span className={ui.srOnly}>{undoable.label}. </span>
          <Button
            variant="quiet"
            {...undoable.hold}
            onClick={() => {
              undoable.undo();
              // The change is on the page a moment after it is made (components/common/changes.ts).
              if (onUndone) requestAnimationFrame(() => requestAnimationFrame(onUndone));
            }}
          >
            Undo
          </Button>
        </>
      )}
    </span>
  );
}
