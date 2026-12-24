"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { CheckIcon, DownloadIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { ApiError, apiRequest } from "@/lib/api-request";
import { titleKey } from "@/lib/show-types";
import { importBatch, type FoundTitle } from "@/lib/social-types";
import { csvFilesIn, titlesIn, type FileTitle } from "@/lib/title-files";
import { FileProblem } from "@/lib/unzip";
import styles from "./ImportTitles.module.css";

/** A title of the file with what it is on TMDB. */
type Match = { from: FileTitle; found: FoundTitle };
type Preview = { source: string; ready: Match[]; check: Match[]; there: number; missing: FileTitle[] };
type Totals = { added: number; there: number; gone: number };

const count = (n: number) => n.toLocaleString("en-GB");
const titles = (n: number) => `${count(n)} ${n === 1 ? "title" : "titles"}`;
const named = ({ title, year }: Pick<FileTitle, "title" | "year">) => (year ? `${title} (${year})` : title);
const batches = <T,>(items: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(items.length / importBatch) }, (_, i) =>
    items.slice(i * importBatch, (i + 1) * importBatch),
  );

/** Waits, unless the page is left meanwhile. */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    });
  });

/** One batch, sent again when the server asks to wait a little, or can't be reached for a moment. */
async function sendBatch<T>(path: "lookup" | "save", body: object, signal: AbortSignal): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await apiRequest<T>(`/api/shows/import/${path}`, {
        method: "POST",
        body,
        signal,
        fallback: "Something went wrong. Try again.",
      });
    } catch (error) {
      if (!(error instanceof ApiError) || tries >= 5 || !(error.status === 429 || error.status >= 502)) throw error;
      await pause(Math.min(error.retryAfterMs ?? 2000 * (tries + 1), 60_000), signal);
    }
  }
}

