"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { Avatar } from "@/components/common/Avatar";
import { CheerIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { groupSentence, runSentence } from "@/lib/activity-text";
import { groupActivity, type ActivityItem, type SocialItem } from "@/lib/activity-types";
import { coverUrl } from "@/lib/book-types";
import { memberName } from "@/lib/names";
import { titleKey, tmdbImageUrl, type TitleSummary } from "@/lib/show-types";
import styles from "./ActivityFeed.module.css";

const relative = new Intl.RelativeTimeFormat("en-GB", { numeric: "auto" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Europe/Lisbon" });

/** "just now", "5 minutes ago", "yesterday", "12 Nov". */
export function timeAgo(instant: string, now = Date.now()): string {
  const seconds = Math.round((now - Date.parse(instant)) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return relative.format(-Math.floor(seconds / 60), "minute");
  if (seconds < 86_400) return relative.format(-Math.floor(seconds / 3600), "hour");
  const days = Math.round(seconds / 86_400);
  return days < 7 ? relative.format(-days, "day") : dayFormat.format(new Date(instant));
}

/** What a line of Trackers is about: a title of Shows, or a book. */
type Subject = { key: string; name: string; cover?: string; open?: () => void; href?: string };

/** A name: a button when it opens its panel, a link when it is to be seen on another page. */
function SubjectName({ subject: { name, open, href } }: { subject: Subject }) {
  if (href)
    return (
      <Link href={href} className={styles.title}>
        {name}
      </Link>
    );
  return open ? (
    <button type="button" className={styles.title} onClick={open}>
      {name}
    </button>
  ) : (
    <strong>{name}</strong>
  );
}

/** How many names a line gives before "and 9 more". */
const namesShown = 3;

/** "Paper Moons, Harbor Lights, Northern Line and 9 more", whose 9 a tap shows. */
function Subjects({ subjects }: { subjects: readonly Subject[] }) {
  const [all, setAll] = useState(false);
  // One left over is named rather than counted.
  const shown = all || subjects.length <= namesShown + 1 ? subjects : subjects.slice(0, namesShown);
  const more = subjects.length - shown.length;
  return shown.map((subject, i) => (
    <Fragment key={subject.key}>
      {i > 0 && (i === shown.length - 1 && !more ? " and " : ", ")}
      <SubjectName subject={subject} />
      {!!more && i === shown.length - 1 && (
        <>
          {" and "}
          <button type="button" className={styles.title} onClick={() => setAll(true)}>
            {more} more
          </button>
        </>
      )}
    </Fragment>
  ));
}

/** The poster or cover of what a line is about, at its end; decorative (the line names it), and gone if it doesn't load. */
function Cover({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // Straight from TMDB or Open Library, already small.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      className={styles.cover}
      onError={() => setFailed(true)}
    />
  );
}

type OpenBook = (book: { catalogId: string; title: string; coverId: number | null }) => void;

/** What a run of items is about, each once. `profile`: whose book, added by hand, has no page of its own. */
function subjectsOf(
  run: readonly ActivityItem[],
  onOpenTitle?: (title: TitleSummary) => void,
  onOpenBook?: OpenBook,
  profile?: string,
): Subject[] {
  const subjects = new Map<string, Subject>();
  for (const { title, data } of run) {
    if (title) {
      const key = titleKey(title);
      subjects.set(key, {
        key,
        name: title.title,
        cover: title.posterPath ? tmdbImageUrl(title.posterPath, 92) : undefined,
        open: onOpenTitle && (() => onOpenTitle(title)),
      });
    } else if ("title" in data) {
      const name = data.title;
      const catalogId = "catalogId" in data ? data.catalogId : undefined;
      const coverId = ("coverId" in data && data.coverId) || null;
      const key = catalogId ?? name;
      subjects.set(key, {
        key,
        name,
        cover: coverId ? coverUrl(coverId, "M") : undefined,
        open: catalogId && onOpenBook ? () => onOpenBook({ catalogId, title: name, coverId }) : undefined,
        href: catalogId ? undefined : profile,
      });
    }
  }
  return [...subjects.values()];
}

/** What happened, as a sentence after the person's name, with the titles and books of Trackers (`names`) in it. */
function sentence(run: readonly ActivityItem[], names: React.ReactNode, several: boolean): React.ReactNode {
  const [item] = run;
  switch (item.kind) {
    case "book-planned":
      return <>wants to read {names}</>;
    case "book-reading":
      return <>started reading {names}</>;
    case "book-finished":
      return <>finished reading {names}</>;
    case "watching":
      return <>started watching {names}</>;
    case "planned":
      return <>wants to watch {names}</>;
    case "completed":
      return <>finished {names}</>;
    case "favourite":
      return (
        <>
          made {names} {several ? "favourites" : "a favourite"}
        </>
      );
    case "recommended":
    case "book-recommended":
      return (
        <>
          recommended {names} to you
          {item.data.note && <span className={styles.note}>&ldquo;{item.data.note}&rdquo;</span>}
        </>
      );
    case "cheered":
    case "book-cheered":
      return <>cheered you for finishing {names}</>;
    default:
      return run.length > 1 ? runSentence(run) : groupSentence(item);
  }
}

/** Cheers a friend for what a line says they finished, or takes it back; only they see it. */
function Cheer({ run, what, onCheer }: { run: readonly SocialItem[]; what: string; onCheer: OnCheer }) {
  const on = run.every((item) => item.cheered);
  return (
    <button
      type="button"
      className={styles.cheer}
      aria-pressed={on}
      aria-label={`Cheer ${memberName(run[0].person)} for finishing ${what}`}
      title={on ? "Cheered" : "Cheer"}
      onClick={() =>
        onCheer(
          run.map(({ id }) => id),
          !on,
        )
      }
    >
      <CheerIcon />
    </button>
  );
}
type OnCheer = (ids: string[], on: boolean) => void;

/**
 * An activity feed (lib/activity.ts): what the group's members, or the user's
 * friends, did lately, newest first, a run of the same thing as one line. In
 * Trackers, a title or a book opens its panel, and its cover is at the line's end. With `limit`, the first that many lines,
 * then Show more for the rest.
 */
export function ActivityFeed({
  items,
  empty,
  onOpenTitle,
  onOpenBook,
  limit,
  social,
  where,
  onCheer,
  fresh,
}: {
  items: SocialItem[];
  empty: string;
  onOpenTitle?: (title: TitleSummary) => void;
  onOpenBook?: OpenBook;
  limit?: number;
  /** The app whose profiles a name opens ("/shows"); without it a name is not a link. */
  social?: "/shows" | "/books";
  /** The group a line is about, said after it, for someone in several. */
  where?: (item: ActivityItem) => string | null;
  /** Trackers: what a friend finished can be cheered. */
  onCheer?: OnCheer;
  /** The ids of what is new since the last visit: those lines are marked. */
  fresh?: ReadonlySet<string>;
}) {
  const [all, setAll] = useState(false);
  if (!items.length) return <p className={styles.empty}>{empty}</p>;
  const lines = groupActivity(items);
  const shown = limit && !all ? lines.slice(0, limit) : lines;
  return (
    <>
      <ol className={social ? `${styles.feed} ${styles.trackers}` : styles.feed}>
        {shown.map((run, index) => {
          const item = run[0];
          const subjects = subjectsOf(run, onOpenTitle, onOpenBook, social && `${social}/profile/${item.person.id}`);
          const covers = subjects.flatMap(({ cover }) => cover ?? []).slice(0, 2);
          const isNew = run.some(({ id }) => fresh?.has(id));
          const cheerable = onCheer && run.every(({ cheered }) => typeof cheered === "boolean");
          return (
            <li key={item.id} style={{ "--i": index } as React.CSSProperties} data-new={isNew || undefined}>
              <Avatar
                username={item.person.username}
                name={item.person.name}
                url={item.person.avatarUrl}
                className={styles.avatar}
              />
              <p>
                {social ? (
                  <Link href={`${social}/profile/${item.person.id}`} className={styles.person}>
                    {memberName(item.person)}
                  </Link>
                ) : (
                  <strong>{memberName(item.person)}</strong>
                )}{" "}
                {sentence(run, <Subjects subjects={subjects} />, subjects.length > 1)}
                {item.yours && ", which you recommended"}
                <time dateTime={item.createdAt} className={styles.when}>
                  {isNew && <strong>New · </strong>}
                  {[timeAgo(item.createdAt), where?.(item)].filter(Boolean).join(" · ")}
                </time>
              </p>
              {cheerable && <Cheer run={run} what={subjects.map(({ name }) => name).join(" and ")} onCheer={onCheer} />}
              {covers.length > 0 && (
                <span className={styles.covers} aria-hidden="true">
                  {covers.map((src) => (
                    <Cover key={src} src={src} />
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {shown.length < lines.length && (
        <button type="button" className={`${ui.button} ${styles.more}`} onClick={() => setAll(true)}>
          Show more
        </button>
      )}
    </>
  );
}
