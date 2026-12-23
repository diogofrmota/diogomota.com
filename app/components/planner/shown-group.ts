// Which of the user's groups this page of Planner shows, for every request it
// makes (groupHeader): set as its data is set up (PlannerData, RecipesApp), so
// one left open on a group stays about that group, whichever is open by now.

let shown: string | undefined;

/** This page shows this group from now on. In the browser only: the server renders for everyone. */
export function showGroup(id: string) {
  if (typeof window !== "undefined") shown = id;
}
export const shownGroup = () => shown;

/** Whether a change made here is the shown group's: `group` as it was made (none from an older release, which had one). */
export const isShown = ({ group }: { group?: string }) => !group || group === shown;
