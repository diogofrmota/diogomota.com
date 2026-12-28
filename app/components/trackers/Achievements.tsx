"use client";
import {
  BookIcon,
  ChartIcon,
  ChevronRightIcon,
  ClockIcon,
  DoneIcon,
  FlameIcon,
  NoteIcon,
  PlayIcon,
  SendIcon,
  TrophyIcon,
} from "@/components/common/icons";
import { SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import type { SocialProfile } from "@/lib/social-types";
import {
  badgeLabel,
  badgesOf,
  count,
  finishedIn,
  goalKinds,
  goalNames,
  goalProgress,
  goalYears,
  type Badge,
  type BadgeFamily,
} from "@/lib/tracker-progress";
import cardStyles from "./Cards.module.css";
import { Meter, Ring } from "@/components/common/habit-parts";
import { useJournal } from "./journal";
import styles from "./Achievements.module.css";

const badgeIcons: Record<BadgeFamily, () => React.ReactNode> = {
  movies: PlayIcon,
  shows: TrophyIcon,
  episodes: DoneIcon,
  hours: ClockIcon,
  books: BookIcon,
  pages: NoteIcon,
  streak: FlameIcon,
  tips: SendIcon,
};
/** One not reached yet is called by what it is for. */
const badgeTitles: Record<BadgeFamily, string> = {
  movies: "Movies",
  shows: "TV shows",
  episodes: "Episodes",
  hours: "Hours watched",
  books: "Books",
  pages: "Pages",
  streak: "Days in a row",
  tips: "Recommendations",
};

function BadgeCard({ badge: { family, level, next } }: { badge: Badge }) {
  const Icon = badgeIcons[family];
  return (
    <li className={styles.badge} data-reached={level !== null || undefined}>
      <span className={styles.medal} aria-hidden="true">
        <Ring share={next?.share ?? 1} plain />
        <Icon />
      </span>
      <strong>{level === null ? badgeTitles[family] : badgeLabel(family, level)}</strong>
      <span>
        {next ? `${next.left.toLocaleString("en-GB")} more for ${next.level.toLocaleString("en-GB")}` : "All reached"}
      </span>
      {level === null && <SrOnly>, not reached yet</SrOnly>}
    </li>
  );
}

/**
 * On your own profile, and only there: your streak, your goals and the year so far, each
 * opening its sheet (HabitPanels), then the badges with how far the next of each is. What
 * friends see of you is the rest of the profile. Without its data it isn't there.
 */
export function Achievements({ shows, books }: Pick<SocialProfile, "shows" | "books">) {
  const { journal, streak, today, failed } = useJournal();
  const { openPanel } = useAppView();
  if (failed) return null;
  if (!journal || !streak) return <div className={`${styles.loading} ${cardStyles.skeleton}`} aria-hidden="true" />;
  const thisYear = today.slice(0, 4);
  const year = goalYears(today).find((year) => goalKinds.some((kind) => journal.goals[year]?.[kind]));
  const goals = year
    ? goalKinds.flatMap((kind) => {
        const target = journal.goals[year][kind];
        return target ? [{ kind, ...goalProgress(target, finishedIn(journal.days, year)[kind], year, today) }] : [];
      })
    : [];
  const badges = badgesOf({
    movies: shows.stats.moviesCompleted,
    shows: shows.stats.tvCompleted,
    episodes: shows.stats.episodesWatched,
    hours: shows.stats.minutesWatched / 60,
    books: books.stats.finished,
    pages: books.stats.pagesRead,
    streak: streak.best,
    tips: journal.tips,
  });
  const days = journal.days.filter(({ date }) => date.startsWith(thisYear)).length;
  return (
    <section className={styles.all} aria-label="Your progress. Only you see this.">
      <div className={styles.tiles}>
        <button type="button" className={styles.tile} aria-haspopup="dialog" onClick={() => openPanel("streak")}>
          <span className={styles.name}>
            <FlameIcon /> Streak <ChevronRightIcon />
          </span>
          <strong>{count(streak.days, "day")}</strong>
          <span>
            {streak.best > streak.days
              ? `Your best: ${streak.best}`
              : streak.days
                ? "Your best yet"
                : "Start one today"}
          </span>
        </button>
        <button
          type="button"
          className={styles.tile}
          aria-haspopup="dialog"
          onClick={() => openPanel(`recap:${thisYear}`)}
        >
          <span className={styles.name}>
            <ChartIcon /> {thisYear} so far <ChevronRightIcon />
          </span>
          <strong>{count(days, "day")}</strong>
          <span>watched or read</span>
        </button>
        <button
          type="button"
          className={`${styles.tile} ${styles.goals}`}
          aria-haspopup="dialog"
          onClick={() => openPanel("goals")}
        >
          <span className={styles.name}>
            <TrophyIcon /> {year ? `Goals for ${year}` : "Goals"} <ChevronRightIcon />
          </span>
          {goals.length ? (
            goals.map(({ kind, done, target, share }) => (
              <span key={kind} className={styles.goal}>
                <span>{goalNames[kind]}</span>{" "}
                <span>
                  {done} of {target}
                </span>
                <Meter share={share} />
              </span>
            ))
          ) : (
            <span>How many movies, TV shows and books this year?</span>
          )}
        </button>
      </div>
      <div className={styles.badges}>
        <h2>Badges</h2>
        {/* data-scrolls-sideways: on purpose (e2e/checks.ts). */}
        <ul data-scrolls-sideways tabIndex={0} aria-label="Badges">
          {badges.map((badge) => (
            <BadgeCard key={badge.family} badge={badge} />
          ))}
        </ul>
      </div>
    </section>
  );
}
