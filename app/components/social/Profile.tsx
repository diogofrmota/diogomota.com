"use client";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ActivityFeed } from "@/components/common/ActivityFeed";
import { LibraryIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useOpenBook } from "@/components/books/books-data";
import { useOpenTitle } from "@/components/shows/shows-data";
import { Achievements } from "@/components/trackers/Achievements";
import cardStyles from "@/components/trackers/Cards.module.css";
import { Goals } from "@/components/trackers/Goals";
import { useAppView } from "@/hooks/useAppView";
import type { SocialItem } from "@/lib/activity-types";
import { inOrderOf } from "@/lib/library-tools";
import { titleKey, type FriendItem, type TitleSummary } from "@/lib/show-types";
import type { Loved, SharedBook, SocialProfile } from "@/lib/social-types";
import { LoadError } from "../shows/TitleGrid";
import { BlockFriend, FriendRequests, Friends } from "./Friends";
import { coversOf, ProfileHeader, ProfileStats } from "./ProfileHeader";
import { BookCard, mixed, Shelf, ShowCard } from "./Shelves";
import { socialRequest, useSocialData, type SocialApp } from "./social-data";
import { useFriends } from "./useFriends";
import styles from "./Social.module.css";

const activityPath = "/activity";

/** Cheers a friend for what they finished: at once on screen, and back as it was if it couldn't be. */
function useCheer() {
  const client = useQueryClient();
  const [error, setError] = useState("");
  async function cheer(ids: string[], on: boolean) {
    const show = (cheered: boolean) =>
      client.setQueryData<SocialItem[]>(["social", activityPath], (items) =>
        items?.map((item) => (ids.includes(item.id) ? { ...item, cheered } : item)),
      );
    setError("");
    if (on) navigator.vibrate?.(10);
    await client.cancelQueries({ queryKey: ["social", activityPath] });
    show(on);
    try {
      await socialRequest("/cheers", { method: "POST", body: { ids, on } });
    } catch (error) {
      show(!on);
      setError((error as Error).message);
    }
  }
  return { cheer: (ids: string[], on: boolean) => void cheer(ids, on), error, dismiss: () => setError("") };
}

/**
 * What is new in the feed since the last visit: marked for as long as this one lasts, though
 * once the feed is in view the server is told it was seen, and Profile's tab stops counting it.
 */
function useFresh(items: readonly SocialItem[] | undefined) {
  const client = useQueryClient();
  const place = useRef<HTMLElement>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const more = items?.filter(({ id, isNew }) => isNew && !fresh.has(id)) ?? [];
  if (more.length) setFresh(new Set([...fresh, ...more.map(({ id }) => id)]));
  const until = items?.some(({ isNew }) => isNew) ? items[0].createdAt : null;
  useEffect(() => {
    const at = place.current;
    if (!until || !at) return;
    const inView = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      inView.disconnect();
      // Not told: it is new the next time too.
      socialRequest("/seen", { method: "POST", body: { until } }).then(
        () => client.invalidateQueries({ queryKey: ["social", "/friends"] }),
        () => {},
      );
    });
    inView.observe(at);
    return () => inView.disconnect();
  }, [until, client]);
  return { place, fresh };
}

/** What friends did lately, in Trackers: what they watched and what they read. Not without a friend to do it. */
function FriendsActivity({ app }: { app: SocialApp }) {
  const openTitle = useOpenTitle();
  const openBook = useOpenBook();
  const { state } = useFriends();
  const { data, error, loading, offline, retry } = useSocialData<SocialItem[]>(activityPath);
  const { cheer, error: notCheered, dismiss } = useCheer();
  const { place, fresh } = useFresh(data);
  if (!state?.friends.length) return null;
  return (
    <section ref={place} className={styles.activity} aria-labelledby="activity-heading">
      <h2 id="activity-heading">Friends&rsquo; activity</h2>
      {notCheered && <Alert onDismiss={dismiss}>{notCheered}</Alert>}
      {error ? (
        <LoadError message={error.message} onRetry={retry} />
      ) : offline ? (
        <p className={ui.muted}>You&rsquo;re offline. It loads once you&rsquo;re connected.</p>
      ) : loading ? (
        <div>
          <p role="status" className={ui.srOnly}>
            Loading activity…
          </p>
          {[1, 2, 3].map((line) => (
            <div key={line} className={styles.skeletonFeed} aria-hidden="true">
              <span className={cardStyles.skeleton} />
              <span className={cardStyles.skeleton} />
            </div>
          ))}
        </div>
      ) : (
        <ActivityFeed
          items={data ?? []}
          empty="Nothing yet. What your friends watch and read shows here."
          social={`/${app}`}
          limit={6}
          onCheer={cheer}
          fresh={fresh}
          onOpenTitle={openTitle}
          onOpenBook={({ catalogId, title, coverId }) =>
            openBook({ catalogId, title, author: "", coverId, totalPages: null })
          }
        />
      )}
    </section>
  );
}

