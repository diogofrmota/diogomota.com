"use client";
import {
  BookIcon,
  ChartIcon,
  ChevronRightIcon,
  ClockIcon,
  DoneIcon,
  NoteIcon,
  PlayIcon,
  SendIcon,
  TrophyIcon,
} from "@/components/common/icons";
import { SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import type { SocialProfile } from "@/lib/social-types";
import { badgeLabel, badgesOf, count, type Badge, type BadgeFamily } from "@/lib/tracker-progress";
import cardStyles from "./Cards.module.css";
import { Ring } from "@/components/common/habit-parts";
import { useJournal } from "./journal";
import styles from "./Achievements.module.css";

const badgeIcons: Record<BadgeFamily, () => React.ReactNode> = {
  shows: TrophyIcon,
  movies: PlayIcon,
  episodes: DoneIcon,
  hours: ClockIcon,
  books: BookIcon,
  pages: NoteIcon,
  tips: SendIcon,
};
/** One not reached yet is called by what it is for. */
const badgeTitles: Record<BadgeFamily, string> = {
  shows: "TV shows",
  movies: "Movies",
  episodes: "Episodes",
  hours: "Hours watched",
  books: "Books",
  pages: "Pages",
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
 * On your own profile, and only there, under your goals (Goals.tsx): the year so far, which
 * opens its recap (HabitPanels), then the badges with how far the next of each is. What
 * friends see of you is the rest of the profile. Without its data it isn't there.
 */
export function Achievements({ shows, books }: Pick<SocialProfile, "shows" | "books">) {
  const { journal, today, failed } = useJournal();
  const { openPanel } = useAppView();
  if (failed) return null;
  if (!journal) return <div className={`${styles.loading} ${cardStyles.skeleton}`} aria-hidden="true" />;
  const thisYear = today.slice(0, 4);
  const badges = badgesOf({
    shows: shows.stats.tvCompleted,
    movies: shows.stats.moviesCompleted,
    episodes: shows.stats.episodesWatched,
    hours: shows.stats.minutesWatched / 60,
    books: books.stats.finished,
    pages: books.stats.pagesRead,
    tips: journal.tips,
  });
  const days = journal.days.filter(({ date }) => date.startsWith(thisYear)).length;
  return (
    <section className={styles.all} aria-label="Your progress. Only you see this.">
      <button
        type="button"
        className={styles.year}
        aria-haspopup="dialog"
        onClick={() => openPanel(`recap:${thisYear}`)}
      >
        <ChartIcon />
        <span>
          <strong>{thisYear} so far</strong> <span>{count(days, "day")} with something watched or read</span>
        </span>
        <ChevronRightIcon />
      </button>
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
