import type { Thumb } from "./show-types";
import { FileProblem, isZip, readZip } from "./unzip";

// What a Letterboxd or TV Time export says, read in the browser: the zip as it was
// downloaded, or CSV files out of it. Letterboxd: watched.csv, watchlist.csv,
// diary.csv (the days), and ratings.csv and likes/films.csv, of which 4 stars or
// more, or a like, is a thumbs up. TV Time (closed in July 2026, so a file saved
// before): its tracking records, seen episodes and followed shows, whose names and
// columns changed over the years, so they are told by their columns.

/** A title of the file, as it says it: what it is on TMDB is looked up later (lib/title-import.ts). */
export type FileTitle = {
  type: "movie" | "tv";
  title: string;
  year: number | null;
  /** Its name had a country in it ("The Office (US)"), which TMDB leaves out: worth a look. */
  unsure?: boolean;
  status: "planned" | "watching" | "completed";
  /** The last episode watched. */
  season: number | null;
  episode: number | null;
  finishedOn: string | null;
  addedOn: string | null;
  thumb: Thumb;
  isFavourite: boolean;
};

export type CsvFile = { name: string; text: string };

/** The most a file is read for. */
const maxTitles = 5000;

/** A CSV file's rows, quotes and line breaks inside them included. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0]) rows.push(row);
    row = [];
  };
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && !field) quoted = true;
    else if (char === ",") endField();
    else if (char === "\n") endRow();
    else if (char !== "\r") field += char;
  }
  if (field || row.length) endRow();
  return rows;
}

type Row = Record<string, string>;

function records({ text }: CsvFile): { columns: Set<string>; rows: Row[] } {
  const [header = [], ...rows] = csvRows(text);
  const names = header.map((name) => name.trim().toLowerCase());
  return {
    columns: new Set(names),
    rows: rows.map((row) => Object.fromEntries(names.map((name, i) => [name, (row[i] ?? "").trim()]))),
  };
}

/** The day of "2021-03-04" or "2021-03-04 20:11:22", if it is one. */
function dayOf(text: string | undefined): string | null {
  const day = /^((?:19|20)\d{2}-\d{2}-\d{2})/.exec(text ?? "")?.[1];
  if (!day) return null;
  const time = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(day) ? day : null;
}
function yearOf(text: string | undefined): number | null {
  const year = Number(/^\d{4}/.exec(text ?? "")?.[0]);
  return year >= 1870 && year <= 2200 ? year : null;
}
const latest = (a: string | null, b: string | null) => ((a ?? "") > (b ?? "") ? a : b);
const yes = (text: string | undefined) => /^(1|true|yes)$/i.test(text ?? "");

/** The titles, each once: `of` finds one, or makes it as only planned. */
function collection() {
  const titles = new Map<string, FileTitle>();
  const of = (type: FileTitle["type"], title: string, year: number | null, unsure = false): FileTitle => {
    const key = `${type}|${title.toLowerCase()}|${year ?? ""}`;
    let entry = titles.get(key);
    if (!entry) {
      entry = {
        type,
        title: title.slice(0, 300),
        year,
        ...(unsure && { unsure }),
        status: "planned",
        season: null,
        episode: null,
        finishedOn: null,
        addedOn: null,
        thumb: null,
        isFavourite: false,
      };
      titles.set(key, entry);
    }
    return entry;
  };
  return { titles, of };
}

type Titles = ReturnType<typeof collection>;

function readLetterboxd(file: CsvFile, rows: Row[], columns: Set<string>, { of }: Titles, liked: Set<string>) {
  const path = file.name.toLowerCase();
  const name = path.split("/").at(-1)!;
  const isLikes = /likes?\/films/.test(path) || /^films/.test(name);
  const kind = columns.has("watched date")
    ? "diary"
    : isLikes
      ? "likes"
      : /watchlist/.test(name)
        ? "watchlist"
        : columns.has("rating")
          ? "ratings"
          : /watched/.test(name)
            ? "watched"
            : null;
  if (!kind) return;
  for (const row of rows) {
    if (!row.name) continue;
    const year = yearOf(row.year);
    if (kind === "likes") {
      liked.add(`movie|${row.name.toLowerCase()}|${year ?? ""}`);
      continue;
    }
    const entry = of("movie", row.name, year);
    entry.addedOn = latest(entry.addedOn, dayOf(row.date));
    if (kind === "watchlist") continue;
    entry.status = "completed";
    if (kind === "diary") entry.finishedOn = latest(entry.finishedOn, dayOf(row["watched date"]));
    if (Number(row.rating) >= 4) entry.thumb = 1;
  }
}

/** "Doctor Who (2005)" is Doctor Who, of 2005; "The Office (US)" is The Office, perhaps. */
function showName(text: string): { title: string; year: number | null; unsure: boolean } {
  const [, title, year] = /^(.+?)\s*\(((?:19|20)\d{2})\)$/.exec(text) ?? [];
  if (title) return { title, year: Number(year), unsure: false };
  const [, plain] = /^(.+?)\s*\((?:US|UK|AU|CA|NZ)\)$/i.exec(text) ?? [];
  return { title: plain ?? text, year: null, unsure: !!plain };
}

