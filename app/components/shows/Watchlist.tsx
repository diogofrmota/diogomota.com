"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { LibraryIcon, PlayIcon, SearchIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { byText, matchesSearch } from "@/lib/library-tools";
import {
  completedKind,
  newEpisodes,
  statusNames,
  titleKey,
  type LibraryItem,
  type LibraryStatus,
  type MediaType,
} from "@/lib/show-types";
import { goalKindOf } from "@/lib/tracker-progress";
import { useShowsType } from "./shows-data";
import { ChangeError, useLibrary } from "./library";
import { statusIcons } from "./AddToLibrary";
import { EpisodeAlerts } from "./EpisodeAlerts";
import { HowWasIt } from "./HowWasIt";
import { isWaiting, LibraryCard, WatchingCard } from "./LibraryGrid";
import { Onboarding } from "./Onboarding";
import { LoadError } from "./TitleGrid";
import { useAsked } from "@/components/trackers/asked";
import { useKeptSort, useSteadyOrder } from "@/components/trackers/library-order";
import { EmptyNote, LoadFailed, Welcome } from "@/components/trackers/Empty";
import { HabitStrip } from "@/components/trackers/HabitStrip";
import { LibrarySection, LibrarySkeleton } from "@/components/trackers/LibrarySection";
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
  const Icon = statusIcons[status];
  return (
    <EmptyNote icon={<Icon />}>
      {status === "completed" ? (
        `No ${kind} completed yet. Finished one? Mark it as Completed from its card.`
      ) : (
        <>
          {status === "watching" ? <>You&rsquo;re not watching any {kind} yet</> : `No ${kind} planned yet`} —{" "}
          <DiscoverLink>explore Discover!</DiscoverLink>
        </>
      )}
    </EmptyNote>
  );
}

// Watching is a wide card each, with where the user is and the next step; the
// rest are posters. The section's heading says the status, so its cards don't. What was
// just finished in it (`asked`) still has its place in Watching, where it is asked how it was.
function Section({
  status,
  type,
  items,
  asked = [],
}: {
  status: LibraryStatus;
  type: MediaType;
  items: readonly LibraryItem[];
  asked?: readonly string[];
}) {
  const { openPanel } = useAppView();
  const heading = statusNames[status];
  const kind = type === "tv" ? "TV shows" : "movies";
  const wide = status === "watching";
  return (
    <LibrarySection
      heading={heading}
      label={`${heading} ${kind}`}
      items={items}
      keyOf={titleKey}
      renderItem={(item) =>
        asked.includes(titleKey(item)) ? (
          <HowWasIt item={item} />
        ) : wide ? (
          <WatchingCard item={item} />
        ) : (
          <LibraryCard item={item} />
        )
      }
      count={items.filter((item) => !asked.includes(titleKey(item))).length}
      empty={<Empty status={status} type={type} />}
      wide={wide}
      action={
        status === "planned" && items.length > 1
          ? { label: "Pick for me", onClick: () => openPanel("pick") }
          : undefined
      }
    />
  );
}

/** The completed TV shows by what is still to come of them, each under a heading of its own. */
const completedKinds = [
  { kind: "more", heading: "Completed · more to come", label: "Completed TV shows with more to come" },
  { kind: "ended", heading: "Completed · ended", label: "Completed TV shows that have ended" },
] as const;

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

/** As sorted, other than last changed first, as they come. One without the year, rating or date goes after those with it. */
function sortTitles(items: readonly LibraryItem[], sort: Exclude<Sort, "changed">): readonly LibraryItem[] {
  const byTitle = (a: LibraryItem, b: LibraryItem) => byText(a.title, b.title);
  return [...items].sort(
    sort === "title"
      ? byTitle
      : sort === "finished"
        ? (a, b) => (b.library.finishedOn ?? "").localeCompare(a.library.finishedOn ?? "") || byTitle(a, b)
        : (a, b) => (b[sort] ?? 0) - (a[sort] ?? 0) || byTitle(a, b),
  );
}

