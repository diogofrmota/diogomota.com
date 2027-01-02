"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { CloseIcon, TrashIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  addStatuses,
  statusNames,
  titleKey,
  type LibraryEntry,
  type LibraryStatus,
  type TitleDetail,
  type TitleSummary,
} from "@/lib/show-types";
import { statusIcons } from "./AddToLibrary";
import { lengthFacts } from "./facts";
import { useLibrary } from "./library";
import { LibraryProgress, StatusControls } from "./LibraryControls";
import { Seasons } from "./Seasons";
import { seenTitle, useOpenTitle, useShowsData } from "./shows-data";
import { TmdbAttribution } from "./TmdbAttribution";
import { LoadError, Poster, SkeletonGrid, TitleRow } from "./TitleGrid";
import { WhereToWatch } from "./WhereToWatch";
import { FriendsWithTitle, TitleSaid, TitleTiles } from "@/components/social/TitleSocial";
import { FinishDate, FinishedToday, HideRow, Rows } from "@/components/trackers/EditRow";
import cardStyles from "@/components/trackers/Cards.module.css";
import controlStyles from "@/components/trackers/Controls.module.css";
import dialogStyles from "@/components/trackers/Dialog.module.css";
import titlePageStyles from "@/components/trackers/TitlePage.module.css";

/** The poster's `sizes`, for the poster and the blurred copy behind the top, so both are the same file. */
const posterSizes = "(min-width: 48rem) 240px, 112px";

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

/** A panel's title; while it isn't known, grey lines in its and its facts' place (`waiting`: they are on their way). */
export function TitleHeading({ id, title, waiting }: { id: string; title: string | undefined; waiting: boolean }) {
  if (title !== undefined || !waiting) return <h2 id={id}>{title ?? "Couldn’t load this"}</h2>;
  return (
    <>
      <h2 id={id}>
        <span className={ui.srOnly}>Loading…</span>
        <span className={`${cardStyles.skeleton} ${titlePageStyles.titleSkeleton}`} />
      </h2>
      <span className={`${cardStyles.skeleton} ${titlePageStyles.factsSkeleton}`} />
      <span className={`${cardStyles.skeleton} ${titlePageStyles.factsSkeleton}`} />
    </>
  );
}

/**
 * The × at the top of a panel and, at the very corner on its right, the trash
 * (`remove`: what the panel is of is in the library), there however far it is
 * scrolled. Once the title is about to go under them, they are in a slim bar with
 * that title, so they cover nothing; with room beside the page, they are there
 * alone (Dialog.module.css).
 */
