"use client";
import { useEffect, useId, useRef, useState } from "react";
import { CloseIcon, SearchIcon, UsersIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { useDebounced } from "@/hooks/useDebounced";
import { apiRequest } from "@/lib/api-request";
import { discoverSections, type DiscoverSection, type MediaType, type TitleSummary } from "@/lib/show-types";
import { useLibrary } from "./library";
import { discoverList, useOpenTitle, useShowsData, useShowsType } from "./shows-data";
import { TmdbAttribution } from "./TmdbAttribution";
import { LoadError, SkeletonGrid, TitleLines, TitleRow } from "./TitleGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import styles from "@/components/trackers/Discover.module.css";
import { EmptyNote, EmptyState } from "@/components/trackers/Empty";
import { BooksFound, ResultsHead } from "@/components/trackers/FoundElsewhere";
import viewStyles from "@/components/trackers/View.module.css";
import { FailedState, OfflineState, useHeld, useListState, ViewStates } from "@/components/trackers/ViewStates";

// A line under the heading, for the sections whose heading doesn't say it all.
const notes: Partial<Record<DiscoverSection, string>> = {
  recommended: "Add one, and it moves to your library.",
  upcoming: "In cinemas soon.",
};

/** The section that opens Discover, its first titles as wide cards: something to look at, for everyone. */
const leadSection: DiscoverSection = "trending";

/** A section with nothing in it: why, and for the friends', where to find some. */
function SectionEmpty({ section, kind }: { section: DiscoverSection; kind: string }) {
  const { setView } = useAppView();
  if (section === "friends")
    return (
      <EmptyNote icon={<UsersIcon />}>
        No {kind} from friends yet. What they add shows up here:{" "}
        <button type="button" className={viewStyles.inlineLink} onClick={() => setView("profile")}>
          find friends in your profile
        </button>
        .
      </EmptyNote>
    );
  return (
    <p className={viewStyles.empty}>
      {section === "for-you"
        ? `No recommendations for your ${kind} yet. Add a few more, and they’ll show up here.`
        : `TMDB has no ${kind} here right now.`}
    </p>
  );
}

/**
 * Whether an element has come near the screen (within a screen's height of it),
 * once: a section's titles load then, not all of Discover's at once.
 */
export function useNearScreen<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);
  return [ref, near];
}

type Titles = ReturnType<typeof useShowsData<TitleSummary[]>>;

/**
 * A friends' list (what they recommended, what they added). Friendships are
 * managed in the Profile tab and can change outside this query client, so both
 * load again when opened, and when the page regains focus. Asked for by the view
 * (Discover), not by its section: whether they are there, and how tall, decides
 * where the rest goes.
 */
const useFriendsList = (type: MediaType, section: DiscoverSection) =>
  useShowsData<TitleSummary[]>(`/discover/${type}/${section}`, { staleMs: 0, keep: false });

// A section: a row of up to 20 titles (TitleRow), which scrolls sideways. It
// loads once it comes near the screen, so opening Discover on a phone loads
// what is seen first, and the posters below as they are scrolled to; unless the
// view has loaded it (`given`).
function Section({
  type,
  section,
  heading,
  given,
}: {
  type: MediaType;
  section: DiscoverSection;
  heading: string;
  given?: Titles;
}) {
  const id = useId();
  const noteId = useId();
  const openTitle = useOpenTitle();
  const [ref, near] = useNearScreen<HTMLElement>();
  const own = useShowsData<TitleSummary[]>(
    near && !given ? `/discover/${type}/${section}` : null,
    // For You is the user's, made from the library. TMDB's lists, the same for
    // everyone, change by the day: kept for hours (discoverList).
    section === "for-you" ? {} : discoverList,
  );
  const { data, error, loading, offline, retry } = given ?? own;
  const saidByView = useListState({ shown: !!data?.length, offline, error, retry });
  const kind = type === "tv" ? "TV shows" : "movies";
  const note = notes[section];
  // Recommended by Friends shown: its recommendations are seen, and home's
  // Shows badge stops counting them (lib/badges.ts).
  const recommendationsShown = section === "recommended" && !!data?.length;
  useEffect(() => {
    if (!recommendationsShown) return;
    apiRequest("/api/social/recommendations/seen", {
      method: "POST",
      body: { type },
      fallback: "Couldn't mark the recommendations as seen.",
    }).catch(() => {});
  }, [recommendationsShown, type]);
  // Recommended by Friends only shows when there is something in it.
  if (section === "recommended" && !data?.length) return null;
  if (saidByView) return null;
  return (
    <section
      ref={ref}
      className={styles.section}
      aria-labelledby={id}
      aria-describedby={note ? noteId : undefined}
      aria-busy={loading || (!near && !given)}
    >
      <h2 id={id}>{heading}</h2>
      {note && (
        <p id={noteId} className={styles.note}>
          {note}
        </p>
      )}
      {(!near && !given) || loading ? (
        <SkeletonGrid
          row
          lead={section === leadSection}
          count={8}
          label={`Loading ${heading.toLowerCase()} ${kind}…`}
        />
      ) : error ? (
        <LoadError message={error} onRetry={retry} />
      ) : !data?.length ? (
        <SectionEmpty section={section} kind={kind} />
      ) : (
        <TitleRow
          titles={data}
          label={`${heading} ${kind}`}
          look={section === leadSection ? "lead" : section === "recommended" ? "message" : "poster"}
          onOpen={openTitle}
        />
      )}
    </section>
  );
}

