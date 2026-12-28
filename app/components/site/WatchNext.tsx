"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CheckIcon } from "@/components/common/icons";
import { throwConfetti } from "@/components/common/confetti";
import { successPulse } from "@/components/common/motion";
import { useOnline } from "@/components/common/States";
import { Button, Notice } from "@/components/common/ui";
import { apiRequest } from "@/lib/api-request";
import type { HomeToday, TodayEpisode } from "@/lib/home-today";
import { airsWhen, formatEpisode, type LibraryChange } from "@/lib/show-types";
import styles from "./HomeToday.module.css";
import { Card, Row, StreakLink } from "./TodayCard";

const showHref = (show: TodayEpisode) => `/shows?${new URLSearchParams({ p: `title:${show.key}` })}`;
/** As long as the apps' Undo. */
const undoMs = 10_000;

function save(show: TodayEpisode, body: LibraryChange) {
  const [type, tmdbId] = show.key.split(":");
  return apiRequest(`/api/shows/library/${type}/${tmdbId}`, {
    method: "PATCH",
    body,
    fallback: "Couldn’t reach the server. Try again.",
  });
}

/**
 * Watch next, on home: the next episode of each show, ticked off right there with Undo
 * beside it, as on its card in the Library; and the streak. What is ticked keeps its place
 * while its Undo shows, though its show may have nothing next. Offline, or on a page kept
 * from another day, each is only a link.
 */
export function WatchNext({
  shows,
  now,
  past,
}: {
  shows: NonNullable<HomeToday["shows"]>;
  now: string;
  past: boolean;
}) {
  const router = useRouter();
  const online = useOnline();
  const [done, setDone] = useState<{ show: TodayEpisode; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const undoButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!done) return;
    let timer = setTimeout(function over() {
      // Not taken from under a finger, or a focus: a little later, then.
      if (undoButton.current?.matches(":hover, :focus-visible")) timer = setTimeout(over, 2000);
      else setDone(null);
    }, undoMs);
    return () => clearTimeout(timer);
  }, [done]);

  async function change(show: TodayEpisode, body: LibraryChange, next: typeof done) {
    const before = done;
    setBusy(true);
    setError("");
    setDone(next);
    try {
      await save(show, body);
      router.refresh();
    } catch (error) {
      setDone(before);
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const { streak, waiting } = shows;
  const items = shows.items.filter(({ key }) => key !== done?.show.key);
  if (done) items.splice(done.at, 0, done.show);
  return (
    <Card
      name="Watch next"
      empty={
        waiting
          ? `${waiting.title} ${formatEpisode(waiting.episode)} airs ${airsWhen(waiting.airDate, now)}.`
          : "You’re up to date."
      }
      aside={streak && !past && <StreakLink href="/shows?p=streak" streak={streak} />}
    >
      {[
        ...items.map((show, at) => {
          const episode = formatEpisode(show.episode);
          const { tick } = show;
          if (done?.show.key === show.key && tick)
            return (
              <Row
                key={show.key}
                href={showHref(show)}
                title={show.title}
                control={
                  <Button
                    ref={undoButton}
                    variant="quiet"
                    className={styles.undo}
                    disabled={busy}
                    aria-label={`Undo: watched ${episode} of ${show.title}`}
                    onClick={() => void change(show, tick.back, null)}
                  >
                    Undo
                  </Button>
                }
              >
                <span role="status">
                  {tick.fields.status === "completed" ? `Show finished, with ${episode}` : `Watched ${episode}`}
                </span>
              </Row>
            );
          return (
            <Row
              key={show.key}
              href={showHref(show)}
              title={show.title}
              control={
                tick && online && !past ? (
                  <button
                    type="button"
                    className={styles.tick}
                    disabled={busy}
                    aria-label={`Mark ${episode} of ${show.title} as watched`}
                    onClick={(event) => {
                      successPulse(event.currentTarget.firstElementChild);
                      navigator.vibrate?.(10);
                      // Its last episode: the show is finished, as it is said in Trackers.
                      if (tick.fields.status === "completed") throwConfetti("stars");
                      void change(show, { ...tick.fields, watchedOn: now }, { show, at });
                    }}
                  >
                    <span>
                      <CheckIcon />
                    </span>
                  </button>
                ) : undefined
              }
            >
              {episode}
            </Row>
          );
        }),
        ...(error
          ? [
              <li key="error">
                <Notice error>{error}</Notice>
              </li>,
            ]
          : []),
      ]}
    </Card>
  );
}
