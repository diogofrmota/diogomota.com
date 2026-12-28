"use client";
import { Button } from "@/components/common/ui";
import { useId, useRef, useState } from "react";
import { SearchIcon } from "@/components/common/icons";
import { statusNames, titleKey, type MediaType, type TitleSummary } from "@/lib/show-types";
import { AddMark, ProgressLine, StatusBadge, StatusChooser, useTitleStatus } from "./AddToLibrary";
import { SearchField } from "./Discover";
import { useLibrary } from "./library";
import { useDebounced } from "@/hooks/useDebounced";
import { discoverList, useShowsData, useShowsType } from "./shows-data";
import { cardSizes, LoadError, Poster, SkeletonGrid, titleFacts } from "./TitleGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import chooserStyles from "@/components/trackers/Chooser.module.css";
import { EmptyState } from "@/components/trackers/Empty";
import { OfflineState } from "@/components/trackers/ViewStates";
import styles from "./Onboarding.module.css";

const debounceMs = 300;
const kindOf = (type: MediaType, count = 2) =>
  type === "tv" ? (count === 1 ? "TV show" : "TV shows") : count === 1 ? "movie" : "movies";

// A title to pick: a tap on its poster opens the status chooser over it
// (StatusChooser); its status again takes it out. Once added, the poster is
// outlined, the + at its corner is a tick, and its status is under it.
function PickCard({ title, index, withType }: { title: TitleSummary; index: number; withType: boolean }) {
  const status = useTitleStatus(title, { toggle: true, quiet: true });
  const [choosing, setChoosing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { item, busy } = status;
  const facts = titleFacts(title, withType);
  const added = item && statusNames[item.library.status];
  // As in TitleGrid: the button is the poster and title, and covers the line
  // under them too; its label says that line in words, after the title.
  return (
    <li className={cardStyles.cardItem} style={{ "--i": index } as React.CSSProperties}>
      {/* Not disabled while adding: it keeps focus, which a choice hands back to it. */}
      <button
        ref={button}
        type="button"
        className={cardStyles.card}
        aria-busy={busy || undefined}
        aria-expanded={choosing}
        aria-label={added ? `${facts.label}, in your library as ${added}` : facts.label}
        onClick={() => {
          if (!busy) setChoosing(!choosing);
        }}
      >
        <Poster title={title} sizes={cardSizes} className={item || busy ? styles.picked : ""} />
        <span className={cardStyles.cardTitle}>{title.title}</span>
      </button>
      {status.error ? (
        <span role="alert" className={cardStyles.cardError}>
          {status.error}
        </span>
      ) : (
        <span className={item || busy ? styles.pickAdded : cardStyles.cardMeta}>
          {busy ? "Adding…" : added || facts.text}
        </span>
      )}
      <span className={chooserStyles.posterSpot}>
        {item && !choosing && <ProgressLine item={item} />}
        {item && item.library.status !== "planned" && !choosing && <StatusBadge status={item.library.status} />}
        {choosing ? (
          <StatusChooser
            title={title}
            status={status}
            onClose={() => setChoosing(false)}
            returnFocus={() => button.current}
          />
        ) : (
          <AddMark added={!!item} busy={busy} />
        )}
      </span>
    </li>
  );
}

// Trending and popular titles of the type, without repeats; or what a search finds of it.
function Titles({ type }: { type: MediaType }) {
  const [query, setQuery] = useState("");
  const text = query.trim().replace(/\s+/g, " ");
  const searched = useDebounced(text, debounceMs);
  // As Discover keeps them (components/shows/Discover.tsx).
  const trending = useShowsData<TitleSummary[]>(searched ? null : `/discover/${type}/trending`, discoverList);
  const popular = useShowsData<TitleSummary[]>(searched ? null : `/discover/${type}/popular`, discoverList);
  const search = useShowsData<TitleSummary[]>(
    searched ? `/discover/search?type=${type}&q=${encodeURIComponent(searched)}` : null,
  );
  const kind = kindOf(type);
  const label = searched ? `Results for “${searched}”` : `${type === "tv" ? "TV shows" : "Movies"} to choose from`;
  const titles = searched
    ? search.data
    : trending.data && [
        ...new Map([...trending.data, ...(popular.data ?? [])].map((title) => [titleKey(title), title])).values(),
      ];
  const loading = searched ? search.loading : trending.loading;
  const offline = searched ? search.offline : trending.offline;
  const failed = searched ? search : trending.error ? trending : null;

  return (
    <>
      <div className={styles.pickSearch}>
        <SearchField
          label={`Search for a ${kindOf(type, 1)}`}
          placeholder={`Search for a ${kindOf(type, 1)}`}
          value={query}
          onChange={setQuery}
        />
      </div>
      <div aria-busy={(loading && !offline) || text !== searched}>
        {offline ? (
          <OfflineState what={`The ${kind} load`} />
        ) : loading || text !== searched ? (
          <SkeletonGrid count={12} label={searched || text ? "Searching…" : `Loading ${kind}…`} />
        ) : failed?.error ? (
          <LoadError message={failed.error} onRetry={failed.retry} />
        ) : !titles?.length ? (
          <EmptyState
            icon={<SearchIcon />}
            text={searched ? `No ${kind} found for “${searched}”.` : `TMDB has no ${kind} here right now.`}
            hint="You can add titles from Discover at any time."
          />
        ) : (
          <ul className={`${cardStyles.grid} ${styles.picks}`} aria-label={label}>
            {titles.map((title, i) => (
              <PickCard key={titleKey(title)} title={title} index={i} withType={false} />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/**
 * The guide a new account (an empty library) gets in its Library: one screen, of the tab's
 * own kind, movies or TV shows. A tap on a poster and a status adds it, as everywhere else.
 * Its one button ends it: Skip, or Done once something was added; `onDone` then shows the
 * Library, with what was added in it.
 */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const library = useLibrary();
  const type = useShowsType();
  const headingId = useId();
  const picked = (library.items ?? []).filter((item) => item.type === type);

  // The guide goes, and what had the focus with it: the Library it leaves takes it.
  const leave = () => {
    onDone();
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => document.querySelector("main")?.focus({ preventScroll: true }));
  };

  return (
    <section className={styles.onboarding} aria-labelledby={headingId}>
      <h2 id={headingId} className={styles.onboardingHeading}>
        Add a few {kindOf(type)}
      </h2>
      <p className={styles.onboardingLead}>
        Tap a poster, then Planned to watch it later, Watching, or Completed if you&rsquo;ve seen it.
      </p>
      <Titles type={type} />
      <div className={styles.onboardingNav}>
        <div className={styles.pickedSoFar}>
          {picked.length > 0 && (
            <span className={styles.pickedPosters} aria-hidden="true">
              {picked.slice(0, 3).map((item) => (
                <Poster key={titleKey(item)} title={item} sizes="32px" className={styles.pickedPoster} />
              ))}
            </span>
          )}
          <p className={styles.onboardingCount} aria-live="polite">
            {picked.length ? `${picked.length} ${kindOf(type, picked.length)} added` : "Pick as many as you like"}
          </p>
        </div>
        <Button variant={picked.length ? "primary" : undefined} className={styles.done} onClick={leave}>
          {picked.length ? "Done" : "Skip"}
        </Button>
      </div>
    </section>
  );
}
