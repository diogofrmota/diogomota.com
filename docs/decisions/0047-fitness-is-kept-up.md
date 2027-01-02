# 0047 — Fitness is made to be kept up

**Decided:** 2026-12-28. Changes how a day counts in [0037](0037-fitness-goals-races-and-steps.md). Names and places stay ([0033](0033-names-and-places-are-frozen.md)).

**Why:** Fitness kept a log well, but gave little reason to come back to it. Nothing reminded anyone. One missed day ended the days in a row, and so did setting a harder goal, as every past day was then measured by it. A workout didn't make a day count. Milestones waited unseen at the end of Progress, and someone new met an empty form.

**What it is:**

- **It should be hard to put down because it goes well, not because stopping hurts.** Everything here follows from that: days in a row that forgive, rewards for what was done, reminders only for who asks. No text blames, no reward is for losing weight or for training twice in a day, and nothing is sold.
- **A day counts with half its goals met, a workout or a run.** Every 7 that count earn a rest day, up to 2: a day missed uses one, and the row goes on. Today is never missed until it is over.
- **What was done stays done.** When a goal, a card or the consent changes, what the days before were measured by is kept (`fitness_earlier_goals`), so a harder goal starts today. A supplement removed still counts on the days it was taken: its id stays there, its name doesn't.
- **Points and levels**: 10 for a goal met, 50 for a day with a workout, 50 with a run, 10 for a record, up to three a day. Each level takes 100 points more than the one before.
- **What is reached is celebrated** in a banner that takes no taps and goes by itself, once each, and only for what was logged on this device. During a workout only records are; the rest waits until it is finished.
- **Looking back**: last week, from Monday to Wednesday, and the year, from 26 December to 15 January, are offered on Today, and are always in Progress. Each can be shared as a picture made on the device. Body weight and supplements are never in one.
- **Reminders**, all off to start with: in the evening while the day doesn't count, on the days one trains, and on Monday with the week. Through the site's Web Push ([0030](0030-groups-and-notifications.md)). Each is sent only with something to do or to tell, and after two weeks with nothing logged they stop. A notification never says anything of the health data.
- **Known exercises and ready-made routines** (`lib/fitness-exercises.ts`): suggested as one types, counted as they should be, and sorted by muscle for Progress. Any other name still works.
- **A workout says what to do next**: the weight to try once every rep was done, how long it took, and what was more than the last time.
- **Home shows the days in a row**, for who logged something in the last two weeks.
- Everything but the earlier goals, the settings and how long a workout took is worked out from the log and stored nowhere. `052_fitness_habits.sql` only adds ([0004](0004-expand-and-contract-migrations.md)).

**Costs:** the points and the weights to try are rules of thumb, the same for everybody. Goals changed before this release left no trace, so the days before it are measured by the goals of its day. The muscles of an exercise it doesn't know aren't counted, and the card says which. Reminders go by Lisbon's clock, wherever one is. The recaps already seen are kept on the device, so another one offers them again.

**Update, 2027-01-02:** the streak stays, and what was on Today is in Diet, Workout and Stats ([0049](0049-fewer-streaks-and-fitness-by-what-is-logged.md)).
