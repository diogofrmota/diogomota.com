"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { newEpisodes, statusNames, type LibraryItem, type LibraryStatus, type MediaType } from "@/lib/show-types";
import { useShowsType } from "./shows-data";
import { ChangeError, useLibrary } from "./library";
import { LibrarySection } from "./LibraryGrid";
import { Onboarding } from "./Onboarding";
import { LoadError } from "./TitleGrid";
import styles from "./Shows.module.css";

function DiscoverLink({ children }: { children: React.ReactNode }) {
  const { setView } = useAppView();
  return (
    <button type="button" className={styles.inlineLink} onClick={() => setView("discover")}>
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
  ) : (
    `No ${kind} completed yet. Finished one? Mark it as Completed from its card.`
  );
}

// The section's heading says the status, so its posters don't (LibraryGrid,
// statusBadges): every one of them is of it.
function Section({ status, type, items }: { status: LibraryStatus; type: MediaType; items: LibraryItem[] | null }) {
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

// The Library's sections, in this order: what is being watched first.
const sectionOrder: readonly LibraryStatus[] = ["watching", "planned", "completed"];

// An empty library once the guide is skipped or done, or emptied again.
function Welcome({ onSetUp }: { onSetUp: () => void }) {
  const { setView } = useAppView();
  return (
    <div className={styles.welcome}>
      <h2>Start by discovering shows!</h2>
      <p>
        Add TV shows and movies to your library from Discover or search, then keep track of what you&rsquo;re watching,
        what&rsquo;s planned and what you&rsquo;ve finished.
      </p>
      <div className={styles.offerButtons}>
        <Button variant="primary" onClick={() => setView("discover")}>
          Go to Discover
        </Button>
        <Button onClick={onSetUp}>Set up step by step</Button>
      </div>
    </div>
  );
}

/**
 * Library, the user's library: first the completed TV shows with new episodes
 * since, if any, then Watching, Planned and Completed, of the
 * tab's TV shows or movies (Watching, for movies, only with one being watched). A library that is empty when the app opens gets the guide
 * (Onboarding) instead.
 */
export function Watchlist() {
  const { items, loadError, checked, reload } = useLibrary();
  // Movies or TV shows: Trackers' tab this is.
  const type = useShowsType();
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
  // Completed, and then more came out: said at the top, not left among the finished ones.
  const withNew = ofType?.filter((item) => newEpisodes(item));
  return (
    <div className={styles.view}>
      {/* The Library tab shows which view this is. */}
      <h1 className={ui.srOnly}>Library</h1>
      <ChangeError className={styles.viewError} />
      {items && loadError && <LoadError message={loadError} onRetry={reload} />}
      {!items && loadError ? (
        <LoadError message={loadError} onRetry={reload} />
      ) : items && guide ? (
        <Onboarding onDone={() => setGuide(false)} />
      ) : items?.length === 0 ? (
        <Welcome onSetUp={() => setGuide(true)} />
      ) : (
        <>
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
            const items = ofType && ofType.filter((item) => item.library.status === status && !withNew?.includes(item));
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
