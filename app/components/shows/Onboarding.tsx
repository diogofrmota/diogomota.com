"use client";
import { Button } from "@/components/common/ui";
import { useEffect, useId, useRef, useState } from "react";
import {
  CheckIcon,
  ChevronRightIcon,
  CompassIcon,
  PlayIcon,
  SearchIcon,
  SendIcon,
  UsersIcon,
} from "@/components/common/icons";
import {
  addStatuses,
  statusNames,
  titleKey,
  type LibraryItem,
  type MediaType,
  type TitleSummary,
} from "@/lib/show-types";
import Link from "next/link";
import {
  AddMark,
  ProgressLine,
  StatusBadge,
  statusHints,
  statusIcons,
  StatusChooser,
  useTitleStatus,
} from "./AddToLibrary";
import { SearchField } from "./Discover";
import { useLibrary } from "./library";
import { useDebounced } from "@/hooks/useDebounced";
import { discoverList, showsPath, useShowsData, useShowsType } from "./shows-data";
import { cardSizes, LoadError, Poster, SkeletonGrid, titleFacts } from "./TitleGrid";
import cardStyles from "@/components/trackers/Cards.module.css";
import chooserStyles from "@/components/trackers/Chooser.module.css";
import { EmptyState } from "@/components/trackers/Empty";
import { OfflineState } from "@/components/trackers/ViewStates";
import styles from "./Onboarding.module.css";

// The guide's steps: TV shows and movies, the ones of the tab it was opened on
// first (the titles to pick from are what's trending and popular, or a search), then friends. Then a last screen with
// what was added.
type TitlesStep = { kind: "titles"; type: MediaType; label: string; heading: string; lead: string };
type Step = TitlesStep | { kind: "friends"; label: string; heading: string; lead: string };
const titlesLead = "Tap a poster, then pick where it goes.";
const stepsFrom = (first: MediaType): Step[] => [
  ...(first === "tv" ? (["tv", "movie"] as const) : (["movie", "tv"] as const)).map((type, i): TitlesStep =>
    type === "tv"
      ? {
          kind: "titles",
          type,
          label: "TV shows",
          heading: i ? "And which TV shows?" : "Which TV shows do you watch?",
          lead: titlesLead,
        }
      : {
          kind: "titles",
          type,
          label: "Movies",
          heading: i ? "And which movies?" : "Which movies do you like?",
          lead: titlesLead,
        },
  ),
  {
    kind: "friends",
    label: "Friends",
    heading: "Watch together",
    lead: "What to watch next is better with someone to ask.",
  },
];

const debounceMs = 300;
const kindOf = (type: MediaType, count = 2) =>
  type === "tv" ? (count === 1 ? "TV show" : "TV shows") : count === 1 ? "movie" : "movies";

