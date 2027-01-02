# 0049 — Fewer streaks, and Fitness by what is logged

**Decided:** 2027-01-02. It takes back part of [0046](0046-trackers-are-made-to-be-kept-up.md) and [0048](0048-celebrations-and-planners-day.md), and changes names and places before the date of [0033](0033-names-and-places-are-frozen.md).

**Why:** the owner asked for less. The row of streaks and plans stood over the tasks and the libraries, which are what one comes for. In Fitness, Today and Workouts both had the day's training, and there was no place for what one eats.

**What it is:**

- **Planner and Trackers have no streak.** Trackers' goals for the year are on one's own profile, each with a bar. Fitness keeps its streak.
- **Tasks has no Plan my day and no All lists**: it opens on the list last open. Under the field for a new task are a calendar, the people's pictures, and More, which is the whole form of a task. The day and the people picked go over what the words say.
- **Trackers' tabs** are TV Shows, Movies, Books.
- **Fitness has Diet, Workout and Stats**, in place of Today, Workouts and Progress. The old addresses lead to the new ones, with what was open.
- **Diet and Workout show one day, the same in both**, today to start with. Any day before it is filled in the same way, and the page says which one it is. What is logged late counts, but isn't celebrated as today's.
- **A meal is a name and its kcal.** No kinds of meals, nothing else of what is in them, and no list of foods to search.
- **Kcal are to know, not a goal**: no points, streak, celebration or warning, whichever side of the maintenance they are.
- **The daily maintenance** is the Mifflin-St Jeor formula times one of five levels of activity, to the nearest 10 kcal, with the weight of the day. What it asks is health data: only with the consent, and deleted with it. It is for adults.
- `054_fitness_meals.sql` only adds ([0004](0004-expand-and-contract-migrations.md)).

**Costs:** with All lists went the search of every list (the board's stays, on a computer), Move to today for all that is overdue, and the switch between everyone's tasks and one's own. Meals are typed in by hand, and the maintenance is an estimate that can be a few hundred kcal off.

**Revised, 2027-01-02** ([0050](0050-plain-forms-and-libraries.md)): under the field for a new task are its date, people, repeat and notes, each a button; More is gone.
