"use client";
import { useEffect, useState } from "react";
import { UndoToast, useUndo } from "@/components/common/Undo";
import type { Group } from "@/lib/group-types";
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
/** "You’re in Casa, with Ana and Rui."; without a name of its own, only with whom. */
export function helloText(group: Group, userId: string): string {
  const others = group.members
    .filter((member) => member.id !== userId)
    .map((member) => memberName(member).split(/\s+/)[0]);
  const names = others.length > 4 ? [...others.slice(0, 3), `${others.length - 3} more`] : others;
  const who = names.length ? `with ${list.format(names)}` : "";
  if (!group.name) return who ? `You’re in, ${who}.` : `You’re in ${groupLabel(group, userId)}.`;
  return `You’re in ${group.name}${who && `, ${who}`}.`;
}

function Hello({ text }: { text: string }) {
  const undo = useUndo();
  const { tell } = undo;
  useEffect(() => tell(text), [tell, text]);
  return <UndoToast undo={undo} />;
}

/** One line at the bottom of the page, once, that goes by itself. */
export function JoinedHello({ group, userId }: { group: Group; userId: string }) {
  const [text, setText] = useState<string | null>(null);
  const { id } = group;
  useEffect(() => {
    // A moment later: the page is up, and screen readers say it.
    const timer = setTimeout(() => {
      if (takeJoined(id)) setText(helloText(group, userId));
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once a page, for the group it opened on.
  }, [id]);
  return text && <Hello text={text} />;
}
