# 0037 — Fitness is built around goals: races, lifts, the week; steps are back

**Decided:** 2026-12-23. Changes part of [0018](0018-fitness.md): steps are asked for again.

**Why:** Fitness kept a log well, but didn't say what it was for. A number means more next to the one it is heading for: today's water, this week's workouts, the pace for a race in March. Steps went because typing them every day didn't last; with a goal and the days in a row beside them, there is a reason to.

**What it is:**

- **The day**: steps, water, supplements and the weigh-in, each against its goal. A day counts towards the days in a row with at least half its goals met, so one bad number doesn't end them, and today can't end them until it is over. A card hidden on Today is not a goal. A supplement isn't held against the days before it was added.
- **The week**, Monday to Sunday: workouts (3 to start with) and, if wanted, a distance to run.
- **A lift's goal** is a weight for some reps, a number of reps or a time, by a day or whenever. Its exercise is matched by name, as everywhere, so renaming one takes its goal along. Whether it was reached is worked out from the workouts, not stored.
- **A race** is planned on its own (`fitness_races`: day, distance, casual or official, the time aimed for). Its result is an ordinary run that names it (`fitness_runs.race_id`), so it counts in every total and record. Deleting the race leaves the run.
- **The goal weight is health data**, like body weight: only with the consent, and deleted with it. What the weight was when the goal was set is kept beside it, to show how far along it is, and goes when the goal does.
- All of it is worked out in the browser (`lib/fitness-goals.ts`, unit tested), from the one answer Fitness already had. A race's likely time is Riegel's formula on the last 90 days' runs.
- The tabs stay Today, Workouts and Progress ([0033](0033-names-and-places-are-frozen.md)): running and goals live inside them.
- `049_fitness_races_and_goals.sql` only adds ([0004](0004-expand-and-contract-migrations.md)). `fitness_days.steps` and `fitness_goals.steps` are in use again, so they no longer wait to be dropped.

**Costs:** steps are still typed in: a website can't read a phone's count. Changing a goal also changes how past days and weeks look, as only the goal of now is kept. One result is expected per race, but two runs can name the same one. The likely time knows nothing of hills, heat or training.

**Update, 2026-12-28** ([0047](0047-fitness-is-kept-up.md)): a workout or a run makes a day count too, rest days keep the days in a row over a missed one, and changing a goal no longer changes how past days and weeks look.
