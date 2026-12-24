"use client";
import ui from "@/components/common/ui.module.css";
import { useEffect, useId, useRef, useState } from "react";
import { BookmarkIcon, CheckIcon, DoneIcon, PlayIcon, PlusIcon, StoppedIcon } from "@/components/common/icons";
import { flyTo, IconSwap, successPulse } from "@/components/common/motion";
import {
  addStatuses,
  nextEpisode,
  progressOf,
  shareWatched,
  statusNames,
  type Episode,
  type LibraryItem,
  type LibraryStatus,
  type SharedEntry,
  type TitleLengths,
  type TitleSummary,
} from "@/lib/show-types";
import { EpisodePicker } from "./EpisodePicker";
import { useLibrary } from "./library";
import cardStyles from "@/components/trackers/Cards.module.css";
import chooserStyles from "@/components/trackers/Chooser.module.css";

/** Each status's icon: Watching a play button, Planned a bookmark, Completed a tick, Stopped a stop button. */
export const statusIcons: Record<LibraryStatus, () => React.ReactNode> = {
  watching: PlayIcon,
  planned: BookmarkIcon,
  completed: DoneIcon,
  stopped: StoppedIcon,
};

/** What each status means, in the guide's words. */
export const statusHints: Record<LibraryStatus, string> = {
  watching: "In the middle of it",
  planned: "Want to watch it",
  completed: "Seen it all",
  stopped: "Not going on with it",
};

export type TitleStatus = {
  /** The title in the library, if it is. */
  item: LibraryItem | undefined;
  /** Being added. */
  busy: boolean;
  /** Why the last add failed. */
  error: string;
  /**
   * Adds the title with this status, or changes its status (or, with `toggle`,
   * the same status again takes it out). Resolves to whether it was just added.
   */
  choose: (status: LibraryStatus) => Promise<boolean>;
};

/** A title's place in the library, and adding it with a status from a card. */
export function useTitleStatus(title: TitleSummary, { toggle = false } = {}): TitleStatus {
  const library = useLibrary();
  const item = library.find(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function choose(status: LibraryStatus) {
    setError("");
    if (item) {
      if (item.library.status !== status) library.change(item, { status });
      else if (toggle) library.remove(item);
      return false;
    }
    setBusy(true);
    try {
      await library.add(title, status);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { item, busy, error, choose };
}

/**
 * A title's status on its poster, at the top left, for one Watching, Completed
 * or Stopped: on the posters of titles to find (Discover, More like this, the
 * guide). Not for Planned, which the tick says; and not in the Library, whose
 * sections are the statuses. Decorative: the card's label says it.
 */
export function StatusBadge({ status }: { status: LibraryStatus }) {
  return (
    <span className={`${cardStyles.badge} ${cardStyles[status]}`} aria-hidden="true">
      {statusNames[status]}
    </span>
  );
}

/**
 * A line along the bottom edge of the poster of a title Watching, Completed or Stopped,
 * from its left: as long as the share of a TV show's episodes watched (none at
 * first, half way at half of them), in Watching's color; all the way across
 * once Completed, in Completed's; as far as it got once Stopped, in grey. Put it in the poster's frame. Decorative:
 * the card's label says the status and the progress.
 */
export function ProgressLine({
  item,
}: {
  item: Pick<TitleSummary, "type"> & Pick<TitleLengths, "episodesPerSeason" | "upcoming"> & { library: SharedEntry };
}) {
  const { status } = item.library;
  if (status === "planned") return null;
  return (
    <span className={cardStyles.posterProgress} aria-hidden="true">
      <span
        className={`${cardStyles.posterProgressLine} ${cardStyles[status]}`}
        data-testid="progress-line"
        style={{ "--share": shareWatched(item) } as React.CSSProperties}
      />
    </span>
  );
}

/**
 * The mark at a poster's bottom right: + to add, a tick once in the library, a
 * ring while adding, each crossfading into the next (IconSwap). The accent
 * fills it from the middle (Chooser.module.css) as soon as a status is chosen,
 * not when the server has answered. Decorative.
 */
export function AddMark({ added, busy }: { added: boolean; busy: boolean }) {
  const state = busy ? "busy" : added ? "added" : "add";
  return (
    <span className={chooserStyles.addMark} data-added={added || busy} aria-hidden="true">
      <IconSwap swapKey={state}>
        {busy ? <span className={chooserStyles.addRing} /> : added ? <CheckIcon /> : <PlusIcon />}
      </IconSwap>
    </span>
  );
}

/**
 * A title just added from its card: its mark says so with a pulse, and (where
 * the tab bar is in view, not from inside a panel) its poster flies along an
 * arc into the Library tab, where it now is, which pulses as it lands.
 */
function celebrateAdding(card: Element | null) {
  if (!card) return;
  successPulse(card.querySelector(`.${chooserStyles.addMark}`));
  const poster = card.querySelector("img");
  const library = document.querySelector('nav [data-tab="library"]');
  if (poster && library && !card.closest("dialog")) flyTo(poster, library);
}

// Over the poster, once a TV show is Watching: the last episode watched (its
// progress, or the first episode), saved with Save. Leaving it (a tap outside,
// Escape) keeps the progress it had: Not started, for a title just added.
function ProgressStep({ item, headingId, onDone }: { item: LibraryItem; headingId: string; onDone: () => void }) {
  const { change } = useLibrary();
  const seasons = item.episodesPerSeason ?? [];
  const saved = progressOf(item.library);
  const [progress, setProgress] = useState<Episode | null>(() => saved ?? nextEpisode(seasons, null));
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: true }), []);
  function save() {
    if (progress?.season !== saved?.season || progress?.episode !== saved?.episode) {
      change(item, { currentSeason: progress?.season ?? null, currentEpisode: progress?.episode ?? null });
    }
    onDone();
  }
  return (
    <>
      <p id={headingId} className={chooserStyles.chooserLabel}>
        Last watched
      </p>
      <EpisodePicker labelled={false} seasons={seasons} progress={progress} onChange={setProgress} firstRef={first} />
      <button type="button" className={chooserStyles.chooserSave} onClick={save}>
        Save
      </button>
    </>
  );
}

