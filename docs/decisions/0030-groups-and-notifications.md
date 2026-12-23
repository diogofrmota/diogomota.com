# 0030 — Groups of up to ten, several each, and notifications

**Decided:** 2026-12-23. Replaces the group of two in [0023](0023-folders-and-a-group-for-couples.md) and "one space per user" in [0006](0006-shared-for-couples.md); changes [0012](0012-calendar-subscription.md), which said the site needs no notifications of its own.

**Why:** a family or a flat plans together as a couple does, and someone in a couple is in those too. And a calendar nobody is reminded of has to be opened to be useful.

**What it is:**

- A group has up to ten people, one for each color, and a person is in up to ten groups (`space_members`). One is open at a time (`users.space_id`), and Planner's pages show that one. A page left open, or a change that waited offline, stays about the group it was made in.
- Planner opens on a group of one's own, made without asking: sharing it is the next step, not the first. Joining another leaves it as it is, unless the user ticks to bring what is in it.
- Web Push, on each device that asks for it, until it is logged out. Before an event (30 minutes, or as chosen), at 9:00 for the tasks due, and what the others changed, once they have stopped for a minute, so nine tasks added are one notification. The server looks every minute (`lib/reminders.ts`).
- The bell counts what the others changed since it was last opened, on every device, with or without Push.
- "Group" in the code, and "space" in the database, the API's addresses and what browsers keep: renaming those would lose changes that wait offline.

**Costs:** a reminder missed by more than half an hour, with the server down, isn't sent. On an iPhone, notifications need the site on the Home Screen. Google, Apple, Mozilla or Microsoft deliver them, encrypted, and see when one was sent. The previous release keeps working through a trigger (`users_sync_space_member`), but only shows the group each person has open.
