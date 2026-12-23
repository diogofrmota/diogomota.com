"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { byText, matchesSearch } from "@/lib/library-tools";
import { newEpisodes, statusNames, type LibraryItem, type LibraryStatus, type MediaType } from "@/lib/show-types";
import { useShowsType } from "./shows-data";
import { ChangeError, useLibrary } from "./library";
import { LibrarySection } from "./LibraryGrid";
import { Onboarding } from "./Onboarding";
import { LoadError } from "./TitleGrid";
import { LibraryTools } from "@/components/trackers/LibraryTools";
import viewStyles from "@/components/trackers/View.module.css";

function DiscoverLink({ children }: { children: React.ReactNode }) {
  const { setView } = useAppView();
  return (
    <button type="button" className={viewStyles.inlineLink} onClick={() => setView("discover")}>
      {children}
    </button>
  );
}

function Empty({ status, type }: { status: LibraryStatus; type: MediaType }) {
  const kind = type === "tv" ? "shows" : "movies";
  return status === "watching" ? (
    <>
      You&rsquo;re not watching any {kind} yet — <DiscoverLink>explore Discover!</DiscoverLink>
    </>
  ) : status === "planned" ? (
    <>
      No {kind} planned yet — <DiscoverLink>explore Discover!</DiscoverLink>
    </>
  ) : status === "completed" ? (
    `No ${kind} completed yet. Finished one? Mark it as Completed from its card.`
  ) : null;
}

// The section's heading says the status, so its posters don't (LibraryGrid,
// statusBadges): every one of them is of it.
function Section({
  status,
  type,
  items,
}: {
  status: LibraryStatus;
  type: MediaType;
  items: readonly LibraryItem[] | null;
}) {
  const heading = statusNames[status];
  const kind = type === "tv" ? "TV shows" : "movies";
  return (
    <LibrarySection
      heading={heading}
      label={`${heading} ${kind}`}
      loadingLabel={`Loading your ${heading.toLowerCase()} ${kind}…`}
      items={items}
      empty={<Empty status={status} type={type} />}
      plannedBadge={false}
      statusBadges={false}
    />
  );
}

// The Library's sections, in this order: what is being watched first, what was given up on last.
const sectionOrder: readonly LibraryStatus[] = ["watching", "planned", "completed", "stopped"];

const sorts = [
  { id: "changed", label: "Last changed" },
  { id: "title", label: "Title" },
  { id: "year", label: "Newest" },
  { id: "rating", label: "Rating" },
  { id: "finished", label: "Date finished" },
] as const;
type Sort = (typeof sorts)[number]["id"];

/** As sorted: the titles come last changed first. One without the year, rating or date goes after those with it. */
function sortTitles(items: readonly LibraryItem[], sort: Sort): readonly LibraryItem[] {
  if (sort === "changed") return items;
  const byTitle = (a: LibraryItem, b: LibraryItem) => byText(a.title, b.title);
  return [...items].sort(
    sort === "title"
      ? byTitle
      : sort === "finished"
        ? (a, b) => (b.library.finishedOn ?? "").localeCompare(a.library.finishedOn ?? "") || byTitle(a, b)
        : (a, b) => (b[sort] ?? 0) - (a[sort] ?? 0) || byTitle(a, b),
  );
}

// An empty library once the guide is skipped or done, or emptied again.
function Welcome({ type, onSetUp }: { type: MediaType; onSetUp: () => void }) {
  const { setView } = useAppView();
  return (
    <div className={viewStyles.welcome}>
      <h2>Start by discovering {type === "tv" ? "TV shows" : "movies"}!</h2>
      <p>
        Add TV shows and movies to your library from Discover or search, then keep track of what you&rsquo;re watching,
        what&rsquo;s planned and what you&rsquo;ve finished.
      </p>
      <div className={viewStyles.offerButtons}>
        <Button variant="primary" onClick={() => setView("discover")}>
          Go to Discover
        </Button>
        <Button onClick={onSetUp}>Set up step by step</Button>
      </div>
    </div>
  );
}

/**
 * Library, the user's library: a search in it and how it is sorted, then the
 * completed TV shows with new episodes since, if any, then Watching, Planned and
 * Completed (and Stopped, with something in it), of the tab's TV shows or movies
 * (Watching, for movies, only with one being watched). Searched, only the
 * sections with a match. A library that is empty when the app opens gets the guide
 * (Onboarding) instead.
 */
export function Watchlist() {
  const { items, loadError, checked, reload } = useLibrary();
  // Movies or TV shows: Trackers' tab this is.
  const type = useShowsType();
  const kind = type === "tv" ? "TV shows" : "movies";
  const [typed, setTyped] = useState("");
  const [sort, setSort] = useState<Sort>("changed");
  const search = typed.trim();
  // Whether the guide shows: decided once the library first loads (from the
  // server: one kept in this browser may be from before titles were added), then until
  // it is skipped or done, however many titles it adds; or until the user comes
  // back to Library from another view with titles in the library (added
  // in the guide or there), which then shows them. Its effects end while
  // another view is shown, and start again when it's back, in this order.
  const [guide, setGuide] = useState<boolean | null>(null);
  if (guide === null && items && checked) setGuide(items.length === 0);
  const hasTitles = useRef(false);
  const left = useRef(false);
  useEffect(() => {
    hasTitles.current = !!items?.length;
  }, [items]);
  useEffect(() => {
    if (left.current && hasTitles.current) setGuide((shown) => shown && false);
    return () => {
      left.current = true;
    };
  }, []);
  const ofType = items?.filter((item) => item.type === type) ?? null;
  const found =
    ofType &&
    sortTitles(
      ofType.filter((item) => matchesSearch(search, item.title)),
      sort,
    );
  // Completed, and then more came out: said at the top, not left among the finished ones.
  const withNew = found?.filter((item) => newEpisodes(item));
  return (
    <div className={viewStyles.view}>
      {/* The Library tab shows which view this is. */}
      <h1 className={ui.srOnly}>Library</h1>
      <ChangeError className={viewStyles.viewError} />
      {items && loadError && <LoadError message={loadError} onRetry={reload} />}
      {!items && loadError ? (
        <LoadError message={loadError} onRetry={reload} />
      ) : items && guide ? (
        <Onboarding onDone={() => setGuide(false)} />
      ) : items?.length === 0 ? (
        <Welcome type={type} onSetUp={() => setGuide(true)} />
      ) : (
        <>
          {/* Nothing of this tab's yet: nothing to search in or sort. */}
          {ofType?.length !== 0 && (
            <LibraryTools
              label={`Search your ${kind}`}
              search={typed}
              onSearch={setTyped}
              sort={sort}
              sorts={sorts}
              onSort={setSort}
            />
          )}
          {search && found?.length === 0 && (
            <p className={viewStyles.empty} role="status">
              None of your {kind} match &ldquo;{search}&rdquo;. <DiscoverLink>Look in Discover</DiscoverLink>.
            </p>
          )}
          {!!withNew?.length && (
            <LibrarySection
              heading="New episodes"
              label="TV shows with new episodes"
              loadingLabel=""
              items={withNew}
              empty={null}
              statusBadges={false}
            />
          )}
          {sectionOrder.map((status) => {
            const items = found && found.filter((item) => item.library.status === status && !withNew?.includes(item));
            if (!items?.length && (search || status === "stopped")) return null;
            // A movie is usually watched in one go: Movies has no Watching
            // section unless one is being watched (the status is still there).
            if (type === "movie" && status === "watching" && !items?.length) return null;
            return <Section key={`${type}/${status}`} status={status} type={type} items={items} />;
          })}
        </>
      )}
    </div>
  );
}