export function PanelBar({
  headingId,
  title,
  onClose,
  remove,
}: {
  headingId: string;
  title: string | undefined;
  onClose: () => void;
  remove?: { label: string; run: () => void };
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  // The × keeps its place once the trash has been beside it: a second tap on the trash, which has
  // just gone, lands on nothing, not on the ×, and the page stays to offer its Undo.
  const [paired, setPaired] = useState(!!remove);
  if (remove && !paired) setPaired(true);
  // Pressed on the ×, which made way for the trash under the finger (the library has just loaded): still the ×.
  const pressedClose = useRef(false);
  useEffect(() => {
    const body = bar.current?.parentElement;
    const heading = document.getElementById(headingId);
    if (!body || !heading) return;
    const top = Math.round(parseFloat(getComputedStyle(body).paddingTop) + 24);
    const observer = new IntersectionObserver(
      ([entry]) =>
        setPast(!entry.isIntersecting && entry.boundingClientRect.top < body.getBoundingClientRect().top + top),
      { root: body, rootMargin: `-${top}px 0px 0px`, threshold: [0, 1] },
    );
    observer.observe(heading);
    return () => observer.disconnect();
  }, [headingId, title]);
  return (
    <div ref={bar} className={dialogStyles.closeBar} data-past={past || undefined} data-paired={paired || undefined}>
      {/* Drawn, not text: the heading is what is read out. */}
      <span className={dialogStyles.barTitle} data-title={title} aria-hidden="true" />
      <button
        type="button"
        className={dialogStyles.close}
        aria-label="Close"
        onPointerDown={() => (pressedClose.current = true)}
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      {remove && (
        <button
          type="button"
          className={`${dialogStyles.close} ${dialogStyles.remove}`}
          aria-label={remove.label}
          title={remove.label}
          onPointerDown={() => (pressedClose.current = false)}
          // From the keyboard (detail 0), no press came before it.
          onClick={(event) => (event.detail && pressedClose.current ? onClose() : remove.run())}
        >
          <TrashIcon />
        </button>
      )}
    </div>
  );
}

/** Focuses what is near the top of a panel, scrolled to its top: with what is said over it in view too. */
export function focusAtTop(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
  element?.closest("dialog")?.firstElementChild?.scrollTo({ top: 0 });
}

/** No connection, and nothing kept of the rest: a cloud crossed out, and what happens next. */
export function Offline() {
  return (
    <p className={titlePageStyles.offline}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden>
        <path d="M4 4l16 16M8.2 8.3A5.5 5.5 0 0 0 7 19h10.5M11 6.6a5.5 5.5 0 0 1 6.9 4.5A4 4 0 0 1 20.6 17" />
      </svg>
      You&rsquo;re offline. The rest of this page loads once you&rsquo;re connected.
    </p>
  );
}

/** Grey lines where an overview will be, with `label` for screen readers. */
export function OverviewSkeleton({ label }: { label: string }) {
  return (
    <div className={titlePageStyles.overviewSkeleton} aria-busy="true">
      <p role="status" className={ui.srOnly}>
        {label}
      </p>
      {[1, 2, 3].map((line) => (
        <span key={line} className={`${cardStyles.skeletonLine} ${cardStyles.skeleton}`} />
      ))}
    </div>
  );
}

/** Three grey tiles, where what to do with it will be. */
export function ActionSkeleton() {
  return (
    <div className={titlePageStyles.actionSkeleton} aria-hidden="true">
      {[1, 2, 3].map((tile) => (
        <span key={tile} className={cardStyles.skeleton} />
      ))}
    </div>
  );
}

/**
 * A title's facts, in two lines: "2021 · 2 seasons · 18 episodes" (a movie:
 * "Movie · 1994 · 2h 8m"), then its rating and its genres. A TV show is only
 * called one when its seasons don't say it.
 */
function Facts({ title, detail }: { title: TitleSummary; detail: TitleDetail | undefined }) {
  const length = "runtime" in title ? lengthFacts(title as TitleDetail) : "";
  const facts = [title.type === "movie" ? "Movie" : detail && !length && "TV show", title.year, length].filter(Boolean);
  const genres = detail?.genres.join(" · ");
  return (
    <>
      <p className={titlePageStyles.titleFacts}>{facts.join(" · ")}</p>
      {(title.rating !== null || genres) && (
        <p className={titlePageStyles.titleFacts}>
          {title.rating !== null && (
            <>
              <span className={ui.srOnly}>Rated </span>
              <span className={titlePageStyles.star}>★</span> {title.rating.toFixed(1)}
            </>
          )}
          {title.rating !== null && genres && " · "}
          {genres}
        </p>
      )}
    </>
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
    <section className={titlePageStyles.moreLikeThis} aria-labelledby={id}>
      <h3 id={id}>More like this</h3>
      {loading ? (
        <SkeletonGrid row count={6} label="Loading more like this…" />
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
 * page (TitlePage.module.css), over a blurred copy of the poster: the poster
 * with the title and its facts, then what to do with it: Add to Library, or,
 * for one in the library, its status, its progress (a TV show being watched)
 * and the tiles (Favourite, a thumb, Recommend). Then the reading: the synopsis,
 * the seasons, where to watch it, the friends who have it; and last what is
 * seldom needed: its finish date and hiding it. Remove is the trash at the top
 * (PanelBar). It fills the screen, as a page of its own. What the library knows
 * of the title (its status, progress and seasons) shows at once, offline too; the
 * rest once it has loaded.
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
  // The focused trash is gone: on to adding it again, at the top of the page.
  useEffect(() => {
    if (removed) focusAtTop(firstAdd.current);
  }, [removed]);
  // Closed with the pointer or focus on the notice, its Undo (the toast from then on) would wait forever.
  const { resume } = library.undo;
  useEffect(() => resume, [resume]);
  const item = library.find(title);
  const shown: TitleSummary | undefined = detail ?? item ?? seenTitle(key);
  // Its length and seasons are in the library too.
  const known = detail ?? item;
  const seasons = known?.episodesPerSeason ?? [];

  async function add(status: (typeof addStatuses)[number]) {
    setAdding(status);
    setAddError("");
    setRemoved(null);
    setJustAdded(true);
    try {
      await library.add({ ...title, title: shown?.title ?? "It" }, status);
    } catch (err) {
      setJustAdded(false);
      setAddError((err as Error).message);
    } finally {
      setAdding(null);
    }
  }

  const addToLibrary = (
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
  );
  // What to do with it. Not before the title is known to be one (a link can be wrong).
  const action = item ? (
    <>
      <StatusControls item={item} celebrate={justAdded} />
      <LibraryProgress item={item} seasons={seasons} />
      {justAdded && item.library.status === "completed" && (
        <FinishedToday
          date={item.library.finishedOn ?? null}
          onChange={(finishedOn) => library.change(item, { finishedOn })}
        />
      )}
    </>
  ) : library.items === null && library.loadError ? (
    // Nothing loads: said once, under this, with one Retry for both.
    error ? null : (
      <LoadError message={library.loadError} onRetry={library.reload} />
    )
  ) : library.items && (known || removed || adding || addError) ? (
    addToLibrary
  ) : error || offline ? null : (
    <ActionSkeleton />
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
        <PanelBar
          headingId={headingId}
          title={shown?.title}
          onClose={onClose}
          remove={
            item && {
              label: "Remove from library",
              run: () => {
                library.remove(item);
                setRemoved({ ...item.library });
              },
            }
          }
        />
        <div className={titlePageStyles.titlePage}>
          <div className={titlePageStyles.titlePoster}>
            {shown ? (
              <Poster title={shown} sizes={posterSizes} className={titlePageStyles.detailPoster} />
            ) : (
              // Grey, waiting for it; still, once it isn't coming.
              <span
                aria-busy={!(error || offline)}
                className={`${cardStyles.poster} ${error || offline ? "" : cardStyles.skeleton} ${titlePageStyles.detailPoster}`}
              />
            )}
          </div>
          <div className={titlePageStyles.titleHead}>
            <TitleHeading id={headingId} title={shown?.title} waiting={!error && !offline} />
            {shown && <Facts title={known ?? shown} detail={detail} />}
          </div>
          <div className={titlePageStyles.action}>
            <TitleSaid title={title} />
            {action}
            {addError && <Alert>{addError}</Alert>}
            {known && <TitleTiles title={title} item={item} />}
          </div>
          <div className={titlePageStyles.main}>
            {error ? (
              <LoadError
                message={error}
                onRetry={() => {
                  retry();
                  if (library.loadError) library.reload();
                }}
              />
            ) : offline ? (
              <Offline />
            ) : (
              <section className={titlePageStyles.synopsis} aria-labelledby={synopsisId}>
                <h3 id={synopsisId}>Synopsis</h3>
                {detail ? (
                  <Overview key={detail.overview} text={detail.overview || "No overview on TMDB yet."} />
                ) : (
                  <OverviewSkeleton label="Loading details…" />
                )}
              </section>
            )}
            {known?.type === "tv" && !!seasons.length && <Seasons show={known} item={item} />}
          </div>
          <div className={titlePageStyles.side}>
            {detail?.whereToWatch && <WhereToWatch places={detail.whereToWatch} />}
            {detail && <FriendsWithTitle friends={detail.friends} />}
            {item && (
              <Rows label="Your library">
                {item.library.status === "completed" && (
                  <FinishDate
                    date={item.library.finishedOn ?? null}
                    onChange={(finishedOn) => library.change(item, { finishedOn })}
                  />
                )}
                <HideRow hidden={!!item.library.hidden} onChange={(hidden) => library.change(item, { hidden })} />
              </Rows>
            )}
          </div>
          <div className={titlePageStyles.more}>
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
