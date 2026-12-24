# 0038 — Trackers leads with the next thing to do

**Decided:** 2026-12-24. Changes how [0020](0020-books-looks-like-shows.md)'s shared parts look; names and places stay ([0033](0033-names-and-places-are-frozen.md)).

**Why:** every screen treated everything in it alike. Search, sort and tabs filled the first third of a phone before a poster; a show being watched looked like one finished years ago; adding a title came after its synopsis, where to watch it and its friends; a profile began with forms.

**What it is:**

- **What is in progress is a card** (`components/trackers/ProgressCard.tsx`): the poster, how far, what is left, and one thing to do. The rest of a library stays a grid of posters.
- **One filled button on a title's page**, right under its poster: the next episode, or the page. What says something about it (Favourite, the thumbs, Recommend) is a quieter row under that; Hide and Remove are last.
- **An episode or a page is changed with one tap, so each change has its Undo beside it** ([0009](0009-undo-instead-of-confirm.md)). Tapping an episode means "watched up to here", as the library has always kept it: one episode, not a list of them.
- **A library's order holds still while it's used** (`components/trackers/library-order.ts`): sorted again on coming back, or by a search or another sort. Sorted by last change, a ticked show would move away and leave another under the finger.
- **Going back keeps the watch dates** of the episodes after it until the next change, so Undo has them (`lib/shows.ts`, `updateLibraryEntry`).
- **Discover opens on Trending This Week**, over the friends' sections: it is the one that always has something in it.
- **A profile is about the person first**: covers, numbers, what they're on. Managing friends comes after.

**Costs:** three shows in progress take the room of nine posters. A show watched out of order still can't be kept as such.
