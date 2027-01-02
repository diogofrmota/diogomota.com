"use client";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, useRef } from "react";
import { defineChanges, setupChanges, unlessGone, useChanges } from "@/components/common/changes";
import { Alert } from "@/components/common/ui";
import type { useUndo } from "@/components/common/Undo";
import { askAbout, stopAsking } from "@/components/trackers/asked";
import { celebrate } from "@/components/trackers/moments";
import { journalNow, keepLog, logOf, setupJournal, type Log } from "@/components/trackers/journal";
import {
  changeEntry,
  completedKind,
  formatEpisode,
  isBefore,
  libraryStats,
  progressChange,
  progressOf,
  titleKey,
  today,
  upNext,
  type LibraryChange,
  type LibraryItem,
  type LibraryStatus,
  type TitleDetail,
  type TitleSummary,
} from "@/lib/show-types";
import { movesTitle } from "@/lib/library-tools";
import {
  addToDays,
  milestonesOf,
  nthOf,
  takenBack,
  titleDays,
  type FinishedKind,
  type Milestone,
  type TrackedDay,
} from "@/lib/tracker-progress";
import { forgetShowsData, showsKey, showsRequest } from "./shows-data";

type TitleRef = Pick<TitleSummary, "type" | "tmdbId">;
const entryPath = (title: TitleRef) => `/library/${title.type}/${title.tmdbId}`;
/** Only what says which title it is: the rest of a card's isn't kept with the change. */
const refOf = ({ type, tmdbId }: TitleRef): TitleRef => ({ type, tmdbId });
const same = (a: TitleRef, b: TitleRef) => a.type === b.type && a.tmdbId === b.tmdbId;

const libraryKey = showsKey("/library");
// Adds and changes go one at a time, in the order they were made (adding a
// title back right after removing it works), so the server applies them in
// that order as well.
const queue = { queryKey: libraryKey, scope: "shows-library", waitFor: ["shows"] };

// A change to an entry of the library (components/common/changes.ts). It must do
// nothing when the title is gone, and be safe to repeat. `log`: what it does to the days
// the goals and the recaps are made from (components/trackers/journal.ts); not sent.
type Change =
  { kind: "change"; title: TitleRef; fields: LibraryChange; log?: Log } | { kind: "remove"; title: TitleRef };
type Add = { title: TitleRef; status: LibraryStatus };

// Changed titles go first, as the server lists them (latest change first), but for what moves none (movesTitle).
function applyChange(items: LibraryItem[], change: Change): LibraryItem[] {
  const item = items.find((i) => same(i, change.title));
  if (!item) return items;
  if (change.kind === "remove") return items.filter((i) => i !== item);
  const changed = { ...item, library: changeEntry(item, change.fields) };
  return movesTitle(item.library.status, change.fields)
    ? [changed, ...items.filter((i) => i !== item)]
    : items.map((i) => (i === item ? changed : i));
}

// Discover's For You is made from the library: once it changes, it loads again when next shown.
const forgetForYou = (client: QueryClient) => forgetShowsData(client, (path) => path.endsWith("/for-you"));

/** Whether it changes what was watched, or when: not a thumb, say. */
const movesDays = (change: Change) =>
  change.kind === "remove" || ["status", "currentSeason", "finishedOn"].some((field) => field in change.fields);

const libraryChanges = defineChanges<LibraryItem[], Change>({
  ...queue,
  changeKey: ["shows", "library-change"],
  apply: applyChange,
  send: ({ title, ...change }) =>
    change.kind === "change"
      ? showsRequest(entryPath(title), { method: "PATCH", body: change.fields, queued: true })
      : showsRequest(entryPath(title), { method: "DELETE", queued: true }).catch(unlessGone),
  onSaved: (client, change) => {
    forgetForYou(client);
    if (movesDays(change)) keepLog(client, change.kind === "change" ? change.log : undefined, queue.waitFor);
  },
});

// Not shown until the server answers: it has the title's details, from TMDB.
const libraryAdds = defineChanges<LibraryItem[], Add>({
  ...queue,
  changeKey: ["shows", "library-add"],
  apply: (items) => items,
  send: ({ title, status }) =>
    showsRequest<TitleDetail>("/library", {
      method: "POST",
      body: { type: title.type, tmdbId: title.tmdbId, status },
      queued: true,
    }),
  keep: (items, _add, answer) => {
    const detail = answer as TitleDetail;
    const { type, tmdbId, title, year, posterPath, rating, runtime, episodeRuntime, episodesPerSeason } = detail;
    const item: LibraryItem = {
      type,
      tmdbId,
      title,
      year,
      posterPath,
      rating,
      runtime,
      episodeRuntime,
      episodesPerSeason,
      upcoming: detail.upcoming,
      ended: detail.ended,
      library: detail.library!,
    };
    return [item, ...items.filter((i) => !same(i, item))];
  },
  // Already there: added in another tab or on another device.
  reloadAfter: [409],
  onSaved: forgetForYou,
});

