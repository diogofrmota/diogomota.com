"use client";
import { useEffect, useState } from "react";
import { UndoToast, useUndo } from "@/components/common/Undo";
import type { Group, GroupSummary } from "@/lib/group-types";
import { groupLabel } from "@/lib/group-types";
import { memberName } from "@/lib/names";

// Someone who joins a group lands on its calendar, which says so once: where they are,
// and with whom. Joining ends with a page load, so it is kept in the tab meanwhile.

const key = "planner-joined";

/** They joined this group (null: they didn't, after all): the next page of it says hello. */
export function joinedGroup(id: string | null) {
  try {
    if (id) sessionStorage.setItem(key, id);
    else sessionStorage.removeItem(key);
  } catch {}
}

function takeJoined(id: string): boolean {
  try {
    if (sessionStorage.getItem(key) !== id) return false;
    sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
/**
 * "You’re in Casa, with Ana and Rui."; without a name of its own, only with whom. With another
 * group of theirs (`others`), where to find what they had: this one opened in its place.
 */
export function helloText(group: Group, userId: string, others = false): string {
  const people = group.members
    .filter((member) => member.id !== userId)
    .map((member) => memberName(member).split(/\s+/)[0]);
  const names = people.length > 4 ? [...people.slice(0, 3), `${people.length - 3} more`] : people;
  const who = names.length ? `with ${list.format(names)}` : "";
  const rest = others ? " Your other things: tap the name at the top." : "";
  if (!group.name) return (who ? `You’re in, ${who}.` : `You’re in ${groupLabel(group, userId)}.`) + rest;
  return `You’re in ${group.name}${who && `, ${who}`}.${rest}`;
}

function Hello({ text }: { text: string }) {
  const undo = useUndo();
  const { tell } = undo;
  useEffect(() => tell(text), [tell, text]);
  return <UndoToast undo={undo} />;
}

/** One line at the bottom of the page, once, that goes by itself. */
export function JoinedHello({
  group,
  groups,
  userId,
}: {
  group: Group;
  groups: readonly GroupSummary[];
  userId: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const { id } = group;
  useEffect(() => {
    // A moment later: the page is up, and screen readers say it.
    const timer = setTimeout(() => {
      if (takeJoined(id)) setText(helloText(group, userId, groups.length > 1));
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a page, for the group it opened on.
  }, [id]);
  return text && <Hello text={text} />;
}
