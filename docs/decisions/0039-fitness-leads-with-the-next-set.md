# 0039 — Fitness leads with the next set to do

**Decided:** 2026-12-24. Takes [0038](0038-trackers-lead-with-the-next-thing.md) to Fitness. Its goals and its health data stay as in [0037](0037-fitness-goals-races-and-steps.md), its names and places as in [0033](0033-names-and-places-are-frozen.md).

**Why:** a workout opened on the sets already done, and the next one was below the screen, sometimes under the rest timer. Changing a weight took the keyboard, for every set. On Today, Continue came after a screen of rings. With large text the fields of a set had no room left. Two quick taps on Save logged a run twice.

**What it is:**

- **What is in progress comes first**: the workout going on, then a race waiting for its result, on Today and in Workouts. One filled button a screen, in the color of what it is about.
- **The next set has − and +** (2.5 kg, 1 rep, 5 seconds) under it. A set ticked at another weight than planned takes the later ones, not done and planned the same, with it (`lib/fitness-workout.ts`). A set that is done never changes by itself.
- **Finished exercises fold to a line**, on the screen only. **Finish without the sets left** takes out the ones not done, with Undo.
- **The rest timer has its own room** at the foot of the workout, and a pill over the other views while it runs.
- **A change made with one tap has its Undo where it was made** (`InlineUndo.tsx`), back to before the first of several taps. The message at the bottom is for what is no longer on the screen.
- **What is typed in a form is kept until it is saved** (`form-guards.ts`), on the device. Never body weight, the goal weight or supplements: they are health data.
- **A dialog's Save works once**, and the second tap of a double tap doesn't reach what was under it (`Sheet.tsx`).
- **A workout started before midnight goes on after it**, for six hours.
- **Bars in a chart say it twice**: filled for a goal met, outlined for one not, dashed for a day or a week not over.

**Costs:** a workout, a race and a rest can each have a card or a pill at once. Weights taken along have no Undo of their own: they are plans, and one tap from right. Sets are still told apart by their place in the list, so only the last can be removed. A workout is still saved with all its sets at once, as before: ticked in two tabs or on two devices at the same time, the last one saved wins.