/** QueryProvider's setup. */
export function setupShows(client: QueryClient) {
  setupChanges(client, libraryAdds);
  setupChanges(client, libraryChanges);
  setupJournal(client);
}

const whatIs = ({ type }: TitleRef): FinishedKind => (type === "movie" ? "movie" : "show");

/**
 * What a change finished: a movie, a TV show, or a season of it with an episode just watched.
 * Said to have been finished today only after it was added (FinishedToday) counts as well.
 */
function finishedBy(
  was: LibraryItem,
  is: LibraryItem,
  change: LibraryChange,
  after: Parameters<typeof nthOf>[2],
): Milestone[] {
  const { status, finishedOn } = is.library;
  if (status === "completed") {
    const before = was.library;
    if (before.status === "completed" && (before.finishedOn || finishedOn !== today())) return [];
    const [what, forGood] = [whatIs(is), is.type === "tv" && completedKind(is) === "ended"];
    return [
      {
        kind: "finished",
        what,
        title: is.title,
        ...(forGood && { forGood }),
        ...nthOf(what, finishedOn, after, today()),
      },
    ];
  }
  if (is.type !== "tv") return [];
  const [before, now] = [progressOf(was.library), progressOf(is.library)];
  return change.watchedOn &&
    now &&
    (!before || isBefore(before, now)) &&
    now.episode === is.episodesPerSeason?.[now.season - 1]
    ? [{ kind: "season", season: now.season, title: is.title }]
    : [];
}

/** What the tick on the card of a TV show being watched does: its next episode, which completes it when it is the last, or (none left) the show itself. */
type Tick = { label: string; button: string; fields: LibraryChange; done: string };

/** The tick of a title's card, or null: only a show being watched has one, and not while it waits for an episode to air. */
export function tickOf(item: LibraryItem): Tick | null {
  if (item.type !== "tv" || item.library.status !== "watching" || !item.episodesPerSeason?.length) return null;
  const progress = progressOf(item.library);
  const next = upNext(item, progress);
  if (next && !next.ready) return null;
  if (!next)
    return {
      label: "Completed",
      button: `Mark ${item.title} as completed`,
      fields: { status: "completed" },
      done: `Completed “${item.title}”`,
    };
  const episode = formatEpisode(next.episode);
  const fields = { ...progressChange(item, next.episode), watchedOn: today() };
  return {
    label: episode,
    button: `Mark ${episode} of ${item.title} as watched`,
    fields,
    done: fields.status ? `Completed “${item.title}”` : `Watched ${episode} of “${item.title}”`,
  };
}

/** A second tap this soon after one is the same tap (Library's `once`). */
const sameTapMs = 600;

/** `quiet`: nothing is celebrated. The guide fills a library with what was seen long ago. */
type How = { quiet?: boolean };

export type Library = {
  /** The user's library, latest change first; null until it has loaded. */
  items: LibraryItem[] | null;
  /** Why the last load failed ("" once one works), also while items kept from before are shown. */
  loadError: string;
  /** Whether it has loaded (or failed to) since the app opened: items until then may be the ones kept from before. */
  checked: boolean;
  /** Why the last refused change was undone. */
  error: string;
  dismissError: () => void;
  reload: () => void;
  find: (title: TitleRef) => LibraryItem | undefined;
  /** Adds a title; rejects with the error message if the server refuses. `quiet`: added as Completed, nothing is celebrated. */
  add: (title: TitleRef & Pick<TitleSummary, "title">, status: LibraryStatus, how?: How) => Promise<void>;
  /** Changes a title. Moved to Completed, it was finished today, unless `fields` says when. */
  change: (title: TitleRef, fields: LibraryChange, how?: How) => void;
  /** The tick on its card (tickOf): done at once, with Undo for a few seconds. */
  tick: (title: TitleRef) => void;
  /**
   * What one tap on a card does: `run`, unless it is the second tap of a double one. A title
   * that `run` takes out of its section (`leaves`) leaves another under the finger, so
   * then no title takes that second tap.
   */
  once: (title: TitleRef, run: () => void, leaves?: boolean) => void;
  /** Takes a title out, with Undo for a few seconds before it's sent. */
  remove: (title: TitleSummary) => void;
  undo: ReturnType<typeof useUndo>;
};

const LibraryContext = createContext<Library | null>(null);

export function useLibrary(): Library {
  const library = useContext(LibraryContext);
  if (!library) throw new Error("useLibrary must be used inside a LibraryProvider");
  return library;
}

