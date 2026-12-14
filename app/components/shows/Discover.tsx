"use client";
import { useEffect, useId, useRef, useState } from "react";
import { SearchIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { useDebounced } from "@/hooks/useDebounced";
import { apiRequest } from "@/lib/api-request";
import { discoverSections, type DiscoverSection, type MediaType, type TitleSummary } from "@/lib/show-types";
import { useLibrary } from "./library";
import { discoverList, useOpenTitle, useShowsData, useShowsType } from "./shows-data";
import { TmdbAttribution } from "./TmdbAttribution";
import { LoadError, SkeletonGrid, TitleGrid, TitleRow } from "./TitleGrid";
import styles from "./Shows.module.css";

// A line under the heading, for the sections whose heading doesn't say it all.
const notes: Partial<Record<DiscoverSection, string>> = {
  recommended: "What your friends sent you. Add one, and it moves to your library.",
  "for-you": "Picked from TMDB's recommendations for the titles in your library.",
  upcoming: "In cinemas soon.",
};

function emptyText(section: DiscoverSection, kind: string) {
  if (section === "friends")
    return `No ${kind} from friends yet. Once you have friends, the ${kind} in their libraries show up here.`;
  if (section === "for-you")
    return `No recommendations for your ${kind} yet. Add a few more, and they'll show up here.`;
  return `TMDB has no ${kind} here right now.`;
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

// A section: a row of up to 20 titles (TitleRow), which scrolls sideways. It
// loads once it comes near the screen, so opening Discover on a phone loads
// what is seen first, and the posters below as they are scrolled to.
function Section({ type, section, heading }: { type: MediaType; section: DiscoverSection; heading: string }) {
  const id = useId();
  const noteId = useId();
  const openTitle = useOpenTitle();
  const [ref, near] = useNearScreen<HTMLElement>();
  const { data, error, loading, retry } = useShowsData<TitleSummary[]>(
    near ? `/discover/${type}/${section}` : null,
    // Friendships are managed in the Profile tab and can change outside this query client.
    // Both friend sections load again when opened, and when the page regains focus.
    // For You is the user's, made from the library. TMDB's lists, the same for
    // everyone, change by the day: kept for hours (discoverList).
    section === "recommended" || section === "friends"
      ? { staleMs: 0, keep: false }
      : section === "for-you"
        ? {}
        : discoverList,
  );
  const kind = type === "tv" ? "TV shows" : "movies";
  const note = notes[section];
  // Recommended by Friends shown: its recommendations are seen, and home's
  // Shows badge stops counting them (lib/badges.ts).
  const recommendationsShown = section === "recommended" && !!data?.length;
  useEffect(() => {
    if (!recommendationsShown) return;
    apiRequest("/api/shows/recommendations/seen", {
      method: "POST",
      body: { type },
      fallback: "Couldn't mark the recommendations as seen.",
    }).catch(() => {});
  }, [recommendationsShown, type]);
  // Recommended by Friends only shows when there is something in it.
  if (section === "recommended" && !data?.length) return <div ref={ref as React.RefObject<HTMLDivElement>} />;
  return (
    <section
      ref={ref}
      className={styles.section}
      aria-labelledby={id}
      aria-describedby={note ? noteId : undefined}
      aria-busy={loading || !near}
    >
      <h2 id={id}>{heading}</h2>
      {note && (
        <p id={noteId} className={styles.sectionNote}>
          {note}
        </p>
      )}
      {!near || loading ? (
        <SkeletonGrid row count={8} label={`Loading ${heading.toLowerCase()} ${kind}…`} />
      ) : error ? (
        <LoadError message={error} onRetry={retry} />
      ) : !data?.length ? (
        <p className={styles.empty}>{emptyText(section, kind)}</p>
      ) : (
        <TitleRow titles={data} label={`${heading} ${kind}`} onOpen={openTitle} />
      )}
    </section>
  );
}

// Searching starts once typing pauses for this long.
const debounceMs = 300;

/**
 * Discover's search field, typed into where it is: while it has text, its
 * results take the place of Discover's lists (SearchResults); cleared, the
 * lists are back.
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
  return (
    <form role="search" className={styles.searchField} onSubmit={(event) => event.preventDefault()}>
      <SearchIcon />
      <input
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
    </form>
  );
}

// TMDB's titles matching what is typed, of the tab's type.
function SearchResults({ type, text, debounced }: { type: MediaType; text: string; debounced: string }) {
  const openTitle = useOpenTitle();
  const { data, error, loading, retry } = useShowsData<TitleSummary[]>(
    debounced ? `/discover/search?q=${encodeURIComponent(debounced)}` : null,
  );
  const kind = type === "tv" ? "TV shows" : "movies";
  const found = data?.filter((title) => title.type === type);
  // Typed, but not searched yet: the skeleton meanwhile.
  const waiting = text !== debounced && !data;
  return (
    <section className={styles.results} aria-label="Search results" aria-busy={loading || waiting}>
      {loading || waiting ? (
        <SkeletonGrid count={8} label="Searching…" />
      ) : error ? (
        <LoadError message={error} onRetry={retry} />
      ) : (
        found && (
          <>
            <p role="status" className={found.length ? ui.srOnly : styles.empty}>
              {found.length
                ? `${found.length} result${found.length === 1 ? "" : "s"} for “${debounced}”`
                : `No ${kind} found for “${debounced}”.`}
            </p>
            {found.length > 0 && <TitleGrid titles={found} label={`${kind} found`} onOpen={openTitle} />}
          </>
        )
      )}
    </section>
  );
}

/**
 * Discover, of the tab's TV shows or movies: the search field, centered, then
 * what friends recommended, TMDB's lists, recommendations and friends'
 * titles; while the field has text, what it finds instead. TMDB's logo and
 * notice at the bottom.
 */
export function Discover() {
  const type = useShowsType();
  const [query, setQuery] = useState("");
  const text = query.trim().replace(/\s+/g, " ");
  // Searched once typing pauses: from here, which is there before the first letter.
  const debounced = useDebounced(text, debounceMs);
  // For You is made from the library's titles of this type: none, no section.
  const { items } = useLibrary();
  const forYou = !!items?.some((item) => item.type === type);
  const sections = discoverSections[type].filter((section) => section.id !== "for-you" || forYou);
  const kind = type === "tv" ? "TV shows" : "movies";
  return (
    <div className={styles.view}>
      {/* The Discover tab shows which view this is. */}
      <h1 className={ui.srOnly}>Discover</h1>
      <div className={styles.discoverTop}>
        <SearchField label={`Search ${kind}`} placeholder={`Search ${kind}`} value={query} onChange={setQuery} />
      </div>
      {text ? (
        <SearchResults type={type} text={text} debounced={debounced} />
      ) : (
        sections.map((section) => (
          <Section key={section.id} type={type} section={section.id} heading={section.heading} />
        ))
      )}
      <TmdbAttribution />
    </div>
  );
}