// Completed, and then more came out: said at the top, not left among the finished ones. Those
// are apart by whether more can come; plain "completed" while that isn't known, and for movies.
const sectionOf = (item: LibraryItem) => (newEpisodes(item) ? "new" : (completedKind(item) ?? item.library.status));
/** A title in its section, for its place there (useSteadyOrder): one just finished keeps its own while it is asked about. */
const placeOf = (item: LibraryItem, asked: readonly string[]) =>
  `${asked.includes(titleKey(item)) ? "watching" : sectionOf(item)}/${titleKey(item)}`;

/** The shows with an episode to watch, then those waiting for one to air, each as they came. */
const readyFirst = (items: readonly LibraryItem[]) => [
  ...items.filter((item) => !isWaiting(item)),
  ...items.filter(isWaiting),
];

// Nothing of this tab's kind: the guide was skipped or done, or the other tab's has some.
function EmptyLibrary({ type, onSetUp }: { type: MediaType; onSetUp: () => void }) {
  const { setView } = useAppView();
  return (
    <Welcome
      icon={<PlayIcon />}
      heading={`No ${type === "tv" ? "TV shows" : "movies"} yet`}
      actions={
        <>
          <Button variant="primary" onClick={() => setView("discover")}>
            Go to Discover
          </Button>
          <Button onClick={onSetUp}>Pick a few</Button>
        </>
      }
    >
      Add what you&rsquo;re watching, want to watch or have finished, and keep track of it here.
    </Welcome>
  );
}

/** What of the library there is to show, by section. */
function Sections({
  type,
  found,
  searched,
  asked,
}: {
  type: MediaType;
  found: readonly LibraryItem[];
  searched: boolean;
  asked: readonly string[];
}) {
  const withNew = found.filter((item) => sectionOf(item) === "new");
  return (
    <>
      {withNew.length > 0 && (
        <LibrarySection
          heading="New episodes"
          label="TV shows with new episodes"
          items={withNew}
          keyOf={titleKey}
          renderItem={(item) => <WatchingCard item={item} />}
          empty={null}
          wide
        />
      )}
      {sectionOrder.map((status) => {
        const watching = status === "watching";
        const items = found.filter(
          (item) => sectionOf(item) === status || (watching && asked.includes(titleKey(item))),
        );
        if (status === "completed") {
          const kinds = completedKinds
            .map((section) => ({ ...section, items: found.filter((item) => sectionOf(item) === section.kind) }))
            .filter((section) => section.items.length > 0);
          if (kinds.length)
            return (
              <Fragment key={status}>
                {kinds.map((section) => (
                  <LibrarySection
                    key={section.kind}
                    heading={section.heading}
                    label={section.label}
                    items={section.items}
                    keyOf={titleKey}
                    renderItem={(item) => <LibraryCard item={item} />}
                    empty={null}
                  />
                ))}
                {items.length > 0 && <Section status={status} type={type} items={items} />}
              </Fragment>
            );
        }
        if (!items.length && (searched || status === "stopped")) return null;
        // A movie is usually watched in one go: Movies has no Watching
        // section unless one is being watched (the status is still there).
        if (type === "movie" && status === "watching" && !items.length) return null;
        return <Section key={status} status={status} type={type} items={items} asked={watching ? asked : undefined} />;
      })}
    </>
  );
}

// The guide was skipped or done, by this user on this device: it doesn't start by itself again.
const guideKey = (userId: string) => `library-guide-done:${userId}`;
function guideDone(userId: string) {
  try {
    return localStorage.getItem(guideKey(userId)) === "1";
  } catch {
    return false;
  }
}
function endGuide(userId: string) {
  try {
    localStorage.setItem(guideKey(userId), "1");
  } catch {}
}

