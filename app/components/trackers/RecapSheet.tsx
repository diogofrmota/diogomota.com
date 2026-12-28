"use client";
import { useState } from "react";
import { Cover } from "@/components/books/BookParts";
import { ChevronLeftIcon, ChevronRightIcon, HeartIcon, ShareIcon } from "@/components/common/icons";
import { DayGrid } from "@/components/common/habit-parts";
import { Segments } from "@/components/common/parts";
import { numbersPicture, sharePicture, type PictureStat } from "@/components/common/share-picture";
import { Sheet } from "@/components/common/Sheet";
import { FailedState, Loading, Skeleton } from "@/components/common/States";
import { Button, SrOnly } from "@/components/common/ui";
import { Poster } from "@/components/shows/TitleGrid";
import { useAppView } from "@/hooks/useAppView";
import { dateLabel } from "@/lib/calendar";
import { formatHours, titleKey } from "@/lib/show-types";
import {
  count,
  dayText,
  lastDayOf,
  mondayOf,
  periodName,
  periodPlus,
  recapTotals,
  streakDays,
  type Recap,
  type Streak,
} from "@/lib/tracker-progress";
import { useJournal, useRecap } from "./journal";
import styles from "./Recap.module.css";

// Looking back on a month or a year of watching and reading (lib/trackers.ts, readRecap),
// opened from the streak and from the profile, and ready to share as a picture.

const number = (value: number) => value.toLocaleString("en-GB");
const dayNumber = (date: string) => Number(date.slice(8));
const isMovie = ({ type }: { type: string }) => type === "movie";

/** What it came to, each in a word or two: those there is something in. */
function statsOf(recap: Recap): PictureStat[] {
  const { episodes, movies, shows, books, pages, streak } = recapTotals(recap);
  const stats: (PictureStat | false)[] = [
    movies > 0 && { value: number(movies), label: movies === 1 ? "Movie" : "Movies", ink: "blue" },
    episodes > 0 && { value: number(episodes), label: episodes === 1 ? "Episode" : "Episodes", ink: "blue" },
    shows > 0 && {
      value: number(shows),
      label: shows === 1 ? "TV show finished" : "TV shows finished",
      ink: "blue",
    },
    books > 0 && { value: number(books), label: books === 1 ? "Book finished" : "Books finished", ink: "amber" },
    pages > 0 && { value: number(pages), label: pages === 1 ? "Page read" : "Pages read", ink: "amber" },
    recap.minutes >= 60 && { value: formatHours(recap.minutes), label: "Hours watched", ink: "blue" },
    streak > 1 && { value: number(streak), label: "Days in a row", ink: "green" },
  ];
  return stats.filter((stat) => stat !== false);
}

/** A month's days, in weeks from Monday. */
function MonthDays({ recap, streak, today }: { recap: Recap; streak: Streak; today: string }) {
  const first = `${recap.period}-01`;
  const before = Math.round((Date.parse(first) - Date.parse(mondayOf(first))) / 86_400_000);
  const days = streakDays(recap.days, streak, today, first, dayNumber(lastDayOf(recap.period)));
  return (
    <DayGrid
      label={periodName(recap.period)}
      counts="with something watched or read"
      shown={[...Array<null>(before).fill(null), ...days]}
      textOf={(date) => dayText(recap.days.find((day) => day.date === date)!)}
      today={today}
    />
  );
}

