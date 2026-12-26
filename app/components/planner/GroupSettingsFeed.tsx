"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CalendarIcon } from "@/components/common/icons";
import { reducedMotion, useBriefly } from "@/components/common/motion";
import { Fold } from "@/components/common/parts";
import { Skeleton } from "@/components/common/States";
import { Alert, Button, Confirm, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { focusOnce, useOpenPart, Waiting } from "./GroupSettingsPart";
import { CopyButton } from "./InviteLink";
import { plannerKeys, plannerRequest } from "./planner-data";
import styles from "./GroupSettingsPage.module.css";
import invite from "./InviteLink.module.css";

type Feed = { url: string; webcal: string };

/** The link with its secret (the last part) as dots, for under the blur: the page never shows it until asked. */
const hiddenLink = (url: string) => url.replace(/[^/]+$/, (secret) => "•".repeat(secret.length));

/**
 * Subscribing to the calendar from another app (Google, Apple, Outlook): its
 * own secret link, which those apps check every few hours, with the events of
 * all the user's groups (`several`: they are in more than one) and an alarm before
 * each, as they chose in Notifications. A new link stops the old one.
 */
export function CalendarFeed({ several }: { several: boolean }) {
  const client = useQueryClient();
  const feed = useQuery({
    queryKey: plannerKeys.feed,
    queryFn: ({ signal }) => plannerRequest<Feed>("/calendar-feed", { signal }),
    staleTime: Infinity,
  });
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const { open: renewing, button: renewButton, show: askRenew, hide: keepLink } = useOpenPart();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  // Just shown: the blurred dots, over the link, being wiped away (GroupSettingsPage.module.css, .veil).
  const [unveiling, setUnveiling] = useState(false);
  const [copied, showCopied] = useBriefly();
  const field = useRef<HTMLInputElement>(null);

  async function copy() {
    if (!feed.data) return;
    try {
      await navigator.clipboard.writeText(feed.data.url);
      setNotice({ text: "Link copied. In Google Calendar: Other calendars, +, From URL." });
      showCopied();
    } catch {
      // While it's hidden, selecting it would copy its dots.
      setNotice({ text: `Couldn't copy the link. ${shown ? "Select" : "Show"} it and copy it instead.`, error: true });
    }
  }
  async function renew() {
    setBusy(true);
    try {
      client.setQueryData(plannerKeys.feed, await plannerRequest<Feed>("/calendar-feed", { method: "POST" }));
      setNotice({ text: "New link made. Calendars with the old one stop getting updates." });
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
      keepLink();
    }
  }

  return (
    <section className={styles.part} aria-label="Calendar in your phone">
      <p className={ui.muted}>
        {several ? "The events of all your groups" : "Its events"} beside your own, up to date every few hours.
      </p>
      {feed.isError && <Alert onRetry={() => void feed.refetch()}>{feed.error.message}</Alert>}
      {feed.isPending && (
        <Waiting>
          <div className={styles.part} role="status" aria-label="Loading the link…">
            <Skeleton height="var(--control-height)" radius="var(--radius-full)" width="12rem" />
            <Skeleton height="var(--control-height)" radius="var(--radius-md)" />
          </div>
        </Waiting>
      )}
      {feed.data && (
        <>
          <a className={`${ui.button} ${ui.soft}`} href={feed.data.webcal}>
            <CalendarIcon />
            Add to my calendar
          </a>
          {/* Secret, so hidden at first: blurred, with Show over it, which takes the blur away (and itself). */}
          <div className={ui.field}>
            <label htmlFor="feed-url">Calendar link</label>
            <div className={invite.linkRow}>
              <div className={styles.secret}>
                <input
                  ref={field}
                  id="feed-url"
                  className={`${ui.input} ${shown ? "" : styles.hidden}`}
                  readOnly
                  value={shown ? feed.data.url : hiddenLink(feed.data.url)}
                  tabIndex={shown ? undefined : -1}
                  onFocus={(e) => e.target.select()}
                />
                {unveiling && (
                  <span className={styles.veil} aria-hidden="true" onAnimationEnd={() => setUnveiling(false)}>
                    {hiddenLink(feed.data.url)}
                  </span>
                )}
                {!shown && (
                  <button
                    type="button"
                    className={styles.show}
                    aria-label="Show the link"
                    onClick={() => {
                      flushSync(() => {
                        setShown(true);
                        setUnveiling(!reducedMotion());
                      });
                      field.current?.focus();
                    }}
                  >
                    Show
                  </button>
                )}
              </div>
              <CopyButton copied={copied} onClick={copy} />
            </div>
          </div>
          {renewing ? (
            <Confirm
              confirmLabel="Make a new link"
              cancelLabel="Keep this one"
              busy={busy}
              onConfirm={renew}
              onCancel={keepLink}
            >
              <span tabIndex={-1} ref={focusOnce}>
                Calendars subscribed with this link stop getting updates. Make a new one?
              </span>
            </Confirm>
          ) : (
            <Button ref={renewButton} variant="quiet" onClick={askRenew}>
              Make a new link
            </Button>
          )}
        </>
      )}
      {notice && <Notice error={notice.error}>{notice.text}</Notice>}
      <Fold label="How it works in Google, Apple and Outlook" className={styles.how}>
        <ul>
          <li>Whoever has the link can read the calendar, so keep it to yourself.</li>
          <li>Other people&rsquo;s events start with their name.</li>
          <li>
            Each has an alarm, as long before as you choose in <Link href="/planner/notifications">Notifications</Link>.
          </li>
          <li>Google Calendar leaves those out and uses its own.</li>
          <li>On an iPhone, turn off Remove Alarms when you add it.</li>
        </ul>
      </Fold>
    </section>
  );
}