// The user's library for the whole Shows app. It loads with the app, and again
// when the page is shown again, for changes made on another device; it is kept
// in this browser for offline use.
export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: libraryKey,
    queryFn: ({ signal }) => showsRequest<LibraryItem[]>("/library", { signal }),
    meta: { persist: true },
  });
  const { shown, latest, change, error, dismissError, reload, undo, hidden } = useChanges(libraryChanges, query.data);
  const { mutateAsync: addTitle } = useMutation<unknown, Error, Add>({ mutationKey: libraryAdds.changeKey });

  const tapped = useRef({ key: "", at: 0, leaves: false });
  // What the last change of each title did to the days, for its Undo to take back.
  const lastDays = useRef(new Map<string, TrackedDay[]>());

  const library = useMemo<Library>(() => {
    const changeTitle = (title: TitleRef, fields: LibraryChange, { quiet }: How = {}) => {
      const find = () => latest.current?.find((item) => same(item, title));
      const item = find();
      const was = item?.library.status;
      // The day it was done, sent with it: kept offline, it can be days before the server has it.
      const finished = fields.status === "completed" && was !== "completed" && { finishedOn: today() };
      const made = { ...finished, ...fields };
      const key = titleKey(title);
      const days = fields.undo ? takenBack(lastDays.current.get(key) ?? []) : item ? titleDays(item, made) : [];
      if (days.length && !fields.undo) lastDays.current.set(key, days);
      else lastDays.current.delete(key);

      const counts = () => {
        const { moviesCompleted, tvCompleted, episodesWatched } = libraryStats(latest.current ?? []);
        return { movies: moviesCompleted, shows: tvCompleted, episodes: episodesWatched };
      };
      const [journal, before] = [journalNow(client), counts()];
      change({ kind: "change", title: refOf(title), fields: made, log: logOf(days) });
      const changed = find();
      if (changed?.library.status !== "completed") stopAsking(key);
      if (!item || !changed || fields.undo) return;
      const { status, thumb, isFavourite } = changed.library;
      if (was === "watching" && status === "completed" && !thumb && !isFavourite) askAbout(key);
      if (quiet) return;
      const after = journal && { ...journal, days: addToDays(journal.days, days), counts: counts() };
      celebrate([
        ...(after ? milestonesOf({ ...journal, counts: before }, after, today()) : []),
        ...finishedBy(item, changed, made, after),
      ]);
    };
    const once: Library["once"] = (title, run, leaves = true) => {
      const key = titleKey(title);
      const last = tapped.current;
      if ((last.leaves || last.key === key) && Date.now() - last.at < sameTapMs) return;
      tapped.current = { key, at: Date.now(), leaves };
      run();
    };
    const items = shown?.filter((item) => !hidden.has(titleKey(item))) ?? null;
    return {
      items,
      // Also with a library kept from before (it may be out of date), which stays shown.
      loadError: query.error?.message ?? "",
      // Not only isFetchedAfterMount, which restoring the kept library also sets: the load that follows has to be done.
      checked: query.isFetchedAfterMount && !query.isFetching,
      error,
      dismissError,
      reload,
      find: (title) => items?.find((item) => same(item, title)),
      add: async (title, status, how) => {
        const there = hidden.has(titleKey(title)) && latest.current?.find((item) => same(item, title));
        if (there) {
          // Just removed, its Undo still showing: it is still on the server, so it is put back.
          undo.undo();
          if (there.library.status !== status) changeTitle(title, { status }, how);
          return;
        }
        await addTitle({ title: refOf(title), status });
        dismissError();
        if (status === "completed" && !how?.quiet)
          celebrate([{ kind: "finished", what: whatIs(title), title: title.title }], { added: true });
      },
      change: (title, fields, how) => {
        // Changed since a tick: its Undo would take this back too.
        if (undo.pending && !undo.pending.id) undo.commit();
        changeTitle(title, fields, how);
      },
      tick: (title) => {
        const item = latest.current?.find((i) => same(i, title));
        const tick = item && tickOf(item);
        if (!tick) return;
        const { status, currentSeason, currentEpisode } = item.library;
        const back: LibraryChange = {
          ...(tick.fields.status && { status }),
          currentSeason,
          currentEpisode,
          undo: true,
        };
        const run = () => {
          changeTitle(title, tick.fields);
          undo.schedule({
            label: tick.done,
            // Done already: nothing is left for when the Undo goes.
            commit: () => {},
            onUndo: () => changeTitle(title, back),
          });
        };
        // With an episode ticked its card stays where it is; with the show completed, it goes.
        once(title, run, !!tick.fields.status);
      },
      once,
      remove: (title) => {
        dismissError();
        undo.schedule({
          id: titleKey(title),
          label: `Removed “${title.title}”`,
          commit: () => change({ kind: "remove", title: refOf(title) }),
        });
      },
      undo,
    };
  }, [
    shown,
    latest,
    hidden,
    query.error,
    query.isFetchedAfterMount,
    query.isFetching,
    error,
    dismissError,
    reload,
    change,
    undo,
    addTitle,
    client,
  ]);

  return <LibraryContext value={library}>{children}</LibraryContext>;
}

/** The last refused change, with a button to dismiss it. */
export function ChangeError({ className }: { className: string }) {
  const { error, dismissError } = useLibrary();
  if (!error) return null;
  return (
    <Alert className={className} onDismiss={dismissError}>
      {error}
    </Alert>
  );
}
