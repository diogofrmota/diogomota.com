# 0046 — Trackers is made to be kept up

**Decided:** 2026-12-27. It adds to [0038](0038-trackers-lead-with-the-next-thing.md); names, addresses and places stay ([0033](0033-names-and-places-are-frozen.md)).

**Why:** Trackers was a good list and nothing more. A tick changed a number and that was the end of it: nothing showed that it added up, finishing a show felt like any other tap, and what friends did waited to be found. The owner asked for an app one wants to come back to.

**What it is:**

- **A streak that forgives.** A day counts with an episode, a movie or a page. One day off a week, Monday to Sunday, doesn't end it, and today only ever adds to it. It is worked out from the days kept (`lib/tracker-progress.ts`), never stored as a number.
- **Goals are the user's own**, for the calendar year, one each for movies, TV shows and books. None is suggested by default.
- **Days are never made up** ([0019](0019-books.md)). A page typed in counts for that day; up to four episodes marked at once from Seasons do, an evening's worth, and more than that is catching up and doesn't. Something added as finished asks whether that was today.
- **What was reached is said once**, for a few seconds, over what is there and taking no taps. Then "How was it?" stands where the card was, because that is when one knows.
- **A finish line on each card**: what is left of the season, not of the show.
- **It is private.** Streaks, goals, badges, recaps and days are never in what a friend can load. Recap pictures have numbers and no titles. Hidden titles take no cheers and tell nobody ([0036](0036-thumbs-recommendations-and-blocking.md)).
- **Friends reach each other**: cheers, "finished what you recommended", and notifications of both, on for whoever already has notifications, with one switch. They come within a minute or two, at any hour. The streak's reminder is off until it is asked for.
- **It has no trap in it.** No leaderboard, no lost streak to buy back, no notification that blames, no list that never ends. A streak that ends says how to start one.

**Costs:** four tables and a few columns more, of which `reading_days` grows with use (a row for each day a book is read). The strip takes a row over every library. Days from before this release have no pages, so a reader's streak starts with it.

**Update, 2026-12-28:** a movie completed is celebrated too, and what is finished throws confetti ([0048](0048-celebrations-and-planners-day.md)).

**Revised, 2027-01-02** ([0049](0049-fewer-streaks-and-fitness-by-what-is-logged.md)): no more streaks, nor their reminder. The goals for the year are on one's own profile, each with a bar, instead of over the libraries. `users.notify_streak` stays, unused.
