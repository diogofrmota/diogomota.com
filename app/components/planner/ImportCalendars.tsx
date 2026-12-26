"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { PlusIcon } from "@/components/common/icons";
import { InlineUndo } from "@/components/common/InlineUndo";
import { Switch } from "@/components/common/parts";
import { focusAfterDelete, focusAfterUndo } from "@/components/common/refocus";
import { Skeleton } from "@/components/common/States";
import { Alert, Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { calendarColors, dateTimeLabel, type FollowedCalendarInfo } from "@/lib/calendar";
import type { BenficaImport, BenficaSync } from "@/lib/football-types";
import { useOpenPart, Waiting } from "./GroupSettingsPart";
import { followedQuery, plannerKeys, plannerRequest, useEventChanges } from "./planner-data";
import styles from "./ImportCalendars.module.css";

type Said = { text: string; error?: boolean } | null;
type Say = (notice: Said) => void;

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
  const { open: editing, button, show, hide } = useOpenPart();
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  async function run(what: "check" | "save", done: string, request: () => Promise<unknown>) {
    say(null);
    setBusy(what);
    try {
      await request();
      say({ text: done });
      if (what === "save") hide();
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
    <li data-row={calendar.id}>
      <div className={styles.about}>
        <span className={styles.dot} style={{ background: calendar.color }} aria-hidden="true" />
        <div>
          <strong>{calendar.name}</strong>
          <p className={ui.muted}>
            {calendar.site}
            {calendar.syncedAt && ` · checked ${dateTimeLabel(calendar.syncedAt)}`}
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
              autoFocus
            />
          </div>
          <ColorField value={calendar.color} />
          <div className={ui.actions}>
            <Button type="submit" variant="primary" busy={busy === "save"}>
              Save
            </Button>
            <Button disabled={busy === "save"} onClick={hide}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className={ui.actions}>
          <Button aria-label={`Edit ${calendar.name}`} ref={button} variant="soft" disabled={!!busy} onClick={show}>
            Edit
          </Button>
          <Button
            variant="soft"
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
          <Button
            variant="quiet"
            className={styles.remove}
            aria-label={`Remove ${calendar.name}`}
            disabled={!!busy}
            onClick={onRemove}
          >
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

/** Following a calendar by its link: the link, and if they like, what to call it and its color. */
function AddLink({ next, onAdded, say }: { next: string; onAdded: () => void; say: Say }) {
  const { open, button, show, hide } = useOpenPart();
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
      hide();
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
        <Button ref={button} variant="soft" data-add="" onClick={show}>
          <PlusIcon />
          Add a calendar by link
        </Button>
      </div>
    );
  return (
    <form className={styles.boxed} onSubmit={add}>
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
          autoFocus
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
        <Button disabled={busy} onClick={hide}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** One of the calendars offered by name: followed or not, at a switch. */
function Offered({
  row,
  name,
  note,
  color,
  on,
  query,
  onChange,
}: {
  /** Its id, to give the focus back to it (refocus.ts). */
  row?: string;
  name: string;
  note: string;
  /** Its events' color in the calendar. */
  color: string;
  on: boolean;
  /** What says whether it is followed: until it has, there is nothing to switch. */
  query: { data?: unknown; isPending: boolean };
  onChange: () => void;
}) {
  const id = useId();
  return (
    <label className={styles.offered} data-row={row}>
      <span className={styles.dot} style={{ background: color }} aria-hidden="true" />
      <span className={styles.name}>
        {name}
        <small id={id}>{note}</small>
      </span>
      {query.data !== undefined && (
        <Switch data-row-focus="" aria-label={name} aria-describedby={id} checked={on} onChange={onChange} />
      )}
      {query.isPending && <Skeleton width="3.25rem" height="2rem" radius="var(--radius-full)" />}
    </label>
  );
}

/**
 * The calendars the group follows: Benfica's games (lib/calendar-imports.ts), Portugal's
 * holidays, and any other by its link (lib/followed-calendars.ts). They are checked
 * every day. One removed goes from the calendar once its Undo has gone, then as any
 * other change to the events (planner-data.ts): kept here while there is no connection.
 *
 * Kept by the page, not by what unfolds in it: folded away, a removal still has its Undo.
 */
export function useFollowing() {
  const client = useQueryClient();
  const benfica = useQuery({
    queryKey: plannerKeys.imports,
    queryFn: ({ signal }) => plannerRequest<BenficaImport>("/import/benfica", { signal }),
  });
  const followed = useQuery(followedQuery);
  const [busy, setBusy] = useState<"benfica" | "holidays" | null>(null);
  const [notice, setNotice] = useState<Said>(null);
  const { change, pending, undo, error, dismissError } = useEventChanges(undefined);
  // Removing waits for its Undo, then to be sent: meanwhile, it shows removed.
  const removing = undo.pending?.id;
  const isWaiting = (id: string) => pending.some((change) => change.kind === "unfollow" && change.calendar === id);
  const isGone = (id: string) => id === removing || isWaiting(id);
  const all = followed.data ?? [];
  const calendars = all.filter((calendar) => !isGone(calendar.id));
  const holidays = all.find((calendar) => calendar.kind === "holidays");
  const followsBenfica = !!benfica.data?.following && !isGone("benfica");
  const followsHolidays = !!holidays && !isGone(holidays.id);

  // Put back, the focus goes to it: its Undo has gone. Not once it is removed for good.
  const last = useRef(removing);
  useEffect(() => {
    if (last.current && !removing) focusAfterUndo(last.current);
    last.current = removing;
  }, [removing]);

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
  function remove(id: string, name: string) {
    setNotice(null);
    undo.schedule({
      label: `Removed ${name}`,
      id,
      commit: () => {
        last.current = undefined;
        change({ kind: "unfollow", calendar: id, at: new Date().toISOString() });
      },
    });
  }
  function toggleBenfica() {
    // Pressed again while it is being added, or before its removal is sent: that would cross with it.
    if (busy || isWaiting("benfica")) return;
    // And while stopping waits for its Undo: that is the Undo.
    if (removing === "benfica") return undo.undo();
    if (followsBenfica) return remove("benfica", "Benfica games");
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
  function toggleHolidays() {
    if (busy || (holidays && isWaiting(holidays.id))) return;
    if (holidays && removing === holidays.id) return undo.undo();
    if (holidays) return remove(holidays.id, holidays.name);
    void start("holidays", async () => {
      await plannerRequest("/import/holidays", { method: "POST" });
      await client.invalidateQueries({ queryKey: followedQuery.queryKey });
      return "Your calendar has Portugal's national holidays.";
    });
  }

  const links = calendars.filter((calendar) => calendar.kind === "link");
  const names = [
    followsBenfica && "Benfica games",
    followsHolidays && "Portuguese holidays",
    ...links.map((calendar) => calendar.name),
  ].filter((name) => name !== false);
  return {
    benfica: { query: benfica, on: followsBenfica || busy === "benfica", toggle: toggleBenfica },
    holidays: { query: followed, now: holidays, on: followsHolidays || busy === "holidays", toggle: toggleHolidays },
    links,
    /** A color for the next one: none of theirs, while there is one. */
    nextColor: (
      calendarColors.find((color) => !calendars.some((calendar) => calendar.color === color.hex)) ?? calendarColors[0]
    ).hex,
    /** What is followed, in a line; null until it is known. */
    summary:
      benfica.isPending || followed.isPending
        ? null
        : names.length > 3
          ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`
          : names.join(", "),
    remove,
    refresh,
    undo,
    notice,
    say: setNotice,
    error,
    dismissError,
  };
}

/** "Calendars you follow", unfolded in Group settings: two to switch on, then any other by its link. */
export function CalendarsYouFollow({ following }: { following: ReturnType<typeof useFollowing> }) {
  const { benfica, holidays, links, undo, notice, say } = following;
  const place = useRef<HTMLElement>(null);
  const holidaysId = holidays.now?.id;
  const failed = benfica.query.error ?? holidays.query.error;
  return (
    <section ref={place} className={styles.follow} aria-label="Calendars you follow">
      <p className={ui.muted}>For everyone in the group. Checked every day, and you can hide them in the calendar.</p>
      {failed && (
        <Alert
          onRetry={() => [benfica.query, holidays.query].forEach((query) => query.isError && void query.refetch())}
        >
          {failed.message}
        </Alert>
      )}
      {(benfica.query.isPending || holidays.query.isPending) && <Waiting>{null}</Waiting>}
      <div className={styles.offers}>
        <Offered
          row="benfica"
          name="Benfica games"
          note="Football: every game to come"
          color="var(--accent)"
          on={benfica.on}
          query={benfica.query}
          onChange={benfica.toggle}
        />
        <Offered
          row={holidaysId}
          name="Portuguese holidays"
          note="The national ones"
          color={holidays.now?.color ?? "var(--muted)"}
          on={holidays.on}
          query={holidays.query}
          onChange={holidays.toggle}
        />
      </div>
      <InlineUndo undo={undo} id="benfica">
        Removed Benfica games.
      </InlineUndo>
      {holidaysId && (
        <InlineUndo undo={undo} id={holidaysId}>
          Removed {holidays.now!.name}.
        </InlineUndo>
      )}
      {links.length > 0 && (
        <ul className={styles.links}>
          {links.map((calendar) => (
            <FollowedLink
              key={calendar.id}
              calendar={calendar}
              onChanged={following.refresh}
              onRemove={() => {
                focusAfterDelete(calendar.id, place.current?.querySelector<HTMLElement>("[data-add]"));
                following.remove(calendar.id, calendar.name);
              }}
              say={say}
            />
          ))}
        </ul>
      )}
      <AddLink next={following.nextColor} onAdded={following.refresh} say={say} />
      {following.error && <Alert onDismiss={following.dismissError}>{following.error}</Alert>}
      {notice && <Notice error={notice.error}>{notice.text}</Notice>}
    </section>
  );
}
