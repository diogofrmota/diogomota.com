"use client";
import type { Theme } from "@/lib/themes";
import { ShowsPanels } from "./Panels";
import { ShowsData } from "./ShowsData";

/** Shows' panels with its data, for a page that isn't Shows: Books' profile, a friend's (components/social/ProfilePanels). */
export default function ShowsPanelsHost(props: { userId: string; version: string; theme: Theme }) {
  return (
    <ShowsData {...props}>
      <ShowsPanels />
    </ShowsData>
  );
}