// A title to pick: a tap on its poster opens the status chooser over it
// (StatusChooser); its status again takes it out. Once added, the poster is
// outlined, the + at its corner is a tick, and its status is under it.
function PickCard({ title, index, withType }: { title: TitleSummary; index: number; withType: boolean }) {
  const status = useTitleStatus(title, { toggle: true });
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

// What the statuses mean, over the posters.
function Legend() {
  return (
    <ul className={styles.legend} aria-label="Where a title can go">
      {addStatuses.map((status) => {
        const Icon = statusIcons[status];
        return (
          <li key={status} data-status={status}>
            <Icon />
            <span>
              <b>{statusNames[status]}</b> <span className={styles.legendHint}>{statusHints[status]}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// Trending and popular titles of the step's type, without repeats; or what a
// search finds of that type.
function Titles({ step }: { step: TitlesStep }) {
  const [query, setQuery] = useState("");
  const text = query.trim().replace(/\s+/g, " ");
  const searched = useDebounced(text, debounceMs);
  // As Discover keeps them (components/shows/Discover.tsx).
  const trending = useShowsData<TitleSummary[]>(searched ? null : `/discover/${step.type}/trending`, discoverList);
  const popular = useShowsData<TitleSummary[]>(searched ? null : `/discover/${step.type}/popular`, discoverList);
  const search = useShowsData<TitleSummary[]>(
    searched ? `/discover/search?type=${step.type}&q=${encodeURIComponent(searched)}` : null,
  );
  const kind = kindOf(step.type);
  const label = searched ? `Results for “${searched}”` : `${step.label} to choose from`;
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
      <Legend />
      <div className={styles.pickSearch}>
        <SearchField
          label={`Search for a ${kindOf(step.type, 1)}`}
          placeholder={`Search for a ${kindOf(step.type, 1)}`}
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

// The friends step points to the Profile tab, the home of friend management.
function Friends() {
  const path = showsPath(useShowsType());
  return (
    <div className={styles.friends}>
      <span className={styles.friendsIcon} aria-hidden="true">
        <UsersIcon />
      </span>
      <ul className={styles.friendsPoints}>
        <li>
          <SendIcon />
          Send each other what’s worth watching.
        </li>
        <li>
          <PlayIcon />
          See what they’re in the middle of, and what they finished.
        </li>
        <li>
          <CompassIcon />
          What they add shows up in Discover.
        </li>
      </ul>
      <p className={styles.friendsWhere}>
        Find them by username in <Link href={`${path}/profile`}>your profile</Link>, now or whenever you like.
      </p>
    </div>
  );
}

// The end: a tick, what was added by status, and some of their posters.
function AllSet({
  items,
  headingId,
  heading,
  onDone,
}: {
  items: readonly LibraryItem[];
  headingId: string;
  heading: React.Ref<HTMLHeadingElement>;
  onDone: () => void;
}) {
  return (
    <div className={styles.allSet}>
      <span className={styles.allSetMark} aria-hidden="true">
        <CheckIcon />
      </span>
      <h2 id={headingId} ref={heading} tabIndex={-1} className={styles.onboardingHeading}>
        You’re all set!
      </h2>
      <p className={styles.onboardingLead}>
        {items.length
          ? "Your library is ready. Keep track of each episode from your Library."
          : "Your library is empty for now: add titles from Discover whenever you like."}
      </p>
      {items.length > 0 && (
        <>
          <ul className={styles.allSetCounts} aria-label="In your library">
            {addStatuses.map((status) => {
              const Icon = statusIcons[status];
              const count = items.filter((item) => item.library.status === status).length;
              return (
                <li key={status} data-status={status}>
                  <Icon />
                  <b>{count}</b> {statusNames[status]}
                </li>
              );
            })}
          </ul>
          <ul className={styles.collage} aria-hidden="true">
            {items.slice(0, 8).map((item, i) => (
              <li key={titleKey(item)} style={{ "--i": i } as React.CSSProperties}>
                <Poster title={item} sizes="96px" className={styles.collagePoster} />
              </li>
            ))}
          </ul>
        </>
      )}
      <Button variant="primary" className={styles.allSetButton} onClick={onDone}>
        Go to my library
      </Button>
    </div>
  );
}

/**
 * The guide a new account (an empty library) gets in its Library: their TV shows
 * and their movies (the tab's first), then their friends, and what they added. Skip ends it at any
 * step; either way `onDone` shows the Library as it is. Each step slides in from the
 * side it's on (Onboarding.module.css): the next from the right, the one before from the left.
 */
export function Onboarding({ onDone }: { onDone: () => void }) {
  const library = useLibrary();
  const steps = stepsFrom(useShowsType());
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const moved = useRef(false);
  const finished = index === steps.length;
  const step = steps[Math.min(index, steps.length - 1)];
  const items = library.items ?? [];
  const ofType = step.kind === "titles" ? items.filter((item) => item.type === step.type) : [];
  // Their posters, beside how many: this step's, or all of them.
  const picked = ofType.length ? ofType : items;

  // A new step: its heading takes focus (not on the first, which the page opened on).
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
  }, [index]);
  // The guide goes, and what had the focus with it: the Library it leaves takes it.
  const leave = () => {
    onDone();
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => document.querySelector("main")?.focus({ preventScroll: true }));
  };
  const go = (by: 1 | -1) => {
    moved.current = true;
    window.scrollTo({ top: 0 });
    setDirection(by > 0 ? "forward" : "back");
    setIndex((current) => Math.min(Math.max(current + by, 0), steps.length));
  };

  return (
    <section className={styles.onboarding} aria-labelledby={headingId}>
      <div className={styles.onboardingTop}>
        <p className={styles.onboardingKicker}>
          {finished ? "Set up your library" : `Set up your library · Step ${index + 1} of ${steps.length}`}
        </p>
        {!finished && (
          <button type="button" className={styles.textLink} onClick={leave}>
            Skip
          </button>
        )}
      </div>
      {/* How far: the line over it says so in words. */}
      <div className={styles.stepper} aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s.label} data-state={i < index ? "done" : i === index ? "current" : "next"} />
        ))}
      </div>
      {/* Keyed: a new step is a new element, which slides in. */}
      <div
        key={index}
        className={styles.onboardingStep}
        data-direction={index > 0 || direction === "back" ? direction : undefined}
      >
        {finished ? (
          <AllSet items={items} headingId={headingId} heading={heading} onDone={leave} />
        ) : (
          <>
            <h2 id={headingId} ref={heading} tabIndex={-1} className={styles.onboardingHeading}>
              {step.heading}
            </h2>
            <p className={styles.onboardingLead}>{step.lead}</p>
            {/* Keyed, so each step starts with an empty search. */}
            {step.kind === "titles" ? <Titles key={index} step={step} /> : <Friends />}
          </>
        )}
      </div>

      {!finished && (
        <div className={styles.onboardingNav}>
          {index > 0 && (
            <button type="button" className={styles.back} onClick={() => go(-1)}>
              Back
            </button>
          )}
          <div className={styles.pickedSoFar}>
            {picked.length > 0 && (
              <span className={styles.pickedPosters} aria-hidden="true">
                {picked.slice(0, 3).map((item) => (
                  <Poster key={titleKey(item)} title={item} sizes="32px" className={styles.pickedPoster} />
                ))}
              </span>
            )}
            <p className={styles.onboardingCount} aria-live="polite">
              {step.kind === "titles" && ofType.length
                ? `${ofType.length} ${kindOf(step.type, ofType.length)} added`
                : items.length
                  ? `${items.length} title${items.length === 1 ? "" : "s"} in your library`
                  : step.kind === "titles" && "Pick as many as you like"}
            </p>
          </div>
          <Button variant="primary" className={styles.next} onClick={() => go(1)}>
            {index === steps.length - 1 ? "Finish" : "Next"}
            {index < steps.length - 1 && <ChevronRightIcon />}
          </Button>
        </div>
      )}
    </section>
  );
}
