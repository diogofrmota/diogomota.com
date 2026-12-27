# 0044 — Checklists, countdowns, new episode alerts, and shows that have ended

**Decided:** 2026-12-27.

**Why:** the user asked for checklists inside a task, a countdown on home to the events they pin, a notification when a show they watch has a new episode, a TV show completed by itself once its last episode is watched, and completed shows that will have more seasons told apart from the ones that are over.

**Checklists**

- **They are part of the task** (`tasks.checklist`), not tasks of their own: no date, person or place in a list for each item. The card shows how many are done.
- **A tick is sent as a change to one item**, not as the whole list, so two people ticking at once both count.
- **Ticking every item doesn't complete the task.** The task's own box does. A repeating task starts its next time with everything unticked.

**Countdowns**

- **A pin is one person's** (`event_pins`), as home is: the others in the group don't see it.
- **A repeating event is pinned whole**, and home counts to its next time. Nothing has to be unpinned: an event leaves home when it is over.

**New episode alerts**

- **At 09:00 in Lisbon on the day it airs.** TMDB gives a day and no time, and midnight is no time for a notification. Episodes out the same day come as one.
- **What is new is counted** (`user_shows.episodes_told`), as a copy of a show fetched again no longer lists what has aired. Turning notifications on, or adding a show, tells nothing of what was out already, and neither does an episode you've watched.
- **Completed shows count too**: a new season of one is what you'd most want to hear of.
- **The server fetches those shows again each hour if their copy is stale**, only for people who have a device with notifications on. Nobody may open a show for months, and its new season would go untold.
- **On by default**, for whoever turned notifications on; a switch in Planner's notification settings turns it off.

**Completed shows**

- **Watching the last episode completes the show**, wherever you mark it, with Undo beside it. Not while its own season is still airing; a later season that isn't out yet doesn't hold it back.
- **"Ended" is TMDB's word** (its status Ended or Canceled, in `shows.ended`). A completed show is in "ended" or "more to come", which says when the next season starts if TMDB knows.

**Costs:** a show TMDB marks wrongly is in the wrong half until TMDB corrects it. Copies from before this release are fetched again when they are next needed, and until then their completed shows are under neither.
