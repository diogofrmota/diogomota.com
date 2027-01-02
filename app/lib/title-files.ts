import type { Thumb } from "./show-types";
import { FileProblem, isZip, readZip } from "./unzip";

// What a Letterboxd export says, read in the browser: the zip as it was downloaded,
// or CSV files out of it. Movies only: watched.csv, watchlist.csv, diary.csv (the
// days), and ratings.csv and likes/films.csv, of which 4 stars or more, or a like,
// is a thumbs up.

/** A movie of the file, as it says it: what it is on TMDB is looked up later (lib/title-import.ts). */
export type FileTitle = {
  title: string;
  year: number | null;
  status: "planned" | "completed";
  finishedOn: string | null;
  addedOn: string | null;
  thumb: Thumb;
};

type CsvFile = { name: string; text: string };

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

/** The day of "2021-03-04", if it is one. */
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

/** The movies by their name and year, each once, and the ones liked. */
type Collected = { titles: Map<string, FileTitle>; liked: Set<string> };

const keyOf = (title: string, year: number | null) => `${title.toLowerCase()}|${year ?? ""}`;

/** The one of this name and year, or a new one, as only planned. */
function titleOf(titles: Collected["titles"], title: string, year: number | null): FileTitle {
  const key = keyOf(title, year);
  let entry = titles.get(key);
  if (!entry) {
    entry = { title: title.slice(0, 300), year, status: "planned", finishedOn: null, addedOn: null, thumb: null };
    titles.set(key, entry);
  }
  return entry;
}

function readRows(file: CsvFile, rows: Row[], columns: Set<string>, { titles, liked }: Collected) {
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
      liked.add(keyOf(row.name, year));
      continue;
    }
    const entry = titleOf(titles, row.name, year);
    entry.addedOn = latest(entry.addedOn, dayOf(row.date));
    if (kind === "watchlist") continue;
    entry.status = "completed";
    if (kind === "diary") entry.finishedOn = latest(entry.finishedOn, dayOf(row["watched date"]));
    if (Number(row.rating) >= 4) entry.thumb = 1;
  }
}

/** The movies in these CSV files; the files that are something else are left out. */
export function titlesIn(files: readonly CsvFile[]): FileTitle[] {
  const collected: Collected = { titles: new Map(), liked: new Set() };
  for (const file of files) {
    const { columns, rows } = records(file);
    if (columns.has("name") && columns.has("letterboxd uri")) readRows(file, rows, columns, collected);
  }
  for (const key of collected.liked) {
    const entry = collected.titles.get(key);
    if (entry) entry.thumb = 1;
  }
  const titles = [...collected.titles.values()];
  if (!titles.length)
    throw new FileProblem("No movies found in it. Choose the zip file from Letterboxd, or the CSV files in it.");
  if (titles.length > maxTitles)
    throw new FileProblem(`It has more than ${maxTitles.toLocaleString("en-GB")} movies, which is too many at once.`);
  return titles;
}

/** The files of an export worth reading: not its deleted and orphaned ones, nor its lists. */
const wanted = (path: string) => /\.csv$/i.test(path) && !/(^|\/)(deleted|orphaned|lists|__MACOSX)\//i.test(path);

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