/**
 * Over a card's poster: Planned, Watching or Completed, each with its icon (the
 * one the title has pressed). A choice closes it, but Watching a TV show, which
 * goes on to the season and the episode watched (ProgressStep). Escape, Cancel
 * (for screen readers) and a tap outside the card close it too; focus goes back
 * to `returnFocus`.
 */
export function StatusChooser({
  title,
  status,
  onClose,
  returnFocus,
}: {
  title: TitleSummary;
  status: TitleStatus;
  onClose: () => void;
  returnFocus: () => HTMLElement | null;
}) {
  const group = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const current = status.item?.library.status;
  const [askProgress, setAskProgress] = useState(false);
  const progressItem = askProgress && status.item?.library.status === "watching" ? status.item : undefined;
  // Nothing to ask once adding it failed, or of a show TMDB lists no episodes of.
  const nothingToAsk = askProgress && !status.busy && (!!status.error || !progressItem?.episodesPerSeason?.length);

  function close() {
    onClose();
    // Once the chooser is gone and what opened it is back.
    requestAnimationFrame(() => returnFocus()?.focus({ preventScroll: true }));
  }
  const latest = useRef({ close, onClose });
  useEffect(() => {
    latest.current = { close, onClose };
  });
  useEffect(() => {
    if (nothingToAsk) latest.current.close();
  }, [nothingToAsk]);

  // On opening: focus on the title's status, or the first; then listen for a
  // tap outside the card, and for Escape before a dialog around it (search)
  // takes it as closing itself.
  useEffect(() => {
    const box = group.current!;
    const card = box.closest("li") ?? box;
    (box.querySelector<HTMLElement>("[aria-pressed=true]") ?? box.querySelector<HTMLElement>("button"))?.focus({
      preventScroll: true,
    });
    function onPointerDown(event: PointerEvent) {
      if (!card.contains(event.target as Node)) latest.current.onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.close();
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  return (
    <div
      ref={group}
      className={chooserStyles.chooser}
      role="group"
      aria-labelledby={headingId}
      aria-busy={askProgress && status.busy}
    >
      {!askProgress ? (
        <>
          <p id={headingId} className={chooserStyles.chooserHeading}>
            {current ? title.title : `Add ${title.title} as`}
          </p>
          {addStatuses.map((value, i) => {
            const Icon = statusIcons[value];
            return (
              <button
                key={value}
                type="button"
                className={chooserStyles.chooserOption}
                data-status={value}
                aria-pressed={current === value}
                style={{ "--i": i } as React.CSSProperties}
                onClick={() => {
                  const ask = value === "watching" && title.type === "tv" && current !== "watching";
                  // The card stays when the chooser goes: what to celebrate on, once it's added.
                  const card = group.current?.closest("li") ?? null;
                  void status.choose(value).then((added) => added && celebrateAdding(card));
                  if (ask) setAskProgress(true);
                  else close();
                }}
              >
                <Icon />
                <span>{statusNames[value]}</span>
              </button>
            );
          })}
        </>
      ) : progressItem && !nothingToAsk ? (
        <ProgressStep item={progressItem} headingId={headingId} onDone={close} />
      ) : (
        <>
          <p id={headingId} role="status" className={chooserStyles.chooserHeading}>
            Adding {title.title}…
          </p>
          <span className={chooserStyles.addRing} />
        </>
      )}
      {/* For keyboards and screen readers only: the pills close with Escape or a tap elsewhere too. */}
      <span className={ui.srOnly}>
        <button type="button" onClick={close}>
          Cancel
        </button>
      </span>
    </div>
  );
}