/** A year's months: a column each, as high as its days that count; one opens its month. */
function YearMonths({ recap, today }: { recap: Recap; today: string }) {
  const { openPanel } = useAppView();
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${recap.period}-${String(i + 1).padStart(2, "0")}`;
    return { month, days: recap.days.filter(({ date }) => date.startsWith(month)).length };
  });
  const most = Math.max(...months.map(({ days }) => days));
  return (
    <div
      className={styles.months}
      data-compact-targets
      role="group"
      aria-label="Days with something watched or read, by month"
    >
      {months.map(({ month, days }) => {
        const name = dateLabel(`${month}-01`, { month: "long" });
        return (
          <button
            key={month}
            type="button"
            className={styles.month}
            style={{ "--share": days / most } as React.CSSProperties}
            data-most={days === most || undefined}
            disabled={!days || month > today.slice(0, 7)}
            onClick={() => openPanel(`recap:${month}`)}
          >
            <SrOnly>
              {name}: {count(days, "day")}
            </SrOnly>
            <span className={styles.value} aria-hidden="true">
              {days || ""}
            </span>
            <span className={styles.bar} />
            <span className={styles.letter} aria-hidden="true">
              {name[0]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** What was finished: covers in a row, the last finished first. */
function Finished({ recap: { titles, books } }: { recap: Recap }) {
  const all = titles.length + books.length;
  if (!all) return null;
  const heart = (liked: boolean) =>
    liked && (
      <span className={styles.liked}>
        <HeartIcon filled />
        <SrOnly>Liked</SrOnly>
      </span>
    );
  return (
    <section className={styles.group}>
      <h3>
        Finished <span aria-hidden="true">{all}</span>
      </h3>
      {/* data-scrolls-sideways: on purpose (e2e/checks.ts). */}
      <ul className={styles.covers} data-scrolls-sideways tabIndex={0} aria-label="Finished">
        {titles.map((title) => (
          <li key={titleKey(title)}>
            <span className={styles.frame}>
              <Poster title={{ ...title, year: null, rating: null }} sizes="96px" className={styles.cover} />
              {heart(title.liked)}
            </span>
            <span>{title.title}</span>
          </li>
        ))}
        {books.map((book) => (
          <li key={book.id}>
            <span className={styles.frame}>
              <Cover book={book} className={styles.cover} />
              {heart(book.liked)}
            </span>
            <span>{book.title}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What there was most of, in a sentence each. */
function Most({ recap }: { recap: Recap }) {
  const { genres, mostWatched, titles } = recap;
  const words = genres.map((genre) => genre.replace(/^(?!Sci-Fi|TV )./, (letter) => letter.toLowerCase()));
  const movies = titles.filter(isMovie).length;
  if (!words.length && !mostWatched) return null;
  return (
    <div className={styles.most}>
      {mostWatched && mostWatched.episodes > 1 && (
        <p>
          Most watched: <strong>{mostWatched.title}</strong>, {count(mostWatched.episodes, "episode")}.
        </p>
      )}
      {words.length > 0 && (movies > 0 || mostWatched) && (
        <p>
          Mostly <strong>{new Intl.ListFormat("en-GB").format(words)}</strong>.
        </p>
      )}
    </div>
  );
}

function Share({ recap }: { recap: Recap }) {
  const [said, setSaid] = useState("");
  const name = periodName(recap.period);
  async function share() {
    setSaid("");
    const title = `My ${recap.period.length === 4 ? recap.period : name}`;
    const picture = await numbersPicture({
      app: "Trackers",
      title,
      subtitle: `${count(recap.days.length, "day")} with something watched or read`,
      stats: statsOf(recap),
    }).catch(() => null);
    if (!picture) return setSaid("The picture couldn’t be made on this device.");
    if ((await sharePicture(picture, `trackers-${recap.period}.png`, title)) === "saved")
      setSaid("The picture is in your downloads.");
  }
  return (
    <div className={styles.share}>
      <Button variant="go" onClick={() => void share()}>
        <ShareIcon />
        Share as a picture
      </Button>
      <p role="status">{said}</p>
      <p>Only the numbers are in it, not the titles.</p>
    </div>
  );
}

function Body({ recap, streak, today }: { recap: Recap; streak: Streak; today: string }) {
  const { period, days } = recap;
  const over = lastDayOf(period) < today;
  if (!days.length && !recap.titles.length && !recap.books.length)
    return <p className={styles.nothing}>Nothing watched or read {over ? "then" : "yet"}.</p>;
  return (
    <>
      <p className={styles.headline}>
        <strong>{count(days.length, "day")}</strong> with something watched or read{!over && " so far"}
      </p>
      {period.length === 4 ? (
        <YearMonths recap={recap} today={today} />
      ) : (
        <MonthDays recap={recap} streak={streak} today={today} />
      )}
      <dl className={styles.tiles}>
        {statsOf(recap).map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Most recap={recap} />
      <Finished recap={recap} />
      <Share recap={recap} />
    </>
  );
}

/** A month or a year to look back on (panels recap:2026-12 and recap:2026). */
export function RecapSheet({ period, onClose }: { period: string; onClose: () => void }) {
  const { replacePanel } = useAppView();
  const { journal, streak, today } = useJournal();
  const { data, error, refetch, fetchStatus } = useRecap(period);
  const yearly = period.length === 4;
  const now = today.slice(0, period.length);
  // Nothing was kept before the first day there is.
  const first = journal?.days[0]?.date.slice(0, period.length);
  const show = (next: string) => replacePanel(`recap:${next}`);
  const failed =
    error?.message ?? (!data && fetchStatus === "paused" ? "You’re offline. Connect to see this." : undefined);
  return (
    <Sheet title="Looking back" onClose={onClose} styles={styles}>
      <div className={styles.nav}>
        <Segments
          label="Look back at"
          layoutId="recap-of"
          options={[
            { id: "month", label: "Month" },
            { id: "year", label: "Year" },
          ]}
          value={yearly ? "year" : "month"}
          onChange={(of) => {
            const year = period.slice(0, 4);
            show(of === "year" ? year : year === today.slice(0, 4) ? today.slice(0, 7) : `${year}-12`);
          }}
          small
        />
        <div className={styles.when}>
          <button
            type="button"
            aria-label={yearly ? "The year before" : "The month before"}
            disabled={!first || period <= first}
            onClick={() => show(periodPlus(period, -1))}
          >
            <ChevronLeftIcon />
          </button>
          <h3 aria-live="polite">{periodName(period)}</h3>
          <button
            type="button"
            aria-label={yearly ? "The year after" : "The month after"}
            disabled={period >= now}
            onClick={() => show(periodPlus(period, 1))}
          >
            <ChevronRightIcon />
          </button>
        </div>
      </div>
      {failed && !data ? (
        <FailedState message={failed} onRetry={() => void refetch()} />
      ) : !data || !streak ? (
        <Loading label="Loading…">
          <Skeleton height="24rem" radius="var(--radius-xl)" />
        </Loading>
      ) : (
        <Body key={period} recap={data} streak={streak} today={today} />
      )}
    </Sheet>
  );
}
