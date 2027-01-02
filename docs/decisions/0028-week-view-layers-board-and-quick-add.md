# 0028 — A week view and calendar layers, a pocket calendar, a task board, and quick add in words

**Decided:** 2026-12-14, v2.0.22. Brings back a week view, removed as unused in v2.0 ("Lighter pages"); the rest of Shared stays as in [0027](0027-shared-apps-are-tabs.md).

## What

**Calendar.**

- **Week** is a third view, beside Month and Agenda, on screens wider than a phone. It shows the hours of seven days, with events side by side where they overlap (`layoutDay` in `lib/calendar.ts`, in Lisbon's minutes, so the 23- and 25-hour days come out right) and the all-day ones in a row on top. There is a line at the time now, and a click on an empty half hour starts an event there. The view picked last is kept on the device (`shared-calendar-view`); a phone that would open on Week shows the month.
- **Layers.** On a computer (64rem up), a sidebar holds a small month (dots on busy days, a click goes to the day) and the group's calendars: one per member, Together, and each followed calendar (Benfica's games, drawn dashed with a ball). A calendar unticked hides its events in every view. Which are hidden is kept per browser and group (`shared-calendar-hidden:<group>`), not on the server: it is how one person looks, not what the group shares. Smaller screens open the same small month and calendars from the period's name.
- **A pocket calendar on a phone.** The agenda gets a strip of the week's days with dots, a line at the time now, "Now" or "in 2h" on the next event, and a + that opens quick add (below). Its More options opens the full form, filled in.

**Tasks.**

- **Board**, from 48rem up, beside List (kept in `shared-tasks-view`). Every list is a column, its open tasks as cards and Done folded under them, with an add field at each column's foot and New list at the end. A card's handle drags it, by mouse, finger or keyboard, within its list or to a place in another. Moving a task to another list now takes `beforeId` too (`moveTaskTo`, `POST /api/shared/tasks/:id/move`); a task named there that has gone meanwhile leaves it at the end. Filters (search in titles and notes, who it's for, when it's due) narrow the cards and count what's left: "22 to do · 2 overdue". While one is on, cards don't move, since a place among some of the tasks means little.
- **Swipe right** on a phone: **Tomorrow**, and, in a group of two, **To** the other one. Each changes the task at once, with Undo putting back what it was (as [0009](0009-undo-instead-of-confirm.md)'s Undo, but for a change already sent). Swiping left still deletes.

**Quick add in words** (`lib/quick-add.ts`), in both apps. "Dinner with Rita fri 8pm" is an event on Friday at 20:00 for you and Rita; "Pay rent every month on the 1st #home" is a task in Home, due on the 1st, repeating monthly. What was read shows under the field as it's typed, each with an × that keeps those words in the title. A task has no time, so "8pm" stays in its title. It runs in the browser, in English, with a few patterns and no server or AI. A name counts only after "for" or "with", so "Call Rita" stays a title, and a line that would be nothing but parts is all title.

## Why

The four ideas picked from the mockups (`poc-images/`): a week to see a busy few days at a glance, the calendars to tell whose is whose, a calendar that fits in a pocket, and all the lists at once. Typing what you'd say is quicker than a form, and on a phone the form is most of the screen. Hidden layers are per browser because the other person shouldn't find their calendar hidden.

Patterns and not a model: what is read is shown before it's added, the same words read the same way every time, it works offline, and nothing typed leaves the device until it's saved.

## Left out

- **A lock-screen widget and reminders.** A web app can't put a widget on the lock screen, and there is no Web Push yet (keys, a subscriptions table, a service worker that shows notifications).
- **An event's place, its map and when to leave**, and **a task linked to an event**: new columns, and an outside maps or routing service.
- **Sections in a list**: a new table.
- **A microphone in quick add**: a phone's keyboard already dictates.
- **Other followed calendars** (holidays in Portugal): only Benfica's games are followed so far ([0026](0026-followed-calendars-checked-daily.md)).
- **Recipes**: none of its mockups was picked.

## What it costs

- Quick add reads English only, and only these patterns. "Lunch at noon on the 3rd" works; "the Tuesday after next" stays words.
- The board shows every task of every list at once. With hundreds, it is a long page to scroll sideways and down.
- On a touch screen, a card is dragged by its handle, as a list's row is: the rest of the card scrolls.
- Undo for a swipe sends a second change; if the other person changed the task in between, Undo puts back yours, not theirs.

**Update, 2026-12-22:**

- **On a phone, the round + is the only way to add an event**, in the month as in the agenda. There were three buttons, two of them opening the form and one quick add. The form is a tap further, in More options.
- **"sat" and "sun" alone are days** at the end of the line, before other words that were read, or beside a time. Until now they needed on, next or every, though quick add's own hint said to write "sat". "See where the cat sat" is read as Saturday: its × puts the word back.
- **Events don't repeat**, so in Calendar "every tuesday" gives the day, stays in the title, and a note says one event is added.
- **Together is every event for the whole group**, however it was saved: new events have a chip per member, so one for both was under both their names and Together hid nothing. Together hides it now, and hiding both people leaves it.
- **Quick add leaves alone what it can't keep whole**: several days ("Trip 27-30 dec", with a hint to set the dates in More options), a repeat other than every day, week, month or year ("every 2 weeks", "every other tuesday"), a fraction ("1/2 kg") and a possessive ("Sunday's roast"). A part of the day after a day goes with it ("fri night"), without becoming a time.

**Revised, 2026-12-23:** quick add changed the most:

- **It reads Portuguese too**, with no setting. A word that is both ("sex", "ter", "set") is a day or a month only beside a time or other Portuguese words.
- **People are read only from an @**, not after "for" or "with".
- **It opens first on computers too**, for every way of adding an event, with the whole form in More options.
- **Several days in a row are read**, as one all-day event. A date beats the weekday beside it, and each end of a time says which half of the day the other is in. "at 8" alone is still 08:00.
- **A day the title needs** ("Sunday roast") is read and stays in the title.

The month is one Tab stop, with the arrow keys inside it, and N adds an event. Reminders and other calendars, left out then, are here now ([0030](0030-groups-and-notifications.md), [0026](0026-followed-calendars-checked-daily.md)). A swipe to Tomorrow moves only that one of a repeating task; a date changed in its form moves them all. Tasks has All lists, with what is due in every list: a Today view had been taken away, and nothing else on a phone showed it.

**Revised, 2026-12-23, events:**

- **Events repeat**, which the update of 2026-12-22 says they don't. One is stored once with its rule, and its dates are worked out as they are read (`lib/event-repeats.ts`). A date changed alone is an event of its own. Moving all of them, or the later ones, to other days makes the dates changed alone start over, and the form says so. The previous release shows a repeating event once, on its first date.
- **They have a place, a link and notes.** Notes had been taken away once.
- **Tasks due are drawn on the calendar**, as a layer to hide like the others. They are never in the calendar link or a file, and a repeating task shows only on its next date.
- **An open page asks whether something changed**, rather than loading everything again (`lib/planner-version.ts`).

**Revised, 2027-01-02** ([0050](0050-plain-forms-and-libraries.md)): a new event opens its whole form, and words are read only for tasks. A followed calendar’s events have no dashes, and Benfica’s have a football for a picture.
