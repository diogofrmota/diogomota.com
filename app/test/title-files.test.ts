import { deflateRawSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { friendLink, usernameOf } from "@/lib/social-types";
import { csvFilesIn, csvRows, titlesIn } from "@/lib/title-files";
import { FileProblem, readZip } from "@/lib/unzip";

/** A zip as other programs write it: each file compressed, then the directory. */
function zipOf(files: Record<string, string>, claimed?: number): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const path = Buffer.from(name);
    const packed = deflateRawSync(Buffer.from(text));
    const size = claimed ?? Buffer.byteLength(text);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(path.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(size, 24);
    entry.writeUInt16LE(path.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, path, packed);
    directory.push(entry, path);
    offset += local.length + path.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(
    directory.reduce((sum, part) => sum + part.length, 0),
    12,
  );
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...directory, end]));
}

const letterboxd = {
  "watched.csv": `Date,Name,Year,Letterboxd URI
2021-03-01,Paper Moons,1994,https://boxd.it/1
2021-03-02,"Good, Bad ""Ugly""",1966,https://boxd.it/2
`,
  "watchlist.csv": "Date,Name,Year,Letterboxd URI\n2022-01-01,Harbor Lights,2021,https://boxd.it/3\n",
  "diary.csv": `Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date
2021-03-05,Paper Moons,1994,https://boxd.it/d1,3,,,2021-03-04
2023-06-02,Paper Moons,1994,https://boxd.it/d2,3.5,Yes,,2023-06-01
`,
  "ratings.csv": `Date,Name,Year,Letterboxd URI,Rating
2021-03-02,"Good, Bad ""Ugly""",1966,https://boxd.it/2,4.5
2021-03-02,Paper Moons,1994,https://boxd.it/1,3
`,
  "deleted/diary.csv":
    "Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2020-01-01,Gone,2000,x,,,,2020-01-01\n",
  "profile.csv": "Date Joined,Username\n2019-01-01,ana\n",
};

describe("a file from Letterboxd or TV Time", () => {
  test("CSV: quotes, commas and line breaks in them, a byte order mark, Windows line ends", () => {
    expect(csvRows('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n\r\nlast,')).toEqual([
      ["a", "b"],
      ['x, "y"', "1\n2"],
      ["last", ""],
    ]);
  });

  test("Letterboxd's zip: watched, the last day in the diary, the watchlist, and 4 stars as a thumbs up", async () => {
    const { from, titles } = titlesIn(await csvFilesIn([new File([zipOf(letterboxd)], "letterboxd-ana.zip")]));
    expect(from).toBe("Letterboxd");
    expect(titles.map(({ title, status, finishedOn, thumb }) => [title, status, finishedOn, thumb])).toEqual([
      ["Paper Moons", "completed", "2023-06-01", null],
      ['Good, Bad "Ugly"', "completed", null, 1],
      ["Harbor Lights", "planned", null, null],
    ]);
  });

  test("one of its CSV files alone, and liked films", () => {
    const likes = { name: "likes/films.csv", text: letterboxd["watchlist.csv"] };
    const { titles } = titlesIn([{ name: "watched.csv", text: letterboxd["watched.csv"] }, likes]);
    // A like of one that isn't in the other files adds nothing.
    expect(titles.map(({ thumb }) => thumb)).toEqual([null, null]);
    const both = titlesIn([{ name: "watched.csv", text: letterboxd["watchlist.csv"] }, likes]).titles;
    expect(both).toMatchObject([{ title: "Harbor Lights", status: "completed", thumb: 1 }]);
  });

  test("TV Time: the furthest episode, movies watched or planned, and shows followed but not started", () => {
    const v2 = `series_name,season_number,episode_number,created_at,most_recent_ep_watched,is_followed
Northern Line,1,3,2024-01-03 20:00:00,,
Northern Line,2,1,2024-02-01 20:00:00,,
Northern Line,1,10,2024-01-20 20:00:00,,
Northern Line,0,4,2024-05-01 20:00:00,,
The Office (US),,,2020-01-01 10:00:00,map[ep_id:9 ep_no:5 s_no:3],true
Doctor Who (2005),,,2020-01-01 10:00:00,,true
Dropped,,,2020-01-01 10:00:00,,false
`;
    const movies = `movie_name,type,release_date,created_at
Paper Moons,watch,1994-01-01 00:00:00,2022-05-06 21:00:00
Harbor Lights,towatch,0000-00-00,2022-05-07 21:00:00
`;
    const { from, titles } = titlesIn([
      { name: "tracking-prod-records-v2.csv", text: v2 },
      { name: "tracking-prod-records.csv", text: movies },
    ]);
    expect(from).toBe("TV Time");
    expect(titles).toMatchObject([
      { title: "Northern Line", status: "watching", season: 2, episode: 1 },
      { title: "The Office", unsure: true, status: "watching", season: 3, episode: 5 },
      { title: "Doctor Who", year: 2005, status: "planned" },
      { type: "movie", title: "Paper Moons", year: 1994, status: "completed", finishedOn: "2022-05-06" },
      { type: "movie", title: "Harbor Lights", year: null, status: "planned", finishedOn: null },
    ]);
  });

  test("anything else is refused, saying so", async () => {
    expect(() => titlesIn([{ name: "bank.csv", text: "Date,Amount\n2024-01-01,3" }])).toThrow(FileProblem);
    await expect(readZip(new Uint8Array([0x50, 0x4b, 3, 4]), () => true)).rejects.toThrow(FileProblem);
  });

  test("a zip that unpacks to more than is allowed is stopped, whatever size it says it is", async () => {
    const bomb = zipOf({ "a.csv": "0".repeat(300_000) }, 10);
    const error = await readZip(bomb, () => true, 100_000).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(FileProblem);
  });
});

test("a username typed with an @, or from someone's link", () => {
  expect(usernameOf(" @Rita ")).toBe("rita");
  expect(usernameOf(`https://diogomota.com${friendLink("rita_2")}?x=1`)).toBe("rita_2");
});