/**
 * Library, the user's library: a search in it and how it is sorted, then the
 * completed TV shows with new episodes since, if any, then Watching, Planned and
 * Completed (TV shows with more to come before those that ended; and Stopped, with
 * something in it), of the tab's TV shows or movies
 * (Watching, for movies, only with one being watched). In Watching, last changed
 * first, what can be watched now is before what waits for an episode; sorted
 * another way, it is only that way. The order stands still while it is being
 * used (useSteadyOrder). Searched, only the
 * sections with a match. A library that is empty when the app opens gets the guide
 * (Onboarding) instead, once; after it, a tab with nothing of its kind says so (EmptyLibrary).
 */
export function Watchlist({ userId }: { userId: string }) {
  const { items, loadError, checked, reload, undo } = useLibrary();
  // Movies or TV shows: Trackers' tab this is.
  const type = useShowsType();
  const kind = type === "tv" ? "TV shows" : "movies";
  const [typed, setTyped] = useState("");
  const [sort, setSort] = useKeptSort<Sort>(type, sorts);
  const search = typed.trim();
  // Whether the guide shows: decided once the library first loads (from the
  // server: one kept in this browser may be from before titles were added), then until
  // it is skipped or done, however many titles it adds; or until the user comes
  // to Library from another view with titles in the library (added in the
  // guide or there), which then shows them. Its effects end while another view
  // is shown, and start when it's shown again. A library whose last title was just
  // removed isn't new (its Undo still shows). Skipped or done once, it only
  // comes back when asked for (Pick a few).
  const [guide, setGuide] = useState<boolean | null>(null);
  if (guide === null && items && checked) setGuide(items.length === 0 && !undo.pending && !guideDone(userId));
  const hasTitles = useRef(false);
  useEffect(() => {
    hasTitles.current = !!items?.length;
  }, [items]);
  useEffect(() => {
    if (hasTitles.current) setGuide((shown) => shown && false);
  }, []);
  const ofType = items?.filter((item) => item.type === type) ?? null;
  const matching = ofType?.filter((item) => matchesSearch(search, item.title)) ?? null;
  const asked = useAsked(guide === false);
  const { ordered, hold } = useSteadyOrder(
    matching && readyFirst(matching),
    (item) => placeOf(item, asked),
    `${sort}/${search}`,
  );
  const found = sort === "changed" ? ordered : matching && sortTitles(matching, sort);
  return (
    <div className={viewStyles.view} {...hold}>
      {/* The Library tab shows which view this is. */}
      <h1 className={ui.srOnly}>Library</h1>
      <ChangeError className={viewStyles.viewError} />
      {items && loadError && <LoadError message={loadError} onRetry={reload} />}
      {!items && loadError ? (
        <LoadFailed icon={<LibraryIcon />} message={loadError} onRetry={reload} />
      ) : items && guide ? (
        <Onboarding
          onDone={() => {
            endGuide(userId);
            setGuide(false);
          }}
        />
      ) : ofType?.length === 0 && !typed ? (
        <EmptyLibrary type={type} onSetUp={() => setGuide(true)} />
      ) : (
        <>
          <HabitStrip kind={goalKindOf(type)} />
          <LibraryTools
            label={`Search your ${kind}`}
            search={typed}
            onSearch={setTyped}
            sort={sort}
            sorts={sorts}
            onSort={setSort}
          />
          {search && found?.length === 0 && (
            <EmptyNote icon={<SearchIcon />} role="status">
              None of your {kind} match &ldquo;{search}&rdquo;. <DiscoverLink>Look in Discover</DiscoverLink>.
            </EmptyNote>
          )}
          {!found ? (
            <LibrarySkeleton label={`Loading your ${kind}…`} wide={type === "tv"} />
          ) : (
            <Sections type={type} found={found} searched={!!search} asked={asked} />
          )}
          {type === "tv" && !search && ofType?.some((item) => item.library.status === "watching") && <EpisodeAlerts />}
        </>
      )}
    </div>
  );
}