/** What will be added of it: "Watching, season 2 episode 5". */
function detailText({ status, season, episode, finishedOn, thumb }: FileTitle): string {
  const where =
    status === "completed"
      ? finishedOn
        ? `Watched on ${new Date(`${finishedOn}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`
        : "Watched"
      : status === "planned"
        ? "Planned"
        : season && episode
          ? `Watched up to season ${season} episode ${episode}`
          : "Watching";
  return thumb === 1 ? `${where}, liked` : where;
}

/** The first of a long list, then the rest at once. */
const rowsShown = 50;

/** Titles to choose from, all of them ticked or none to start with. */
function Choices({
  heading,
  note,
  matches,
  chosen,
  onChange,
}: {
  heading: string;
  note: string;
  matches: readonly Match[];
  chosen: ReadonlySet<string>;
  onChange: (keys: readonly string[], on: boolean) => void;
}) {
  const id = useId();
  const [all, setAll] = useState(false);
  if (!matches.length) return null;
  const keys = matches.map(({ found }) => titleKey(found.title));
  const everyone = keys.every((key) => chosen.has(key));
  return (
    <section className={ui.card} aria-labelledby={id}>
      <h2 id={id} className={ui.cardHeading}>
        {heading} ({count(matches.length)})
      </h2>
      <p className={ui.muted}>{note}</p>
      <Button onClick={() => onChange(keys, !everyone)}>{everyone ? "Choose none" : "Choose all"}</Button>
      <ul className={styles.titles}>
        {(all ? matches : matches.slice(0, rowsShown)).map(({ from, found }, i) => (
          <li key={keys[i]}>
            <label>
              <input
                type="checkbox"
                checked={chosen.has(keys[i])}
                onChange={(event) => onChange([keys[i]], event.target.checked)}
              />
              <span>
                <strong>{named(found.title)}</strong>
                {/* What the file called it, when that isn't surely this one. */}
                {!found.sure || from.unsure ? <span>In your file: {named(from)}</span> : null}
                <span>
                  {found.title.type === "tv" ? "TV show" : "Movie"} · {detailText(from)}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {!all && matches.length > rowsShown && (
        <Button onClick={() => setAll(true)}>Show all {count(matches.length)}</Button>
      )}
    </section>
  );
}

/**
 * Import from Letterboxd or TV Time (/shows/import): choose the file, which is
 * read here and never leaves the device; its titles are looked up on TMDB, a few
 * at a time; then what was found to choose from, with the doubtful ones apart and
 * not ticked, and what wasn't; and the ones chosen are added. What is in the
 * library already stays as it is, so the same file can be chosen again.
 */
export function ImportTitles() {
  const fileId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [work, setWork] = useState<{ doing: string; done: number; of: number } | null>(null);
  // `again`: when trying the same once more can help.
  const [error, setError] = useState<{ text: string; again: boolean } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [saved, setSaved] = useState<Totals | null>(null);
  // What was chosen last, for Retry; and stopping when the page is left.
  const files = useRef<readonly File[]>([]);
  const left = useRef<AbortController | null>(null);
  useEffect(() => () => left.current?.abort(), []);

  const step = saved ? "done" : preview ? "preview" : "choose";
  // Each step takes the last one's place: the focus goes to what it is.
  useEffect(() => {
    if (step !== "choose") heading.current?.focus();
  }, [step]);

  async function run(job: (signal: AbortSignal) => Promise<void>) {
    left.current?.abort();
    const controller = new AbortController();
    left.current = controller;
    setError(null);
    try {
      await job(controller.signal);
    } catch (reason) {
      if (controller.signal.aborted) return;
      setError(
        reason instanceof ApiError
          ? { text: reason.message, again: true }
          : {
              text:
                reason instanceof FileProblem
                  ? reason.message
                  : "Couldn't read this file. Choose the zip or CSV file as it was downloaded.",
              again: false,
            },
      );
    }
    if (left.current === controller) setWork(null);
  }

  const look = () =>
    run(async (signal) => {
      setWork({ doing: "Reading the file", done: 0, of: 0 });
      const { from: source, titles: all } = titlesIn(await csvFilesIn(files.current));
      const result: Preview = { source, ready: [], check: [], there: 0, missing: [] };
      const seen = new Set<string>();
      let done = 0;
      setWork({ doing: "Looking up your titles", done, of: all.length });
      for (const batch of batches(all)) {
        const found = await sendBatch<(FoundTitle | null)[]>(
          "lookup",
          { titles: batch.map(({ type, title, year }) => ({ type, title, year })) },
          signal,
        );
        batch.forEach((from, i) => {
          const match = found[i];
          if (!match) return result.missing.push(from);
          // Two names in the file for one title: the first is the one.
          const key = titleKey(match.title);
          if (seen.has(key)) return;
          seen.add(key);
          if (match.there) result.there++;
          else (match.sure && !from.unsure ? result.ready : result.check).push({ from, found: match });
        });
        done += batch.length;
        setWork({ doing: "Looking up your titles", done, of: all.length });
      }
      setChosen(new Set(result.ready.map(({ found }) => titleKey(found.title))));
      setPreview(result);
    });

  const save = () =>
    run(async (signal) => {
      const picked = [...preview!.ready, ...preview!.check].filter(({ found }) => chosen.has(titleKey(found.title)));
      const totals: Totals = { added: 0, there: 0, gone: 0 };
      let done = 0;
      setWork({ doing: "Adding your titles", done, of: picked.length });
      for (const batch of batches(picked)) {
        const answer = await sendBatch<Totals>(
          "save",
          {
            titles: batch.map(({ from, found }) => ({
              type: found.title.type,
              tmdbId: found.title.tmdbId,
              status: from.status,
              season: from.season,
              episode: from.episode,
              finishedOn: from.finishedOn,
              addedOn: from.addedOn,
              thumb: from.thumb,
              isFavourite: from.isFavourite,
            })),
          },
          signal,
        );
        for (const key of ["added", "there", "gone"] as const) totals[key] += answer[key];
        done += batch.length;
        setWork({ doing: "Adding your titles", done, of: picked.length });
      }
      setSaved(totals);
    });

  return (
    <div className={`${ui.view} ${ui.stack}`}>
      <header className={styles.top}>
        <h1 ref={heading} tabIndex={-1} className={`${ui.heading} ${styles.heading}`}>
          {step === "done" ? "Your titles are here" : step === "preview" ? "Choose what to add" : "Import your titles"}
        </h1>
        {step === "choose" && <p className={ui.muted}>Bring your library from Letterboxd or TV Time in one go.</p>}
      </header>

      {step === "choose" && (
        <>
          {!work && (
            <div className={styles.drop}>
              <span className={styles.icon} aria-hidden="true">
                <DownloadIcon />
              </span>
              <label htmlFor={fileId} className={styles.dropLabel}>
                Choose the zip file, or the CSV files in it
              </label>
              {/* All of the box: a tap opens the files, and one dropped on it is chosen. */}
              <input
                id={fileId}
                type="file"
                accept=".zip,.csv,application/zip,text/csv"
                multiple
                className={styles.dropInput}
                onChange={(event) => {
                  files.current = [...(event.target.files ?? [])];
                  // The same file can be chosen again.
                  event.target.value = "";
                  if (files.current.length) void look();
                }}
              />
              <span className={`${ui.button} ${ui.primary} ${styles.browse}`} aria-hidden="true">
                Choose a file
              </span>
              <p className={styles.private}>
                It stays on your device: only names and years are sent, to find your titles. You choose what to add
                next.
              </p>
            </div>
          )}
          {!work && (
            <div className={styles.sources}>
              <section className={ui.card} aria-labelledby={`${fileId}-letterboxd`}>
                <h2 id={`${fileId}-letterboxd`} className={ui.cardHeading}>
                  From Letterboxd
                </h2>
                <ol className={styles.how}>
                  <li>On letterboxd.com, open Settings, then Data.</li>
                  <li>Choose Export your data.</li>
                  <li>Choose the zip file it gives you here.</li>
                </ol>
                <p className={styles.what}>
                  Your watched films, watchlist, diary dates and likes come over. Star ratings don&rsquo;t: 4 stars or
                  more is a thumbs up here.
                </p>
              </section>
              <section className={ui.card} aria-labelledby={`${fileId}-tvtime`}>
                <h2 id={`${fileId}-tvtime`} className={ui.cardHeading}>
                  From TV Time
                </h2>
                <p className={styles.what}>
                  TV Time closed in July 2026, so this needs the data file you saved from it before. Your shows, how far
                  you are in each, and your movies come over.
                </p>
              </section>
            </div>
          )}
        </>
      )}

      {step === "preview" && preview && !work && (
        <>
          <p className={ui.muted}>
            From {preview.source}.{" "}
            {preview.there > 0 && `${titles(preview.there)} already in your library, left as they are. `}
            Your friends&rsquo; activity says nothing of what you add here.
          </p>
          <Choices
            heading="Found"
            note="These are surely the ones in your file."
            matches={preview.ready}
            chosen={chosen}
            onChange={choose}
          />
          <Choices
            heading="Check these"
            note="These may be something else with a similar name. Tick the ones that are right."
            matches={preview.check}
            chosen={chosen}
            onChange={choose}
          />
          {preview.missing.length > 0 && (
            <details className={ui.card}>
              <summary className={styles.summary}>Not found ({count(preview.missing.length)})</summary>
              <p className={ui.muted}>TMDB has nothing by these names. You can search for them in Discover.</p>
              <ul className={styles.missing}>
                {preview.missing.map((title) => (
                  <li key={`${title.type}|${title.title}|${title.year}`}>{named(title)}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      {work && (
        <div className={ui.card}>
          <p role="status" className={styles.doing}>
            {work.doing}…
          </p>
          {work.of > 0 && (
            <>
              <progress className={styles.progress} aria-label={work.doing} value={work.done} max={work.of} />
              <p className={ui.muted}>
                {count(work.done)} of {count(work.of)}. Keep this page open.
              </p>
            </>
          )}
        </div>
      )}
      {error && <Alert onRetry={error.again ? () => void (preview ? save() : look()) : undefined}>{error.text}</Alert>}

      {step === "preview" && preview && !work && (
        <div className={styles.actions}>
          <Button variant="primary" disabled={!chosen.size} onClick={() => void save()}>
            {chosen.size ? `Add ${titles(chosen.size)}` : "Nothing chosen"}
          </Button>
          <Button
            onClick={() => {
              setPreview(null);
              setError(null);
            }}
          >
            Choose another file
          </Button>
        </div>
      )}

      {saved && (
        <div className={`${ui.card} ${styles.saved}`}>
          <span className={styles.icon} aria-hidden="true">
            <CheckIcon />
          </span>
          <p role="status" className={styles.doing}>
            Added {titles(saved.added)} to your library.
          </p>
          {saved.there > 0 && <p className={ui.muted}>{titles(saved.there)} already there, left as they are.</p>}
          {saved.gone > 0 && <p className={ui.muted}>{titles(saved.gone)} no longer on TMDB, not added.</p>}
          <div className={ui.actions}>
            <Link href="/movies" className={`${ui.button} ${ui.primary}`}>
              Open Movies
            </Link>
            <Link href="/shows" className={ui.button}>
              Open TV Shows
            </Link>
          </div>
        </div>
      )}
    </div>
  );

  function choose(keys: readonly string[], on: boolean) {
    setChosen((before) => {
      const next = new Set(before);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  }
}