const column = (row: Row, ...names: string[]) => names.map((name) => row[name]).find(Boolean) ?? "";

function readTvTime(rows: Row[], { of }: Titles) {
  for (const row of rows) {
    const kind = (row.type ?? "").toLowerCase();
    const day = dayOf(column(row, "created_at", "updated_at"));
    const watched = !/towatch|follow/.test(kind);
    if (row.movie_name) {
      const entry = of("movie", row.movie_name, yearOf(row.release_date));
      entry.addedOn = latest(entry.addedOn, day);
      if (!/^(re)?watch/.test(kind)) continue;
      entry.status = "completed";
      entry.finishedOn = latest(entry.finishedOn, day);
      continue;
    }
    const name = column(row, "series_name", "tv_show_name", "show_name");
    if (!name) continue;
    // Its last episode as a whole: "map[ep_id:1 ep_no:4 s_no:2]".
    const last = row.most_recent_ep_watched ?? "";
    const season = Number(
      column(row, "season_number", "episode_season_number", "s_no") || /\bs_no:(\d+)/.exec(last)?.[1],
    );
    const episode = Number(column(row, "episode_number", "ep_no") || /\bep_no:(\d+)/.exec(last)?.[1]);
    const isEpisode = watched && Number.isInteger(season) && Number.isInteger(episode) && episode > 0;
    const seen = Number(row.nb_episodes_seen) > 0;
    // One no longer followed, and never watched, isn't theirs any more.
    const dropped = ["is_followed", "active"].some((flag) => row[flag] && !yes(row[flag]));
    if (!isEpisode && !seen && dropped) continue;
    const { title, year, unsure } = showName(name);
    const entry = of("tv", title, year, unsure);
    entry.addedOn = latest(entry.addedOn, day);
    if (yes(row.is_favorited) || yes(row.is_favorite)) entry.isFavourite = true;
    if (!isEpisode && !seen) continue;
    entry.status = "watching";
    // Season 0 is its specials, which say nothing of how far it is.
    if (!isEpisode || season < 1 || season > 1000 || episode > 10_000) continue;
    const [s, e] = [entry.season ?? 0, entry.episode ?? 0];
    if (season > s || (season === s && episode > e)) [entry.season, entry.episode] = [season, episode];
    entry.finishedOn = latest(entry.finishedOn, day);
  }
}

/** The titles in these CSV files, and where they are from; the ones that are something else are left out. */
export function titlesIn(files: readonly CsvFile[]): { from: "Letterboxd" | "TV Time"; titles: FileTitle[] } {
  const collected = collection();
  const liked = new Set<string>();
  let from: "Letterboxd" | "TV Time" | null = null;
  for (const file of files) {
    const { columns, rows } = records(file);
    if (columns.has("name") && columns.has("letterboxd uri")) {
      from = "Letterboxd";
      readLetterboxd(file, rows, columns, collected, liked);
    } else if (["movie_name", "series_name", "tv_show_name"].some((name) => columns.has(name))) {
      from ??= "TV Time";
      readTvTime(rows, collected);
    }
  }
  for (const key of liked) {
    const entry = collected.titles.get(key);
    if (entry) entry.thumb = 1;
  }
  const titles = [...collected.titles.values()];
  if (!from || !titles.length)
    throw new FileProblem(
      "No movies or TV shows found in it. Choose the zip file from Letterboxd or TV Time, or the CSV files in it.",
    );
  if (titles.length > maxTitles)
    throw new FileProblem(`It has more than ${maxTitles.toLocaleString("en-GB")} titles, which is too many at once.`);
  return { from, titles };
}

/**
 * The files of an export worth reading: not Letterboxd's deleted and orphaned
 * ones or its lists, nor what TV Time kept besides (comments, votes, notifications).
 */
const wanted = (path: string) =>
  /\.csv$/i.test(path) &&
  !/(^|\/)(deleted|orphaned|lists|__MACOSX)\//i.test(path) &&
  !/comment|notif|emotion|vote|reaction|token|device|friend|badge|\bip/i.test(path.split("/").at(-1)!);

/** The largest file read: an export is a few megabytes. */
const maxUpload = 60 * 1024 * 1024;

/** The CSV files in what was chosen: zips opened, the rest as they are. */
export async function csvFilesIn(chosen: readonly File[]): Promise<CsvFile[]> {
  const files: CsvFile[] = [];
  for (const file of chosen) {
    if (file.size > maxUpload) throw new FileProblem("This file is too large to be an export.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isZip(bytes)) files.push(...(await readZip(bytes, wanted)));
    else files.push({ name: file.name, text: new TextDecoder().decode(bytes) });
  }
  return files;
}
