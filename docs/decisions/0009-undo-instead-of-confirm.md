# 0009 — Undo instead of "are you sure?"

**Decided:** v1.2.0 (tasks had it since v0.10).

**Why:** a confirm box is a second tap for every delete, and people learn to tap through it. Undo costs nothing when the delete was meant, and saves the mistake when it wasn't.

**What it is:** `components/common/Undo`: done on screen at once, sent when its 5 seconds run out (or another takes its place, or the view or page is left). Tasks, events, lists (in their row, inside the dialog), friends, titles, and leaving a space.

**Costs:** what can't be undone still asks: leaving as the last member, deleting the account, a new calendar link.

**Update, 2026-12-22:** ticking off tasks has Undo too. Unlike a delete, a tick is sent before its Undo goes (the other one is waiting to see it in the shop), so Undo sends the change back, as a swipe's does ([0028](0028-week-view-layers-board-and-quick-add.md)). Ticked tasks wait in place until 2 seconds after the last tick, so the other one sees a tick about a second and a half later than before.
