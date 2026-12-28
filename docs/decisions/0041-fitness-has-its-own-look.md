# 0041 — Fitness has a look of its own, after Apple's Fitness

**Decided:** 2026-12-26. Only how it looks: what comes first stays as in [0039](0039-fitness-leads-with-the-next-set.md).

**Why:** the user wanted it to look more like Apple's Fitness app.

**What it is:**

- **Its own colors on the same two themes** (`data-look="fitness"` in `themes.module.css`, `looks` in `lib/themes.ts`): black with dark gray cards, or light gray with white ones, and lime for what is pressed. Apple's is always dark; here Light, Dark and Automatic still decide ([0035](0035-the-theme-follows-the-device.md)). `test/themes.test.ts` checks the same contrasts as the themes'.
- **Goals are thick rings, one in another**, on Today and small on each day of its week. A ring is never the only place that says something: the numbers are beside it, and a flame marks a day that counts.
- **A number has the color of what it counts**; its name is in the text's color.
- **Cards have no line or shadow.** Done for the day, a card's icon is filled in green.
- **On a phone the tabs float in a pill** (`AppShell.module.css`), only in Fitness.

**Costs:** Fitness no longer matches the other apps' colors, and the days of the week no longer show their number: the date is over the day's name.

**Update, 2026-12-26:** the floating pill is every app's ([0042](0042-one-floating-tab-bar-and-more-motion.md)).

**Update, 2026-12-27:** what is pressed is indigo, not lime. The user asked for a better palette. Lime can't be read on white, so in Light it was a dark olive with gray-green tints; it was also too close to the green of what is done, as the steps' red was to an error's. Now each thing logged has a hue at least 25° from the others', green is only for what is done and red only for what is wrong or deletes (`test/themes.test.ts`). Orange was tried too: readable on white, it is brown. The grays and black stay.

**Update, 2026-12-28:** what is pressed is orange, and the one main button of a screen a gradient from orange to a hot pink. The user asked for more energetic colors: warm, saturated ones read as energy, and indigo as calm. What made orange a brown before was one color for everything. Now each hue has two: one dark enough to be read as text, and a `--…-vivid` one for what is only looked at or is big (a ring, a bar, a card's number), at 3:1. The flame is orange too, so green is only for what is done. Steps are magenta, running turquoise, weight amber. Pink for the lead alone: it is a button's, never a thing logged. `test/themes.test.ts` checks all of them.
