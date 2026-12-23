"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { Avatar } from "@/components/common/Avatar";
import { CheckIcon, CloseIcon } from "@/components/common/icons";
import { PersonName } from "@/components/common/PersonName";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  addStatuses,
  formatRuntime,
  newEpisodes,
  nextToAir,
  progressOf,
  statusNames,
  titleKey,
  upNext,
  type LibraryEntry,
  type LibraryItem,
  type LibraryStatus,
  type TitleDetail,
  type TitleLengths,
  type TitleSummary,
} from "@/lib/show-types";
import { statusIcons } from "./AddToLibrary";
import { useLibrary } from "./library";
import { airingText, LibraryProgress, StatusControls } from "./LibraryControls";
import { seenTitle, useOpenTitle, useShowsData } from "./shows-data";
import { TmdbAttribution } from "./TmdbAttribution";
import { LoadError, Poster, TitleRow, titleFacts } from "./TitleGrid";
import { WhereToWatch } from "./WhereToWatch";
import { TitleSocial, thumbText } from "@/components/social/TitleSocial";
import cardStyles from "@/components/trackers/Cards.module.css";
import controlStyles from "@/components/trackers/Controls.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";
import styles from "./TitleDialog.module.css";

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// "2 seasons · 18 episodes", or a movie's runtime.
function lengthFacts(detail: Pick<TitleSummary, "type"> & TitleLengths): string {
  if (detail.type === "movie") return detail.runtime ? formatRuntime(detail.runtime) : "";
  const seasons = detail.episodesPerSeason ?? [];
  const episodes = seasons.reduce((sum, count) => sum + count, 0);
  return [seasons.length > 0 && plural(seasons.length, "season"), episodes > 0 && plural(episodes, "episode")]
    .filter(Boolean)
    .join(" · ");
}

/** The poster's `sizes`, for the poster and the blurred copy behind the top, so both are the same file. */
const posterSizes = "(min-width: 48rem) 208px, 104px";

