"use client";
import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import {
  episodesBetween,
  newEpisodes,
  nextToAir,
  progressOf,
  today,
  upNext,
  type Episode,
  type LibraryItem,
  type TitleLengths,
} from "@/lib/show-types";
import { plural } from "./facts";
import { airingText } from "./LibraryControls";
import { UndoProgress, useEpisodeProgress } from "./progress";
import styles from "./Seasons.module.css";

/** More seasons than this, and only the ones around where the user is show, until asked for all. */
const mostShown = 8;
const shownAround = 5;
/** The most episodes a tap further on takes as watched today. */
const anEvening = 4;

const upTo = (a: Episode, b: Episode) => a.season < b.season || (a.season === b.season && a.episode <= b.episode);

/**
 * A season's episodes as numbers to tap: the last one watched, which counts all
 * before it as watched too. Tapped again, that one isn't watched after all.
 * Episodes still to air can't be.
 */
function EpisodeChips({
  item,
  seasons,
  season,
  count,
  progress,
  onSet,
}: {
  item: LibraryItem;
  /** Episodes in each season, season 1 first. */
  seasons: readonly number[];
  season: number;
  count: number;
  progress: Episode | null;
  /** One was set here: this season then stays open, though the next one may be next. */
  onSet: () => void;
}) {
  const hintId = useId();
  const { set: setProgress, undoable } = useEpisodeProgress(item);
  const set = (episode: Episode | null) => {
    onSet();
    // A few on from the last one: watched today. Further is catching up on what was seen long ago.
    const further = episode ? episodesBetween(seasons, progress, episode) : 0;
    setProgress(episode, further > 0 && further <= anEvening ? today() : undefined);
  };
  const chips = useRef<HTMLDivElement>(null);
  const toAir = nextToAir(item)?.episode;
  const aired = (episode: Episode) => !toAir || !upTo(toAir, episode);
  const lastAired = Array.from({ length: count }, (_, i) => i + 1).findLast((episode) => aired({ season, episode }));
  const last = progress?.season === season ? progress.episode : 0;
  const rest = lastAired && (!progress || !upTo({ season, episode: lastAired }, progress));
  return (
    <div className={styles.episodes}>
      <div ref={chips} className={styles.chips} role="group" aria-label={`Season ${season}`} aria-describedby={hintId}>
        {Array.from({ length: count }, (_, i) => {
          const episode = i + 1;
          const watched = !!progress && upTo({ season, episode }, progress);
          return (
            <button
              key={episode}
              type="button"
              aria-label={`Episode ${episode}`}
              aria-pressed={watched}
              data-last={episode === last || undefined}
              disabled={!aired({ season, episode })}
              onClick={() => {
                if (episode !== last) return set({ season, episode });
                // Back to the one before it: in this season, or the last of the one before.
                if (episode > 1) return set({ season, episode: episode - 1 });
                const before = seasons.findLastIndex((other, j) => j < season - 1 && other > 0);
                set(before < 0 ? null : { season: before + 1, episode: seasons[before]! });
              }}
            >
              {episode}
            </button>
          );
        })}
      </div>
      <div className={styles.under}>
        <p id={hintId}>Tap the last one you watched.</p>
        <UndoProgress
          undoable={undoable}
          // Back to where the user is; not started, or in another season, to this season's line.
          onUndone={() => {
            const line = chips.current?.closest("li");
            (line?.querySelector<HTMLElement>("[data-last]") ?? line?.querySelector("button"))?.focus();
          }}
        />
        {rest && (
          <button
            type="button"
            className={styles.whole}
            onClick={() => {
              set({ season, episode: lastAired });
              // This button goes: on to the episode it says.
              (chips.current?.children[lastAired - 1] as HTMLElement | undefined)?.focus();
            }}
          >
            Whole season<span className={ui.srOnly}> {season} watched</span>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * A TV show's seasons with their episodes; for one in the library, which are
 * watched (a tick, on the faded green of a completed title) and how far into
 * the current one (a bar). While it is planned, being watched or stopped, each
 * opens to its episodes, the one being watched open from the start: a tap says
 * how far you are. Over them, when its next episode airs, unless Progress says it.
 */
export function Seasons({ show, item }: { show: TitleLengths; item: LibraryItem | undefined }) {
  const id = useId();
  const seasons = show.episodesPerSeason ?? [];
  const status = item?.library.status;
  const out = item && newEpisodes(item);
  const progress = out
    ? out.watched
    : item && (status === "watching" || status === "stopped")
      ? progressOf(item.library)
      : null;
  const next = item && status === "watching" ? upNext(item, progress) : null;
  const airing = next?.ready === false ? null : nextToAir(show);
  const canSet = item && status !== "completed";
  // Where the user is: the season of the next episode, or of the last one watched.
  const here = next?.ready ? next.episode.season : (progress?.season ?? 1);
  // Opened or closed by hand; until then, the one being watched is open.
  const [chosen, setChosen] = useState<number | null>();
  const open = canSet ? (chosen === undefined && status === "watching" ? here : chosen) : null;
  const [all, setAll] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  // The first season that wasn't there before "All seasons" was pressed, and that went.
  const revealed = useRef(0);
  useEffect(() => {
    if (all) (list.current?.children[revealed.current]?.firstElementChild as HTMLElement | null)?.focus();
  }, [all]);
  const cut = !all && seasons.length > mostShown;
  const from = cut ? Math.max(0, Math.min(here - 2, seasons.length - shownAround)) : 0;

  return (
    <section className={styles.seasons} aria-label="Seasons">
      <h3>Seasons</h3>
      {airing && <p className={styles.airing}>{airingText(airing)}</p>}
      <ol ref={list}>
        {seasons.map((count, i) => {
          const season = i + 1;
          if (cut && (i < from || i >= from + shownAround)) return null;
          const watched =
            (status === "completed" && !out) ||
            (!!progress && (season < progress.season || (season === progress.season && progress.episode >= count)));
          const current = !watched && progress?.season === season ? progress : null;
          const row = (
            <>
              <span className={styles.name}>Season {season}</span>
              {current && (
                <span
                  className={styles.bar}
                  aria-hidden="true"
                  style={{ "--share": current.episode / count } as React.CSSProperties}
                />
              )}
              <span className={styles.count}>
                {current ? `${current.episode} of ${plural(count, "episode")}` : plural(count, "episode")}
                {watched && (
                  <>
                    <CheckIcon />
                    <span className={ui.srOnly}>, watched</span>
                  </>
                )}
              </span>
            </>
          );
          return (
            <li key={i} data-state={watched ? "watched" : current ? "current" : undefined}>
              {canSet && count > 0 ? (
                <button
                  type="button"
                  className={styles.row}
                  data-press="wide"
                  aria-expanded={open === season}
                  aria-controls={open === season ? `${id}-${season}` : undefined}
                  onClick={() => setChosen(open === season ? null : season)}
                >
                  {row}
                </button>
              ) : (
                <div className={styles.row} tabIndex={-1}>
                  {row}
                </div>
              )}
              {canSet && open === season && (
                <div id={`${id}-${season}`}>
                  <EpisodeChips
                    item={item}
                    seasons={seasons}
                    season={season}
                    count={count}
                    progress={progress}
                    onSet={() => setChosen(season)}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {cut && (
        <button
          type="button"
          className={styles.all}
          onClick={() => {
            revealed.current = from > 0 ? 0 : shownAround;
            setAll(true);
          }}
        >
          All {seasons.length} seasons
        </button>
      )}
    </section>
  );
}
