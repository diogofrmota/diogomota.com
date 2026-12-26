"use client";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { timeAgo } from "@/components/common/ActivityFeed";
import { BookIcon, CalendarIcon, ChevronDownIcon, TasksIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import { changeWords, runWords } from "@/lib/activity-text";
import { groupActivity, type About, type GroupItem } from "@/lib/activity-types";
import { localParts } from "@/lib/calendar";
import { occurrenceId } from "@/lib/event-repeats";
import type { GroupSummary } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { loadPlanner } from "@/lib/planner-pages";
import { MemberCircle } from "./parts/MemberCircle";
import { shownGroup } from "./shown-group";
import styles from "./ChangeRow.module.css";

const appIcons: Record<About["app"], ReactNode> = {
  calendar: <CalendarIcon />,
  tasks: <TasksIcon />,
  recipes: <BookIcon />,
};

/** The list Tasks opens on (Tasks.tsx): a line about a list opens that one. */
const openList = (id: string) => {
  try {
    localStorage.setItem("shared-tasks-list", id);
  } catch {}
};

/** Where a line leads: the event, task or recipe it is about, in its group; null for what isn't there to open. */
export function changeHref({ about, kind }: Pick<GroupItem, "about" | "kind">, groupId: string): string | null {
  if (!about) return null;
  const params = new URLSearchParams({ group: groupId });
  if (about.app === "calendar") params.set("p", `event:${about.day ? occurrenceId(about.id, about.day) : about.id}`);
  else if (about.app === "recipes") params.set("p", `recipe:${about.id}`);
  else if (!kind.startsWith("list-")) params.set("p", `task:${about.id}`);
  return `/${about.app}?${params}`;
}

/** Whose line it is, in their color; someone who has left has none. */
type Person = Pick<GroupItem["person"], "id" | "username" | "name" | "avatarUrl"> & { color?: string };
const gone = "#8a8a8a";

/** What is pressed: the thing a line is about (`item`), or nothing. The page of another group is loaded afresh. */
function Pressed({ item, groupId, children }: { item: GroupItem; groupId: string; children: ReactNode }) {
  const href = changeHref(item, groupId);
  if (!href) return <div className={styles.row}>{children}</div>;
  const list = item.about && item.kind.startsWith("list-") ? item.about.id : null;
  // Never prefetched: opening a page with ?group= opens that group.
  if (groupId === shownGroup())
    return (
      <Link href={href} prefetch={false} className={styles.row} onClick={() => list && openList(list)}>
        {children}
      </Link>
    );
  return (
    <a
      href={href}
      className={styles.row}
      onClick={(event) => {
        if (list) openList(list);
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        void loadPlanner(href);
      }}
    >
      {children}
    </a>
  );
}

const AppIcon = ({ about }: { about?: About }) =>
  about ? (
    <span className={styles.app} aria-hidden="true">
      {appIcons[about.app]}
    </span>
  ) : null;

/**
 * One line of what happened in a group: who, what they did, when, and the way to it.
 * The whole row opens the event, task or recipe, while there is one. `run`: several of a
 * kind by one person, one after another (groupActivity), told as one that unfolds to a
 * row each.
 */
export function ChangeRow({
  run,
  person,
  name,
  groupId,
  where,
  when,
  today,
}: {
  run: readonly GroupItem[];
  person: Person;
  /** What they are called here: "Rui", "You". */
  name: string;
  groupId: string;
  /** The group's name, for someone in several. */
  where?: string;
  /** "5 minutes ago", or the time where the day is said. */
  when: string;
  today: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [first] = run;
  const { did, detail } = runWords(run, today);
  const face = (
    <>
      <MemberCircle member={{ role: "member", ...person, color: person.color ?? gone }} size="lg" />
      <span className={styles.words}>
        <span className={styles.did}>
          <strong>{name}</strong> {did}
        </span>
        <span className={styles.detail}>
          {detail && `${detail}\u00a0· `}
          <time dateTime={first.createdAt}>{when}</time>
          {where && `\u00a0· ${where}`}
        </span>
      </span>
    </>
  );
  if (run.length === 1)
    return (
      <Pressed item={first} groupId={groupId}>
        {face}
        <AppIcon about={first.about} />
      </Pressed>
    );
  return (
    <>
      <button
        type="button"
        data-press="wide"
        className={styles.row}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
      >
        {face}
        <span className={`${styles.app} ${styles.unfold}`} aria-hidden="true">
          <ChevronDownIcon />
        </span>
      </button>
      {open && (
        <ul id={id} className={styles.each}>
          {run.map((item) => {
            const words = changeWords(item, today);
            return (
              <li key={item.id}>
                <Pressed item={item} groupId={groupId}>
                  <span className={styles.words}>
                    <span className={styles.did}>{words.name || words.did}</span>
                    {words.detail && <span className={styles.detail}>{words.detail}</span>}
                  </span>
                  <AppIcon about={item.about} />
                </Pressed>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** What each person is called in a feed: their first name, or all of it when two of them share it. */
export function shortNames(people: readonly Person[]): Map<string, string> {
  const each = new Map(people.map((person) => [person.id, memberName(person)]));
  const first = (name: string) => name.split(/\s+/)[0];
  const firsts = [...each.values()].map(first);
  return new Map(
    [...each].map(([id, name]) => [
      id,
      firsts.filter((other) => other === first(name)).length > 1 ? name : first(name),
    ]),
  );
}

/**
 * The lines of a feed, newest first, on a card of their own (`plain`: on one already).
 * With `limit`, that many at first and Show more. `groups` are the user's, for the
 * people's colors.
 */
export function ChangeList({
  items,
  groupOf,
  groups,
  userId,
  limit,
  severalGroups = false,
  clock = false,
  plain = false,
  label,
}: {
  items: readonly GroupItem[];
  /** The group a line is of. */
  groupOf: (item: GroupItem) => { id: string; label?: string };
  groups: readonly GroupSummary[];
  userId: string;
  limit?: number;
  severalGroups?: boolean;
  /** The time each was done, under a heading that says the day, rather than how long ago. */
  clock?: boolean;
  plain?: boolean;
  label?: string;
}) {
  const [all, setAll] = useState(false);
  const now = new Date();
  const today = localParts(now).date;
  // A run is of one group: the same person can be in two of them.
  const lines = groupActivity([...items]).flatMap((run) => [...Map.groupBy(run, (item) => groupOf(item).id).values()]);
  const shown = limit && !all ? lines.slice(0, limit) : lines;
  const names = shortNames([
    ...groups.flatMap((group) => group.members as Person[]),
    ...items.map((item) => item.person),
  ]);
  return (
    <>
      <ol className={styles.list} data-plain={plain || undefined} aria-label={label}>
        {shown.map((run) => {
          const [item] = run;
          const { id: groupId, label: where } = groupOf(item);
          const member = groups
            .find((group) => group.id === groupId)
            ?.members.find((member) => member.id === item.person.id);
          return (
            <li key={item.id}>
              <ChangeRow
                run={run}
                person={{ ...item.person, color: member?.color }}
                name={item.person.id === userId ? "You" : names.get(item.person.id)!}
                groupId={groupId}
                where={severalGroups ? where : undefined}
                when={clock ? localParts(item.createdAt).time : timeAgo(item.createdAt, now.getTime())}
                today={today}
              />
            </li>
          );
        })}
      </ol>
      {shown.length < lines.length && (
        <Button className={styles.more} onClick={() => setAll(true)}>
          Show more
        </Button>
      )}
    </>
  );
}