/** The profile's shape while it loads, so nothing moves when it is here. */
function ProfileSkeleton() {
  const grey = cardStyles.skeleton;
  return (
    <>
      <h1 className={ui.srOnly}>Profile</h1>
      <p role="status" className={ui.srOnly}>
        Loading profile…
      </p>
      <div className={styles.top} aria-hidden="true">
        <div className={styles.head}>
          <div className={styles.header}>
            <div className={styles.band} />
            <div className={styles.who}>
              <span className={`${styles.avatar} ${styles.skeletonAvatar}`} />
              <div className={styles.names}>
                <span className={`${styles.skeletonName} ${grey}`} />
                <span className={`${styles.skeletonHandle} ${grey}`} />
              </div>
            </div>
          </div>
          <div className={`${styles.stats} ${styles.skeletonStats}`} />
        </div>
      </div>
    </>
  );
}

/** The first shelf's shape, under it */
function ShelfSkeleton() {
  const grey = cardStyles.skeleton;
  return (
    <div className={styles.skeletonShelf} aria-hidden="true" data-testid="skeleton">
      <span className={`${styles.skeletonHeading} ${grey}`} />
      <div>
        {[1, 2, 3, 4, 5].map((card) => (
          <div key={card}>
            <span className={`${cardStyles.poster} ${grey}`} />
            <span className={`${cardStyles.skeletonLine} ${grey}`} />
            <span className={`${cardStyles.skeletonLine} ${cardStyles.skeletonShort} ${grey}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** To the Discover of the part of Trackers this is in: a view of the same app, not a link to a page. */
function FindSomething() {
  const { setView } = useAppView();
  return (
    <Button variant="primary" onClick={() => setView("discover")}>
      Find something to add
    </Button>
  );
}

/** Nobody has added anything: on your own, where to start. */
function Nothing({ own }: { own: boolean }) {
  return (
    <div className={styles.nothing}>
      <LibraryIcon />
      {own ? (
        <>
          <p>Nothing here yet. Movies, TV shows and books you add show up here.</p>
          <FindSomething />
        </>
      ) : (
        <p>Nothing here yet: no movies, TV shows or books.</p>
      )}
    </div>
  );
}

/** The rows of covers: movies, TV shows and books together, by where they are with them. */
function Shelves({ profile, own }: { profile: SocialProfile; own: boolean }) {
  const titles = profile.shows.items;
  const books = profile.books.items;
  const titleCards = (items: (FriendItem | TitleSummary)[]) =>
    items.map((item) => <ShowCard key={titleKey(item)} item={item} />);
  const bookCards = (items: SharedBook[]) => items.map((book) => <BookCard key={book.id} book={book} own={own} />);
  const withStatus = (status: FriendItem["library"]["status"]) =>
    titles.filter((item) => item.library.status === status);
  const onShelf = (shelf: SharedBook["shelf"]) => books.filter((book) => book.shelf === shelf);
  // What they're on now is together by its latest change; the other rows take titles and books in turns.
  const now = inOrderOf(profile.inProgress, [...withStatus("watching"), ...onShelf("currently-reading")], (item) =>
    "shelf" in item ? item.id : titleKey(item),
  );
  const loved = ({ titles, books }: Loved = { titles: [], books: [] }) => ({
    count: titles.length + books.length,
    children: mixed(titleCards(titles), bookCards(books)),
  });
  const favourites = titles.filter((item) => item.library.isFavourite);
  const next = [withStatus("planned"), onShelf("want-to-read")] as const;
  const finished = [withStatus("completed"), onShelf("finished")] as const;
  const stopped = [withStatus("stopped"), onShelf("stopped")] as const;
  return (
    <>
      <Shelf heading="You both want to watch" count={profile.bothPlanned.length}>
        {titleCards(profile.bothPlanned)}
      </Shelf>
      <Shelf heading="Watching & Reading" count={now.length} large>
        {now.flatMap((item) => ("shelf" in item ? bookCards([item]) : titleCards([item])))}
      </Shelf>
      <Shelf heading="Loved, and new to you" {...loved(profile.theyLoved)} />
      <Shelf heading="You both loved" {...loved(profile.bothLoved)} />
      <Shelf heading="Favourites" count={favourites.length}>
        {titleCards(favourites)}
      </Shelf>
      <Shelf heading="Up next" count={next[0].length + next[1].length}>
        {mixed(titleCards(next[0]), bookCards(next[1]))}
      </Shelf>
      <Shelf heading="Finished" count={finished[0].length + finished[1].length}>
        {mixed(titleCards(finished[0]), bookCards(finished[1]))}
      </Shelf>
      <Shelf heading="Stopped" count={stopped[0].length + stopped[1].length}>
        {mixed(titleCards(stopped[0]), bookCards(stopped[1]))}
      </Shelf>
    </>
  );
}

/**
 * A profile in Trackers (/movies/profile, /shows/profile, /books/profile, the
 * same in each, and a friend's at /shows/profile/:id or /books/profile/:id):
 * who it is and the numbers of all of it (movies, TV shows and books), then, on
 * your own, the friend requests waiting for you, your goals for the year and your
 * progress; (on a friend's) what you both want to watch, what they’re on now, what they
 * loved, their favourites, what's next, what they've finished and what was stopped (a friend's only when they gave it a
 * thumb or made it a favourite: lib/social.ts), movies, TV shows and books
 * together, each a row of covers. Any of them opens its panel over the profile
 * (ProfilePanels). On your own, your friends and what they did lately come last
 * on a phone, and beside the covers on a wide screen.
 */
export function Profile({
  app,
  personId,
  own = false,
  username = "",
}: {
  /** Where its links to profiles go (/shows/profile/:id or /books/profile/:id). */
  app: SocialApp;
  personId?: string;
  own?: boolean;
  username?: string;
}) {
  const router = useRouter();
  const {
    data: profile,
    error,
    loading,
    offline,
    retry,
  } = useSocialData<SocialProfile>(personId ? `/profiles/${personId}` : "/profile");
  // Your friends and their activity start loading with the profile, not after it. The requests are over the
  // covers, so all of it is shown once they are here too: nothing moves down as they come. Or once they
  // failed to load, for good: Friends asks for them again as it is shown, and would be taken away for that.
  const friends = useFriends();
  useSocialData<SocialItem[]>(activityPath, own);
  // An episode or more pages, from a panel over your own: the covers have it once the panel closes.
  const { panels } = useAppView();
  const covered = panels.length > 0;
  const wasCovered = useRef(covered);
  useEffect(() => {
    if (own && wasCovered.current && !covered) retry();
    wasCovered.current = covered;
  });

  if (error)
    return (
      <div className={styles.view}>
        <h1 className={ui.heading}>Profile</h1>
        <div className={styles.nothing} role="alert">
          <LibraryIcon />
          <p>{error.message}</p>
          <Button onClick={retry}>Retry</Button>
        </div>
      </div>
    );
  if (offline)
    return (
      <div className={styles.view}>
        <h1 className={ui.heading}>Profile</h1>
        <div className={styles.nothing}>
          <LibraryIcon />
          <p role="status">You&rsquo;re offline. This loads once you&rsquo;re connected.</p>
        </div>
      </div>
    );
  if (loading || !profile || (own && !friends.answered && !friends.offline))
    return (
      <div className={styles.view} key="loading">
        <ProfileSkeleton />
        <div className={own ? `${styles.columns} ${styles.withFriends}` : styles.columns}>
          <div className={styles.shelves}>
            <ShelfSkeleton />
          </div>
        </div>
      </div>
    );
  const empty = !profile.shows.items.length && !profile.books.items.length;
  return (
    <div className={styles.view} key="profile">
      <div className={styles.top}>
        <div className={styles.head}>
          <ProfileHeader person={profile} covers={coversOf(profile)} own={own} />
          <ProfileStats shows={profile.shows} books={profile.books} />
        </div>
      </div>
      <div className={own ? `${styles.columns} ${styles.withFriends}` : styles.columns}>
        {own && <FriendRequests />}
        <div className={styles.shelves}>
          {/* Yours alone, and their sheets are the app's own (HabitPanels), which a friend's page doesn't have. */}
          {own && !personId && <Goals />}
          {own && !personId && !empty && <Achievements shows={profile.shows} books={profile.books} />}
          {empty ? <Nothing own={own} /> : <Shelves profile={profile} own={own} />}
          {own && (
            <p className={styles.import}>
              <Link href="/shows/import">Bring your movies and shows from Letterboxd</Link>
            </p>
          )}
        </div>
        {own && (
          <div className={styles.people}>
            <Friends app={app} username={username} />
            <FriendsActivity app={app} />
          </div>
        )}
      </div>
      {!own && <BlockFriend person={profile} onBlocked={() => router.replace(`/${app}/profile`)} />}
    </div>
  );
}
