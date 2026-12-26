# 0040 — Planner leads with what is next

**Decided:** 2026-12-26. Takes [0038](0038-trackers-lead-with-the-next-thing.md) to Calendar, Tasks and Recipes, with the notifications, the group's settings and its invites. Names and places stay ([0033](0033-names-and-places-are-frozen.md)).

**Why:** Calendar opened on a month of small colored words, Tasks hid what was due today among the rest, and a recipe was a page to scroll with wet hands. The three had each their own bar, + and empty states. A notification led nowhere. And with two people in one group, the last to save a task or a list's name won without a word.

**What it is:**

- **What is next comes first**: the event on now or next, what is overdue or due today over a list, the recipe being cooked. A phone that has never picked a view opens Calendar on Agenda, and Tasks opens on All lists while something is due and no list was ever picked.
- **One app**: the same bar of controls, the same round + on phones, the same rows, empty, offline and failed states (`components/common/States.tsx`, `components/planner/parts/`). A color means a person or a followed calendar, never an app.
- **Move** changes an event's day or time without its form. On a computer it can be dragged too. One date of a repeating event moves alone unless asked otherwise.
- **Cook mode** (`cook:<id>`) shows one step at a time, large, with the times in its text as timers. A timer keeps when it ends, not how long is left, so a reload or a sleeping phone doesn't change it. It is kept on the device.
- **A competing change is refused, not merged**: a change to a task, a list's name or the group's name says what it was made on (`was`), and the server answers 409 if someone else changed that field since. The form shows both. Changes to different fields both stay. An older page, which sends no `was`, works as before. Events and recipes did this already.
- **Undo puts back only what still has the value it gave** ([0009](0009-undo-instead-of-confirm.md)), so never over the other person's newer change.
- **A notification opens what it is about**, while that still exists (`lib/activity-about.ts`). **Someone new sees only what happened since they joined.**
- **"Nothing planned" is said only of days that were loaded.**

**Costs:** Tasks asks the server for the other person's changes every 3 seconds while it is open. Two people changing the same task's same field get a question where there was none. Steps of a recipe aren't swiped: a wet thumb scrolling would turn the page. A timer can only ring while the page is open.