// Searching starts once typing pauses for this long.
const debounceMs = 300;

/**
 * Discover's search field, typed into where it is: while it has text, its
 * results take the place of Discover's lists (SearchResults); cleared (the ×,
 * or Escape), the lists are back. The Library's too (LibraryTools).
 */
export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  maxLength = 100,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form role="search" className={viewStyles.searchField} onSubmit={(event) => event.preventDefault()}>
      <SearchIcon />
      <input
        ref={input}
        className={styles.input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onChange("")}
      />
      {value && (
        <button
          type="button"
          className={styles.clear}
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <span className={styles.clearMark}>
            <CloseIcon />
          </span>
        </button>
      )}
    </form>
  );
}

/**
 * What matches what is typed, whatever the tab: TMDB's movies and TV shows
 * together, the best match first, then Open Library's books, all of them a line
 * each.
 */
function SearchResults({ text, debounced }: { text: string; debounced: string }) {
  const openTitle = useOpenTitle();
  const {
    data: found,
    error,
    loading,
    offline,
    retry,
  } = useShowsData<TitleSummary[]>(debounced ? `/discover/search?q=${encodeURIComponent(debounced)}` : null);
  // Typed, but not searched yet: the skeleton meanwhile.
  const waiting = text !== debounced && !found;
  if (offline)
    return (
      <section className={styles.results} aria-label="Search results">
        <OfflineState what="Your search goes on" />
      </section>
    );
  return (
    <section className={styles.results} aria-label="Search results" aria-busy={loading || waiting}>
      {loading || waiting ? (
        <SkeletonGrid lines count={8} label="Searching…" />
      ) : error ? (
        <FailedState message={error} onRetry={retry} />
      ) : (
        found &&
        (found.length ? (
          <>
            <p role="status" className={ui.srOnly}>
              {`${found.length} result${found.length === 1 ? "" : "s"} for “${debounced}”`}
            </p>
            <ResultsHead heading="Movies and TV shows" count={found.length} />
            <TitleLines titles={found} label="Movies and TV shows found" onOpen={openTitle} />
          </>
        ) : (
          <EmptyState
            status
            icon={<SearchIcon />}
            text={`No movies or TV shows found for “${debounced}”.`}
            hint="Check the spelling, or try its original title or fewer words."
          />
        ))
      )}
      {!loading && !waiting && debounced && <BooksFound key={debounced} text={debounced} />}
    </section>
  );
}

/** Grey, in the place of the lists that wait to know what goes above them (useHeld). */
export function Held() {
  return (
    <div className={styles.section} data-held aria-hidden="true">
      <span className={`${cardStyles.skeletonLine} ${cardStyles.skeleton} ${styles.headingSkeleton}`} />
      <SkeletonGrid row count={8} />
    </div>
  );
}

/** Discover's lists, in their order: what is trending first. */
function Lists({ type }: { type: MediaType }) {
  const recommended = useFriendsList(type, "recommended");
  const friends = useFriendsList(type, "friends");
  // For You is made from the library's titles of this type: none, no section.
  const { items, loadError } = useLibrary();
  const forYou = !!items?.some((item) => item.type === type);
  const known = [recommended, friends].every((list) => !list.loading || list.offline) && (!!items || !!loadError);
  const held = useHeld(known);
  const [lead, ...rest] = discoverSections[type]
    .filter((section) => section.id !== "for-you" || forYou)
    .toSorted((a, b) => Number(b.id === leadSection) - Number(a.id === leadSection));
  const given: Partial<Record<DiscoverSection, Titles>> = { recommended, friends };
  return (
    <>
      {(held ? [lead] : [lead, ...rest]).map(({ id, heading }) => (
        <Section key={id} type={type} section={id} heading={heading} given={given[id]} />
      ))}
      {held ? <Held /> : <TmdbAttribution />}
    </>
  );
}

/**
 * Discover, of the tab's TV shows or movies: the search field, then what is
 * trending, its first titles as wide cards, what friends recommended and added,
 * recommendations and the rest of TMDB's lists; while the field has text, what
 * it finds instead. TMDB's logo and notice at the bottom.
 */
export function Discover() {
  const type = useShowsType();
  const [query, setQuery] = useState("");
  const text = query.trim().replace(/\s+/g, " ");
  // Searched once typing pauses: from here, which is there before the first letter.
  const debounced = useDebounced(text, debounceMs);
  const label = "Search movies, TV shows and books";
  return (
    <div className={viewStyles.view}>
      {/* The Discover tab shows which view this is. */}
      <h1 className={ui.srOnly}>Discover</h1>
      <div className={viewStyles.discoverTop}>
        <SearchField label={label} placeholder={label} value={query} onChange={setQuery} />
      </div>
      {text ? (
        <>
          <SearchResults text={text} debounced={debounced} />
          <TmdbAttribution />
        </>
      ) : (
        <ViewStates>
          <Lists type={type} />
        </ViewStates>
      )}
    </div>
  );
}