// The overview, cut to four lines with More to read the rest (and Less), when
// it's longer: the actions stay near the top. ResizeObserver says whether it
// is cut, once shown and whenever its width changes.
export function Overview({ text }: { text: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useEffect(() => {
    const paragraph = ref.current;
    if (!paragraph || open) return;
    const observer = new ResizeObserver(() => setCut(paragraph.scrollHeight > paragraph.clientHeight + 1));
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [open, text]);
  return (
    <div className={titlePageStyles.overviewBlock}>
      <p ref={ref} id={id} className={`${titlePageStyles.overview} ${open ? "" : titlePageStyles.overviewCut}`}>
        {text}
      </p>
      {(cut || open) && (
        <button
          type="button"
          className={titlePageStyles.textButton}
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          {open ? "Less" : "More"}
        </button>
      )}
    </div>
  );
}

// A TV show's seasons with their episodes; for one in the library, which are
// watched (a tick, on the faded green of a completed title) and how far into
// the current one. Over them, when its next episode airs, unless Progress says it.
function Seasons({ show, item }: { show: TitleLengths; item: LibraryItem | undefined }) {
  const seasons = show.episodesPerSeason ?? [];
  const status = item?.library.status;
  const out = item && newEpisodes(item);
  const progress = out
    ? out.watched
    : item && (status === "watching" || status === "stopped")
      ? progressOf(item.library)
      : null;
  const said = item && status === "watching" && upNext(item, progress)?.ready === false;
  const next = said ? null : nextToAir(show);
  return (
    <section className={styles.seasons} aria-label="Seasons">
      <h3>Seasons</h3>
      {next && <p className={styles.airing}>{airingText(next)}</p>}
      <ol>
        {seasons.map((count, i) => {
          const season = i + 1;
          const watched =
            (status === "completed" && !out) ||
            (!!progress && (season < progress.season || (season === progress.season && progress.episode >= count)));
          const current = !watched && progress?.season === season ? progress : null;
          return (
            <li key={i} data-state={watched ? "watched" : current ? "current" : undefined}>
              <span>Season {season}</span>
              <span className={styles.seasonEpisodes}>
                {current ? `${current.episode} of ${plural(count, "episode")}` : plural(count, "episode")}
                {watched && (
                  <>
                    <CheckIcon />
                    <span className={ui.srOnly}>, watched</span>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

const statusWords: Record<LibraryStatus, string> = {
  watching: "Watching",
  completed: "Watched it",
  planned: "Wants to watch it",
  stopped: "Stopped watching",
};

/** The user's friends who have the title: each one's picture, name and how far they are. */
function FriendsWithIt({ friends }: { friends: TitleDetail["friends"] }) {
  const id = useId();
  if (!friends.length) return null;
  return (
    <section className={styles.friendsWithIt} aria-labelledby={id}>
      <h3 id={id}>Friends</h3>
      <ul>
        {friends.map((friend) => (
          <li key={friend.id}>
            <Avatar
              username={friend.username}
              name={friend.name}
              url={friend.avatarUrl}
              className={styles.friendAvatar}
            />
            <span>
              <Link href={`/shows/profile/${friend.id}`}>
                <PersonName person={friend} />
              </Link>
              <span className={styles.friendStatus}>
                {[statusWords[friend.status], thumbText(friend.thumb)].filter(Boolean).join(", ")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** More like this: TMDB's recommendations for people who liked the title, a row of posters that open their own panel. */
function MoreLikeThis({ title }: { title: Pick<TitleSummary, "type" | "tmdbId"> }) {
  const id = useId();
  const openTitle = useOpenTitle();
  // TMDB's recommendations change slowly (the server keeps them for a day too).
  const { data, error, loading, offline, retry } = useShowsData<TitleSummary[]>(
    `/titles/${title.type}/${title.tmdbId}/similar`,
    {
      staleMs: 24 * 60 * 60 * 1000,
    },
  );
  if (offline || (!loading && !error && !data?.length)) return null;
  return (
    <section className={styles.moreLikeThis} aria-labelledby={id}>
      <h3 id={id}>More like this</h3>
      {loading ? (
        <p className={ui.muted}>Loading…</p>
      ) : error ? (
        <LoadError message={error} onRetry={retry} />
      ) : (
        <TitleRow titles={data!} label="More like this" onOpen={openTitle} />
      )}
    </section>
  );
}

/**
 * A title's detail panel (panel id "title:tv:123"), laid out as the title's
 * page, over a blurred copy of the poster. On one side, the poster with the
 * title and its facts under it (beside it on a phone), then, for a title in
 * the library, its status, then Favourite and Remove side by side; on the
 * other, the synopsis first, then Add to Library (a title being watched: its
 * progress, before the synopsis) and the seasons. It fills the screen, as a
 * page of its own. On a wide screen the poster's side stays in view. What the
 * library knows of the title (its status, progress and seasons) shows at once,
 * offline too; the rest once it has loaded.
 */
export function TitleDialog({ title, onClose }: { title: Pick<TitleSummary, "type" | "tmdbId">; onClose: () => void }) {
  const headingId = useId();
  const addId = useId();
  const synopsisId = useId();
  const key = titleKey(title);
  const library = useLibrary();
  // The copy this page (or, for a title in the library, this device) last
  // loaded is shown at once, and loaded again behind it: its friends may have
  // changed. The server has its details from TMDB (lib/shows.ts).
  const {
    data: detail,
    error,
    offline,
    retry,
  } = useShowsData<TitleDetail>(`/titles/${title.type}/${title.tmdbId}`, {
    staleMs: 0,
    persist: !!library.find(title),
  });
  const [adding, setAdding] = useState<LibraryStatus | null>(null);
  const [addError, setAddError] = useState("");
  // Added from this panel: its status then plays its move as it appears (StatusControls).
  const [justAdded, setJustAdded] = useState(false);
  // Just removed: said here, with the Undo until that has gone.
  const [removed, setRemoved] = useState<LibraryEntry | null>(null);
  const firstAdd = useRef<HTMLButtonElement>(null);
  // The focused Remove button is gone: on to adding it again.
  useEffect(() => {
    if (removed) firstAdd.current?.focus();
  }, [removed]);
  // Closed with the pointer or focus on the notice, its Undo (the toast from then on) would wait forever.
  const { resume } = library.undo;
  useEffect(() => resume, [resume]);
  const item = library.find(title);
  const shown: TitleSummary | undefined = detail ?? item ?? seenTitle(key);
  // Its length and seasons are in the library too.
  const known = detail ?? item;
  const length = known && lengthFacts(known);
  const seasons = known?.episodesPerSeason ?? [];

  async function add(status: (typeof addStatuses)[number]) {
    setAdding(status);
    setAddError("");
    setRemoved(null);
    setJustAdded(true);
    try {
      await library.add(title, status);
    } catch (err) {
      setJustAdded(false);
      setAddError((err as Error).message);
    } finally {
      setAdding(null);
    }
  }

  // The library's part: its progress (a TV show being watched: first, as it's what the panel is opened
  // for), or Add to Library.
  const progressFirst = item && (item.library.status === "watching" || !!newEpisodes(item));
  const progress = (known || removed || adding || addError) && (
    <>
      {!library.items ? (
        library.loadError ? (
          <LoadError message={library.loadError} onRetry={library.reload} />
        ) : (
          <span className={`${cardStyles.skeletonLine} ${cardStyles.skeleton}`} />
        )
      ) : item ? (
        <LibraryProgress item={item} seasons={seasons} />
      ) : (
        <div className={controlStyles.addGroup} role="group" aria-labelledby={addId}>
          {removed && (
            <p role="status" className={controlStyles.removedNotice} {...library.undo.hold}>
              Removed from your library.
              {library.undo.pending?.id === key && (
                <Button variant="quiet" onClick={library.undo.undo}>
                  Undo
                </Button>
              )}
            </p>
          )}
          <h3 id={addId}>Add to Library</h3>
          <div className={controlStyles.addButtons}>
            {addStatuses.map((status, i) => {
              const Icon = statusIcons[status];
              return (
                <button
                  key={status}
                  type="button"
                  className={controlStyles.addOption}
                  data-status={status}
                  disabled={adding !== null}
                  ref={i === 0 ? firstAdd : undefined}
                  onClick={() => add(status)}
                >
                  <Icon />
                  {adding === status ? "Adding…" : statusNames[status]}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );

  return (
    <Dialog
      className={`${dialogStyles.dialog} ${dialogStyles.titleDialog}`}
      aria-labelledby={headingId}
      onClose={onClose}
    >
      <div className={dialogStyles.dialogBody}>
        {shown?.posterPath && (
          <div className={titlePageStyles.titleBackdrop} aria-hidden="true">
            <Poster title={shown} sizes={posterSizes} />
          </div>
        )}
        {/* Stays at the top while the panel scrolls; takes no room of its own. */}
        <div className={dialogStyles.closeBar}>
          <button type="button" className={dialogStyles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <div className={titlePageStyles.titlePage}>
          <div className={titlePageStyles.titleAside}>
            <div className={titlePageStyles.titlePoster}>
              {shown ? (
                <Poster title={shown} sizes={posterSizes} className={titlePageStyles.detailPoster} />
              ) : (
                <span className={`${cardStyles.poster} ${cardStyles.skeleton} ${titlePageStyles.detailPoster}`} />
              )}
            </div>
            <div className={titlePageStyles.titleHead}>
              <h2 id={headingId}>{shown?.title ?? "Loading…"}</h2>
              {shown && <p className={titlePageStyles.titleFacts}>{titleFacts(shown, true).text}</p>}
              {!!detail?.genres.length && <p className={titlePageStyles.genres}>{detail.genres.join(" · ")}</p>}
              {known
                ? length && <p className={titlePageStyles.titleFacts}>{length}</p>
                : !error &&
                  !offline && (
                    <span className={`${cardStyles.skeletonLine} ${cardStyles.skeleton} ${cardStyles.skeletonShort}`} />
                  )}
            </div>
            {item && (
              <StatusControls item={item} onRemoved={(entry) => setRemoved({ ...entry })} celebrate={justAdded} />
            )}
          </div>
          <div className={titlePageStyles.titleMain}>
            {progressFirst && progress}
            {error ? (
              <LoadError message={error} onRetry={retry} />
            ) : offline ? (
              <p className={ui.muted}>You&rsquo;re offline. The rest of this page loads once you&rsquo;re connected.</p>
            ) : !detail ? (
              <div className={titlePageStyles.overviewSkeleton} aria-busy="true">
                <p role="status" className={ui.srOnly}>
                  Loading details…
                </p>
                {[1, 2, 3].map((line) => (
                  <span key={line} className={`${cardStyles.skeletonLine} ${cardStyles.skeleton}`} />
                ))}
              </div>
            ) : (
              <>
                <section className={titlePageStyles.synopsis} aria-labelledby={synopsisId}>
                  <h3 id={synopsisId}>Synopsis</h3>
                  <Overview key={detail.overview} text={detail.overview || "No overview on TMDB yet."} />
                </section>
                <WhereToWatch places={detail.whereToWatch} />
                <FriendsWithIt friends={detail.friends} />
              </>
            )}
            {!progressFirst && progress}
            {addError && <Alert>{addError}</Alert>}
            {known && <TitleSocial title={title} item={item} />}
            {known?.type === "tv" && !!seasons.length && <Seasons show={known} item={item} />}
            {detail && (
              <>
                <MoreLikeThis title={title} />
                <TmdbAttribution />
              </>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
