# 0026 — Imported calendars are followed, checked daily by the app's own server

**Decided:** 2026-12-12, v2.0.19.

**Why:** Benfica's games were imported once, with a button to press again from time to time, and a game moved to another day or hour stayed where it was imported (or was there twice, once at each time). Fixtures move often, and nobody should have to remember to press a button for them.

**What it is:**

- A group follows a calendar (`calendar_imports`, one row per group and source; for now only `benfica`). Pressing **Benfica games** follows it, and the button is green with a tick while it does; pressed again, it stops, with Undo ([0009](0009-undo-instead-of-confirm.md)).
- Each imported event knows which game it is (`events.source_id`, `benfica:<football-data.org match id>`), so bringing the games in step (`lib/calendar-imports.ts`, `syncBenficaGames`) moves an event whose game moved, renames one whose opponent became known, adds the new games and removes the ones to come that are no longer scheduled. Games already played are never touched. An event from before, with the same title and kickoff, is taken as that game.
- The check runs in the app's own server: `instrumentation.ts` starts an hourly look (`startCalendarImports`) for the groups last brought in step 24 hours ago or more, which are synced from one read of the fixtures (cached 15 minutes, shared by everyone). Not a cron job on the VPS, which would need the TypeScript code it runs, or a check on reading the calendar, which would make a read wait on football-data.org. A failure is logged and tried again an hour later. It doesn't run while the e2e tests do; `integration/shared.test.ts` runs the check itself.
- Imported games don't go in Recent activity (they never had a person to put in it, and twenty games at once would fill it).

**Costs:** one server: two would each look every hour (harmless, as the check locks each group and skips one done meanwhile, but double the work). An event of a followed game that someone edited is put back as the fixtures say; one they deleted comes back the next day. Stopping removes the games to come, not the ones played.

**Revised, 2026-12-23:** a group follows up to ten calendars, by their links, and the Portuguese holidays. Also:

- **An edit to a game stays** until the source has news of it; it was put back every day. A title someone typed always stays.
- **A link is a secret**: never shown again, logged or exported. When whoever added it leaves, its events go too, or the others would go on seeing that person's calendar.
- **Kept of a calendar**: titles, days and hours, from three months ago to about a year ahead. No places, notes or reminders. It can't be over 5 MB or 2,000 events, and a file whose repeats take too long to work out is refused as a whole: many small rules are as slow as a big one.
