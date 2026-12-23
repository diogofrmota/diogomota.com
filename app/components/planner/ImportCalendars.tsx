"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type CSSProperties, type FormEvent } from "react";
import { CalendarIcon, CheckIcon, PlusIcon } from "@/components/common/icons";
import { Alert, Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast } from "@/components/common/Undo";
import { calendarColors, dateTimeLabel, type FollowedCalendarInfo } from "@/lib/calendar";
import type { BenficaImport, BenficaSync } from "@/lib/football-types";
import { followedQuery, plannerKeys, plannerRequest, useEventChanges } from "./planner-data";
import styles from "./ImportCalendars.module.css";

type Say = (notice: { text: string; error?: boolean } | null) => void;

/** A calendar followed or not, at a tap: green with a tick while it is. */
function FollowButton({
  following,
  busy,
  onClick,
  children,
}: {
  following: boolean;
  busy: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <Button className={styles.follow} aria-pressed={following} busy={busy} onClick={onClick}>
      {following ? <CheckIcon /> : <CalendarIcon />}
      {children}
    </Button>
  );
}

/** Its color, one of a few, each with its name. */
function ColorField({ value }: { value: string }) {
  return (
    <fieldset className={styles.colors}>
      <legend>Color</legend>
      <div>
        {calendarColors.map((color) => (
          <label key={color.hex} title={color.name} style={{ "--swatch": color.hex } as CSSProperties}>
            <input type="radio" name="color" value={color.hex} defaultChecked={color.hex === value} />
            <span className={ui.srOnly}>{color.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** One followed by its link: where it is from and when it was checked, with Edit, Check now and Remove. */
function FollowedLink({
  calendar,
  onChanged,
  onRemove,
  say,
}: {
  calendar: FollowedCalendarInfo;
  onChanged: () => void;
  onRemove: () => void;
  say: Say;
}) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  async function run(what: "check" | "save", done: string, request: () => Promise<unknown>) {
    say(null);
    setBusy(what);
    try {
      await request();
      say({ text: done });
      if (what === "save") setEditing(false);
    } catch (error) {
      say({ text: (error as Error).message, error: true });
    } finally {
      setBusy(null);
      // What was wrong with it is kept, so it shows after a check that failed too.
      onChanged();
    }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run("save", "Calendar saved.", () =>
      plannerRequest(`/import/calendars/${calendar.id}`, {
        method: "PATCH",
        body: { name: form.get("name"), color: form.get("color") },
      }),
    );
  }
  return (
    <li>
      <div className={styles.about}>
        <span className={styles.dot} style={{ background: calendar.color }} aria-hidden="true" />
        <div>
          <strong>{calendar.name}</strong>
          <p className={ui.muted}>
            {calendar.site}
            {calendar.syncedAt && `, up to date ${dateTimeLabel(calendar.syncedAt)}`}
          </p>
          {calendar.problem && <p className={styles.problem}>The last check failed: {calendar.problem}</p>}
        </div>
      </div>
      {editing ? (
        <form className={styles.form} onSubmit={save}>
          <div className={ui.field}>
            <label htmlFor={`calendar-name-${calendar.id}`}>Name</label>
            <input
              id={`calendar-name-${calendar.id}`}
              name="name"
              className={ui.input}
              defaultValue={calendar.name}
              required
              maxLength={60}
              autoComplete="off"
            />
          </div>
          <ColorField value={calendar.color} />
          <div className={ui.actions}>
            <Button type="submit" variant="primary" busy={busy === "save"}>
              Save
            </Button>
            <Button onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className={ui.actions}>
          <Button aria-label={`Edit ${calendar.name}`} disabled={!!busy} onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button
            aria-label={`Check ${calendar.name} now`}
            busy={busy === "check"}
            onClick={() =>
              void run("check", `${calendar.name} is up to date.`, () =>
                plannerRequest(`/import/calendars/${calendar.id}/check`, { method: "POST" }),
              )
            }
          >
            Check now
          </Button>
          <Button variant="remove" aria-label={`Remove ${calendar.name}`} disabled={!!busy} onClick={onRemove}>
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

/** Following a calendar by its link: the link, and if they like, what to call it and its color. */
function AddLink({ next, onAdded, say }: { next: string; onAdded: () => void; say: Say }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    say(null);
    setBusy(true);
    try {
      const added = await plannerRequest<FollowedCalendarInfo>("/import/calendars", {
        method: "POST",
        body: { url: form.get("url"), name: form.get("name"), color: form.get("color") },
      });
      setOpen(false);
      say({ text: `Your group follows ${added.name}. It's checked for changes every day.` });
      onAdded();
    } catch (error) {
      say({ text: (error as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  }
  if (!open)
    return (
      <div className={ui.actions}>
        <Button onClick={() => setOpen(true)}>
          <PlusIcon />
          Add a calendar by link
        </Button>
      </div>
    );
  return (
    <form className={styles.form} onSubmit={add}>
      <div className={ui.field}>
        <label htmlFor="calendar-link">Calendar link</label>
        <input
          id="calendar-link"
          name="url"
          className={ui.input}
          type="text"
          inputMode="url"
          required
          maxLength={2000}
          placeholder="https://…/basic.ics"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby="calendar-link-hint"
        />
        <p id="calendar-link-hint" className={ui.muted}>
          In Google Calendar: the calendar&rsquo;s settings, Secret address in iCal format. In Outlook: Shared
          calendars, Publish, ICS. In Apple&rsquo;s: share it as a Public Calendar. Everyone in the group sees its
          events, but not the link. It goes if you leave the group.
        </p>
      </div>
      <div className={ui.field}>
        <label htmlFor="calendar-name">Name (optional)</label>
        <input
          id="calendar-name"
          name="name"
          className={ui.input}
          maxLength={60}
          placeholder="Its own"
          autoComplete="off"
        />
      </div>
      <ColorField value={next} />
      <div className={ui.actions}>
        <Button type="submit" variant="primary" busy={busy}>
          {busy ? "Reading it…" : "Follow calendar"}
        </Button>
        <Button disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/**
 * The calendars the group follows: Benfica's games (lib/calendar-imports.ts), Portugal's
 * holidays, and any other by its link (lib/followed-calendars.ts). They are checked
 * every day. One removed goes from the calendar once its Undo has gone, then as any
 * other change to the events (planner-data.ts): kept here while there is no connection.
 */
export function ImportCalendarsCard() {
  const client = useQueryClient();
  const benfica = useQuery({
    queryKey: plannerKeys.imports,
    queryFn: ({ signal }) => plannerRequest<BenficaImport>("/import/benfica", { signal }),
  });
  const followed = useQuery(followedQuery);
  const [busy, setBusy] = useState<"benfica" | "holidays" | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const { change, pending, undo, error, dismissError } = useEventChanges(undefined);
  // Removing waits for its Undo, then to be sent: meanwhile, it shows removed.
  const removing = undo.pending?.id;
  const isWaiting = (id: string) => pending.some((change) => change.kind === "unfollow" && change.calendar === id);
  const isGone = (id: string) => id === removing || isWaiting(id);
  const calendars = (followed.data ?? []).filter((calendar) => !isGone(calendar.id));
  const holidays = calendars.find((calendar) => calendar.kind === "holidays");
  const links = calendars.filter((calendar) => calendar.kind === "link");
  // Followed again only once its removal was sent, which would otherwise take it away again.
  const holidaysWaiting = !!followed.data?.some(({ id, kind }) => kind === "holidays" && isWaiting(id));
  const followsBenfica = !!benfica.data?.following && !isGone("benfica");
  const nextColor =
    calendarColors.find((color) => !calendars.some((calendar) => calendar.color === color.hex)) ?? calendarColors[0];

  function refresh() {
    void client.invalidateQueries({ queryKey: followedQuery.queryKey });
    void client.invalidateQueries({ queryKey: plannerKeys.events });
  }
  async function start(what: "benfica" | "holidays", request: () => Promise<string>) {
    setNotice(null);
    setBusy(what);
    try {
      setNotice({ text: await request() });
      refresh();
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  }
  function followBenfica() {
    // Pressed again while stopping waits for its Undo: that is the Undo.
    if (removing === "benfica") return undo.undo();
    void start("benfica", async () => {
      const { added, following, syncedAt } = await plannerRequest<BenficaSync & BenficaImport>("/import/benfica", {
        method: "POST",
      });
      client.setQueryData<BenficaImport>(plannerKeys.imports, { following, syncedAt });
      return added
        ? `Added ${added} Benfica ${added === 1 ? "game" : "games"} to your calendar. They're checked for changes every day.`
        : "Your calendar has all of Benfica's upcoming games. They're checked for changes every day.";
    });
  }
  function followHolidays() {
    if (removing && followed.data?.some((calendar) => calendar.id === removing && calendar.kind === "holidays"))
      return undo.undo();
    void start("holidays", async () => {
      await plannerRequest("/import/holidays", { method: "POST" });
      await client.invalidateQueries({ queryKey: followedQuery.queryKey });
      return "Your calendar has Portugal's national holidays.";
    });
  }
  function remove(id: string, name: string) {
    setNotice(null);
    undo.schedule({
      label: `Removed ${name}`,
      id,
      commit: () => change({ kind: "unfollow", calendar: id, at: new Date().toISOString() }),
    });
  }

  return (
    <>
      <section className={ui.card} aria-labelledby="import-heading">
        <h2 id="import-heading" className={ui.cardHeading}>
          Import calendars
        </h2>
        <p className={ui.muted}>
          Add events from another calendar. They&rsquo;re kept up to date, and can be hidden in the calendar.
        </p>
        {benfica.isError && <Alert onRetry={() => void benfica.refetch()}>{benfica.error.message}</Alert>}
        {followed.isError && <Alert onRetry={() => void followed.refetch()}>{followed.error.message}</Alert>}
        <div className={ui.actions}>
          <FollowButton
            following={followsBenfica}
            busy={busy === "benfica" || isWaiting("benfica") || benfica.isPending}
            onClick={() => (followsBenfica ? remove("benfica", "Benfica games") : followBenfica())}
          >
            Benfica games
          </FollowButton>
          <FollowButton
            following={!!holidays}
            busy={busy === "holidays" || holidaysWaiting || followed.isPending}
            onClick={() => (holidays ? remove(holidays.id, holidays.name) : followHolidays())}
          >
            Portuguese holidays
          </FollowButton>
        </div>
        {links.length > 0 && (
          <ul className={styles.links}>
            {links.map((calendar) => (
              <FollowedLink
                key={calendar.id}
                calendar={calendar}
                onChanged={refresh}
                onRemove={() => remove(calendar.id, calendar.name)}
                say={setNotice}
              />
            ))}
          </ul>
        )}
        <AddLink next={nextColor.hex} onAdded={refresh} say={setNotice} />
        {error && <Alert onDismiss={dismissError}>{error}</Alert>}
        {notice && <Notice error={notice.error}>{notice.text}</Notice>}
      </section>
      <UndoToast undo={undo} />
    </>
  );
}
