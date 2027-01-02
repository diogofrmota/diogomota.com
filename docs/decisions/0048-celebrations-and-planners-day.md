# 0048 — Celebrations everywhere, and Planner's day

**Decided:** 2026-12-28. It adds to [0046](0046-trackers-are-made-to-be-kept-up.md) and [0047](0047-fitness-is-kept-up.md), and to the motion rules of [0013](0013-motion-system.md). Names, addresses and places stay ([0033](0033-names-and-places-are-frozen.md)): all of it is in views that were there.

**Why:** the user asked for confetti when a movie, a show or a book is finished, and for what makes people keep an app past its first weeks, in Planner, Trackers and Fitness. Trackers and Fitness had their streaks and goals already; Planner had nothing that showed the days adding up, and nothing to open it for in the morning.

**What was read, and what came of it:**

- _A streak apart from the day's goal, that a small thing keeps_ (Duolingo saw more people still there after two weeks), _and that forgives_: Planner's counts a day with one task ticked off, and two days off a week, as few tick off tasks on a weekend.
- _A milestone said as it is reached_ (Duolingo again): one system of cards for Trackers and Planner (`components/common/moments.ts`), Fitness's own for its own, and confetti for the big ones.
- _A surprise now and then, not each time_ (Asana's creatures; what is seen all day has to be quiet, 0013): one confetti in twelve is golden, and a tick has only a few sparks.
- _A ritual in the morning and in the evening_ (Sunsama, Todoist): Plan my day, and the evening's message.
- _A goal that is near is worked for harder_, and one already begun more still: the ring of the day, the bar to the streak's next mark, the week's challenge in Fitness, a little over what one's own last weeks came to.
- _Saying what one will do_: the plan's button says "I'll do these 4".
- What the same reading warns of is left out: many notifications, guilt, lost streaks to buy back, leaderboards, points for nothing. Reviews of studies find these things help a little, and what helps most is seeing how one is doing.

**What it is:**

- **Confetti** (`components/common/confetti.ts`): a movie (popcorn in it), a show (stars), a book (pages), a goal reached; the last of three or more tasks of a day, a round number of tasks done, the end of a recipe; Fitness's medals, levels, weeks, challenges and full days. A canvas over everything for under four seconds, one at a time. It takes no taps, and with reduced motion there is none: the card says it all.
- **Movies are celebrated too** (0046 had left them out), and what is finished says which of the year's it is: "Your 12th movie this year". Filling a library is not an evening: of several added as finished in a minute only the first is said, and in the first steps none.
- **Planner's days** (`task_ticks`): a row for each task someone ticks off, on its day. Theirs alone: a group sees who ticked what in the bell, as before, but no one's count or streak. An Undo takes it back; deleting the task doesn't.
- **Plan my day** (panel `plan`): what is due, left over or has no date, a tap each. Nothing moves until its button, and one Undo puts all of it back. From 18:00 it is tomorrow that is planned. Which day was planned is kept on the device: nothing hangs on it.
- **The evening's message**, off until asked for: at 20:00, what was done and what tomorrow has. Never what wasn't done, and nothing after two weeks without a tick.
- **The number on the site's icon**: the tasks due, where the device can show one.

**Costs:** one more row over the tasks. `task_ticks` grows with use, by a small row a task. It starts from what the activity of the last 60 days still says. In a group, a task's tick is of whoever pressed it, whoever did it. The number on the icon is from the last time the site was open, or the morning's notification: a web app can't change it by itself.

**Revised, 2027-01-02** ([0049](0049-fewer-streaks-and-fitness-by-what-is-logged.md)): Planner's streak and Plan my day are gone. The confetti, the round numbers of tasks done and the evening's message stay.
