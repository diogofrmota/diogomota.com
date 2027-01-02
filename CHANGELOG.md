# Changelog

What changed for the people who use the site, newest first, under the version it went live with. Each deploy also publishes a GitHub Release (`vX.Y.Z`) with its commits. The reasons are in [docs/decisions/](docs/decisions/).

**When you add to this file:** write under `## Unreleased`. In the commit you are about to push, put the version in its place: `## vX.Y.Z — YYYY-MM-DD`. It is the newest tag (`git fetch --tags`, then `git tag --sort=-v:refname | head -n 1`) with one more at the end, or `app/package.json`'s own version if you just raised that. A deploy that fails doesn't use its number up, so the heading stays right for the next try.

## v2.0.54 — 2027-01-02

**Adding things is plainer, and there is less in Trackers’ way**

- **A new event opens its whole form**, with its title, when, who and the rest. The line to write it in words is gone, and so is the Link button. Events that came with a link keep it.
- **Adding a task has four buttons**: the calendar, who it is for, how it repeats and its notes. More is gone. Typing “tomorrow” still works.
- **Benfica’s games have a plain line** in the calendar, not a dotted one, and a football as their picture.
- **Home shows Tasks due only when something is due**, and Fitness there no longer says what the day still needs.
- **Trackers’ libraries have no search field and no Pick for me.** What you’re watching and reading is always by the last change: the last episode seen or pages read comes first, in your profile too.
- **Remove is a bin in the top right corner** of a movie’s, TV show’s or book’s page, beside the ×.
- **TV Time can no longer be imported**, as it closed. Letterboxd still can.

## v2.0.53 — 2027-01-02

**Fitness has Diet, Workout and Stats, and there is less in the way elsewhere**

- **Fitness has three new pages**: Diet, Workout and Stats. What was on Today is in the first two. Old links and Home Screen icons still work.
- **Forgot to log something?** Go to any past day, in Diet or Workout, and add or change anything: meals, water, steps, weight, supplements, workouts and runs. Tap the day’s name to pick a date.
- **Meals**, in Diet: what you ate and its kcal, nothing else. What you ate before is a tap away.
- **A kcal calculator** works out your daily maintenance, and follows the weight you log. Your answers are kept only if you allow health data. Stats shows your kcal each day beside it.
- **Adding a task**: pick its date from a calendar, tap the pictures of who it is for, or press More for everything else. The Today, Tomorrow and Next week buttons are gone, there and when you edit a task. Typing “tomorrow” still works.
- **Tasks is simpler**: no streak, no planning the day and no All lists. It opens on the list you last used.
- **Changing the calendar’s view** no longer leaves the month over the agenda for a moment.
- **Your goals for the year are in your Trackers profile**, each with a progress bar. Trackers has no streaks any more, nor their reminder.
- **Trackers’ tabs** are now TV Shows, Movies and Books.

## v2.0.52 — 2026-12-28

**Confetti, a day to plan, and a brighter Fitness**

- **Confetti when you finish something**: popcorn for a movie, stars for a TV show, pages for a book. Movies are now celebrated too, and you’re told which one of the year it is: “Your 12th movie this year”. If your device is set to reduce motion, there is only the message.
- **Plan my day**, in Tasks: pick what you’ll do from what is due, what is left over and what has no date, all in one go. In the evening it plans tomorrow. One Undo puts everything back.
- **See your day fill up**: “3 of 5 done today”, over your tasks and as you tick them off. Finish the last one and it’s celebrated.
- **A streak for getting things done.** One task a day is enough, and two days off a week, a weekend say, don’t end it. Tap it for your last four weeks, how this week compares and your best day. Only you see it.
- **An evening message, if you want one**: at 20:00, what you did and what tomorrow has. It is off until you turn it on, by your streak in Tasks or in Notifications.
- **Home shows your Planner streak** beside the tasks due, and the site’s icon has the number of tasks due, on devices that can show one.
- **Fitness has new colors**: orange and hot pink where it was indigo, and brighter rings, bars and numbers, in Light and in Dark.
- **A challenge each week in Fitness**, a little over what your own last weeks came to: steps, days that count, distance, water or full days. Don’t want it? Hide it in Choose cards.
- **Small sparks** when you tick off a task or meet one of the day’s goals in Fitness, and confetti for medals, levels and full days there, and at the end of a recipe you cook.

## v2.0.51 — 2026-12-28

**Trackers: more reasons to come back**

- **A streak** of the days you watch or read something, over every library. One day a week without anything doesn’t end it. Tap it for the last four weeks and, if you want one, a reminder at 20:00 when it would end that night.
- **Goals for the year**: how many movies, TV shows and books you want to finish, and whether you’re on track.
- **Tick off the next episode from home**, with Undo, and see your streak there.
- **Cards say how close you are**: “3 left in season 2 · about 2h 20m”.
- **Books keep the pages you read each day**, and say when you’ll finish at your pace.
- **Finishing something is celebrated**: a season, a show, a book, a goal, a badge or a round number of days. Then you’re asked how it was, right where its card was.
- **Badges** in your profile, each with how many more until the next one.
- **Look back on a month or a year**, and share it as a picture. It has only numbers, not titles.
- **Cheer a friend** for what they finished, and see when they finish what you recommended. What is new since your last visit is marked.
- **Hear about it**: a notification when a friend asks to be your friend, recommends you something, finishes what you recommended or cheers you. If you already get notifications, you’ll get these too; turn them off, or on, in Notifications.
- **Pick for me** chooses one of the titles you planned, for the time you have.
- **A friend’s profile shows what they loved that you don’t have**, and what you both loved.
- **For You says why each title is there.**
- Your streak, goals, badges and recaps are only yours: friends never see them.

## v2.0.50 — 2026-12-28

**Fitness: easier to keep up, and more to look forward to**

- **A missed day doesn’t end your streak any more.** Every 7 days that count earn you a rest day, up to 2, and a day you miss uses one.
- **A workout or a run makes the day count**, whatever else you logged.
- **Reminders, if you want them**: in the evening when the day doesn’t count yet, on the days you train, and on Monday with how your week went. They are off until you turn them on, under Reminders on Today.
- **Points and levels** for the goals you meet, your workouts, runs and records. Tap your streak on Today to see how they add up.
- **Milestones, records, levels and streaks are celebrated** the moment you reach them.
- **Look back on your week and your year**, and share either as a picture. Your body weight and supplements are never in it.
- **Ready-made routines**: Full body, Push, pull, legs, Upper and lower, and At home. Add one with a tap, then change what you like.
- **Exercises are suggested as you type**, and counted in reps, weight or time by themselves.
- **A workout tells you when to go heavier**, how long it took, and what was more than last time.
- **Muscles trained**, in Progress under Lifting: the sets each one got in a week.
- **Home shows your streak**, and the next routine on a day you train.
- **Fixed**: setting a harder goal, showing another card or allowing body weight could end your streak and change days gone by. They now start from the day you change them. Removing a supplement no longer takes away from the days you took it.

## v2.0.49 — 2026-12-28

- **A movie’s or TV show’s page also names the friends who want to watch it**, as their profile already did.
- **An account can save up to 100 MB in a day**, photos included. That is far more than a busy day takes, and it keeps one account from filling the server.
- **The front page’s Login button now says “Log in”**, as everywhere else.
- **Fixed**: when two people moved tasks or lists in the same group at the same moment, one of the moves could be lost.
- **Fixed**: the Privacy page now gives the day its words last changed, 27 December.
- **Fixed**: on the Add to Home Screen page, the steps’ headings skipped a level, which matters to people who use a screen reader.

## v2.0.47 — 2026-12-27

- **Fixed**: in Fitness, logging your weight or ticking the last supplement could lose your place when using a keyboard or a screen reader, on a slow device.
- **The front page’s pictures of Calendar and Tasks** are new.

## v2.0.46 — 2026-12-27

**The first minutes in each app are clearer**

- **Trackers’ setup is one screen instead of four**: tap a few posters, then Done, or Skip. It doesn’t start again by itself.
- **A tab with nothing in it says so**, in place of a page of empty boxes.
- **Planner offers to share your calendar once there is something in it**, and says that each person needs their own link.
- **Joining a group says what you’ll share**, and where your own things are if you didn’t move them.
- **Alone in a group, “Leave the group” is now “Delete this group and what’s in it”**, which is what it does.
- **Fitness says that only ticked sets count**, and a workout’s last button is Finish, or Continue later. Before, Done only closed it. One closed with nothing in it isn’t kept.
- **Fitness’s goals are yours to change from the start**, and you can say Not now to body weight and supplements.
- **A TV show’s button says “Mark S1 E1 watched”** in place of “Next episode”, and one added as Watching starts as Not started.
- **Home says what is in each app** while your account is new.
- **Fixed**: “Find something to add” in an empty profile did nothing. A TV show added in Discover could be hidden behind the setup.

## v2.0.45 — 2026-12-27

**Checklists, countdowns and new episodes**

- **Checklists in tasks**: break a task into steps and tick them one by one. Its card shows how many are done. A repeating task starts again with all of them unticked.
- **Count down to an event**: open it in Calendar and choose Pin to home. Home shows the days left under your apps, for you alone.
- **Hear about new episodes**: a notification at 09:00 on the day a TV show you watch, or have completed, has a new episode. If you already get Planner's notifications, you'll get these too; turn them off, or on, in Notifications.
- **Watching the last episode completes a TV show** by itself, with Undo beside it.
- **Completed TV shows are in two parts**: those with more to come, with the day the next season starts when it's known, and those that have ended for good.

## v2.0.44 — 2026-12-27

**Everything opens faster**

- **Going from one app or tab to another takes about half the time**: the next page is loaded before you tap it. That is so from home, between Planner's tabs, and between Movies, TV Shows and Books.
- **Tasks and Calendar draw sooner**, most of all with many tasks or events.
- **The site's own files arrive sooner** the first time you open it, and after an update.

## v2.0.43 — 2026-12-27

- **Fixed**: on a phone, the tab bar’s highlight could stop and start again on its way to the tab you pressed, when the page came quickly.

## v2.0.41 — 2026-12-27

**Fitness: clearer colors**

- **Buttons, tabs and lifting are indigo**, in Light and Dark, in place of the dark green and the lime.
- **Green now only means done**, and red only that something is wrong or will be deleted. Steps are pink, so they no longer look like an error.
- **Each thing you log is easier to tell from the others**, in its card, its ring and its charts.
- **The front page's Fitness picture** shows the new colors.

## v2.0.39 — 2026-12-26

**One tab bar in every app, and more that moves**

- **On a phone, Trackers and Planner have Fitness's floating tab bar.**
- **The highlight slides to the tab you press**, in every app, as it does in Fitness's Progress. In Planner, and between Movies, TV Shows and Books, it moves as you tap, before the page has loaded.
- **An app opens out of its icon** on home, and a page comes in from the side of its tab.
- **Numbers roll and badges pop** when they change.
- **The front page and About come in as you scroll**, and the line under the top bar shows only once you've scrolled.
- **The front page's pictures** of Planner and Trackers show the new bar.
- **Fixed**: on a phone, changing tabs could make the page wider for a moment.
- With reduced motion set on your device, none of this moves.

## v2.0.38 — 2026-12-26

**Fitness: a look closer to Apple's Fitness**

- **Black in Dark, with dark gray cards; light gray with white cards in Light.** What you press is lime, and each thing you log has a brighter color, which its numbers have too.
- **Your goals are thick, colored rings**, one in another, and each day of the week shows its own small ones in place of its number.
- **Each page starts with its name in large letters**, and on a phone the tabs float over the end of the page.
- **A card that's done for the day** has its icon filled in green, rather than the whole card tinted.
- **The front page's Fitness picture** shows it as it looks now.

- **Fixed**: posters and covers in a Trackers search could fill the screen if you came from a friend's link. They are small again, whichever page you come from.

## v2.0.37 — 2026-12-26

**Planner: a new look, with what's next first**

- **Calendar starts with what's on now or next**, then the rest of your day and the days after. On a phone it opens on Agenda, unless you've picked a view.
- **Move an event** to another day or time without opening its form, or drag it on a computer. Undo is beside it. For a repeating event, only that day moves, unless you choose the others too.
- **What's overdue or due today is on top of each list**, and the other person's ticks show within seconds, with their face.
- **Cook from a recipe one step at a time**, in large text with large buttons. The times in a step become timers, which are still right after a reload. Keep the page open to hear them. The recipe you're cooking is on top of the list until you finish.
- **Notifications open what they're about**: the event, the task, the list or the recipe.
- **Group settings are shorter**: your group and its people, the invite link, and the rest folded.
- **Two people at once**: if you both change the same thing in a task, a list's name or the group's name, you see both and choose. Before, the last to save won.
- **What you type in a form is kept** if you go back or the page reloads, until you save it.
- **Calendar, Tasks and Recipes work alike**: the same + on a phone, the same bar, and the same messages when something is empty, offline or didn't load. Text at twice the size fits.
- **Someone new in a group** sees only what changed since they joined.
- **The front page's pictures** of Calendar, Tasks and Recipes show them as they look now.
- **Fixed**: saving an event opened from the search could crash the page. A quick double tap on Save could delete a new recipe, and one on Add sent its ingredients twice. A day moved in a repeating event was said to be deleted. Repeating events starting on the night the clocks change had the wrong length. A calendar that didn't load said nothing was planned. Undo could overwrite what the other person had changed since.

## v2.0.36 — 2026-12-24

- **The front page's Fitness picture** shows the app as it looks now.

## v2.0.35 — 2026-12-24

**Fitness: a new look, with the next set first**

- **A workout opens on your next set**, with − and + for the weight and the reps, or the seconds, so you can log a set without the keyboard. Tick a set at another weight and the sets still to do take it too.
- **Finished exercises fold to one line**, and you can finish early without the sets you didn't do, with Undo.
- **The rest timer has its own place** below the sets, and follows you to the other pages while it runs. Tap it to go back to your workout.
- **Today starts with what you're in the middle of**: your workout, or a race waiting for its result. Then your day against your goals. It is about a quarter shorter on a phone.
- **Undo is beside what you changed**, and takes back all of several quick taps.
- **What you type in a form is kept** if you go back or the page reloads, until you save it. Body weight and supplements are never kept this way.
- **Running** has your next race, your expected times and every run in one short page, and shows what you just saved, with your pace against your goal.
- **Progress is shorter**, says what each number is compared with, and its charts tell a goal met from one missed without needing the colour.
- **Fixed**: tapping twice on Save logged a run twice, or started two workouts. A workout that went past midnight lost its Continue. The rest timer went on after its set was undone. A second quick tap on Remove set lost a set for good. With large text, there was no room to type the weight and the reps.

## v2.0.34 — 2026-12-24

- **The front page's pictures** show the apps as they look now.

## v2.0.33 — 2026-12-24

- **Security updates** to packages the site is built with: semver, cross-spawn and minimatch. Nothing looks or works differently.

## v2.0.32 — 2026-12-24

**Trackers: a new look, with what you're in the middle of first**

- **Watching and Currently Reading are cards**, with a bar for how far you are and what is left. One tap ticks the next episode, updates your page or finishes a movie. Shows waiting for an episode come after the ones you can watch now.
- **Less in the way**: search and sort are one row, so your posters start about 90 pixels higher on a phone, and rows of posters run to the edge of the screen.
- **A title's page starts with what you came to do**: add it, tick the next episode or update your page. Then the synopsis and where to watch it. Remove is at the end.
- **Seasons open to their episodes**: tap the last one you watched, or Whole season, to catch up.
- **Books move a page, 10 or 25 at a time**, saved as you tap. You can still type the page or a percentage.
- **Undo is beside the progress** when you change an episode or a page, and brings back the days you watched the episodes too.
- **The order stays still while you tick**, so tapping twice in the same place is for the same show.
- **Text at twice the size fits**, and offline or when something fails to load, each page says so once.
- **Discover opens on what is trending**, as large cards, and what a friend recommends shows as a message from them.
- **Search shows movies, TV shows and books the same way**, one to a line.
- **Your profile starts with you**: your covers, your numbers and what you're on now. Friends and their activity, now with posters, come after, or beside them on a computer.
- **The first steps, importing, empty pages and loading** are redesigned too.

## v2.0.31 — 2026-12-24

**Fitness: goals for everything you keep**

- **Today shows how the day is going**: steps, water, supplements and your weigh-in against their goals, and the days in a row with at least half of them met. Today only adds to the row; it can't end it before midnight.
- **Steps are back**, typed in, with a goal. What you logged before is there again. Hide the card in Choose cards if you don't want it.
- **A goal weight**, up or down, and how far along you are. It is kept only if you allow body weight and supplements, and deleted with them.
- **A goal for the week**: how many workouts, and how far to run.
- **Goals for your lifts**: a weight for some reps, a number of reps, or a time, by a day if you like. Renaming the exercise takes its goal along.
- **Races**: plan a casual or an official one with the time you're aiming for, see the days left, and log how it went. Your last runs say what time you could expect.
- **Every run can have a goal pace**, in minutes a km, and says how much faster or slower you were.
- **Workouts has two sides**, Lifting and Running. Lifting suggests the routine you did longest ago, and a workout's sets are bigger to tap at the gym. Running has your next race, your results and every run.
- **Progress has a number for everything**, by week, month, year or all time, next to the period before, with a calendar of the days that counted. Habits, Lifting and Running have the charts, each with its goal.
- **Milestones**: workouts, distance, weight lifted, days in a row, races and goals reached, and how far the next one is.
- **A new look**: a colour for each thing you keep, bigger numbers, and more room on a computer.
- Everything new works offline, and is in Download my data.

## v2.0.30 — 2026-12-23

**Planner: groups and notifications**

- **Up to ten people in a group, and up to ten groups each**: one with your partner, one for the family, one for the flat, each with a name, a calendar, tasks and recipes of its own. Planner opens on a calendar of your own right away, and you share it when you like. Joining another group leaves your things where they are, unless you choose to bring them.
- **Notifications**, even with Planner closed: before an event (30 minutes, or as you choose), in the morning for the tasks due that day, and when the others change something. Turn them on for each device in Notifications, behind the new bell, which counts and lists what you haven't seen. On an iPhone, add the site to your Home Screen first.
- **Your phone's calendar has all your groups**, with an alarm before each event. Other people's events start with their name ("Ana: Dentist") and don't make you busy.

**Calendar**

- **Events repeat**: every day, weekday, week, 2 weeks, month or year, or on the days you choose, for ever or until a date. Change or delete only one, that one and the ones after it, or all. Quick add reads it too ("Yoga every tuesday 6pm").
- **Tasks due are on the calendar**, on their day, to tick off there. Hide them like any other calendar.
- **Search every event**, past and to come, by its title, place or notes.
- **Events have a place, a link and notes**, and can have a time zone of their own, for trips: the calendar stays on Lisbon time and says the time there too.
- **What the others change shows by itself** in an open calendar, within about 20 seconds.
- **An event's form keeps what you typed**, after Escape or a reload too. If someone moves or deletes the event meanwhile, it says so and stays open.
- **Today is one tap away in every view**, and dates show their weekday and can be picked from a small calendar.
- **A day whose events are hidden says so**, instead of "Nothing planned."
- **Follow any calendar**: paste the link of a Google, Outlook, Apple, school or club calendar in Group settings. Its events show for everyone, are checked every day, and go when you remove it. Portuguese national holidays are a tap away too.
- **A Benfica game on All day gets its kickoff back** once the hour is known, and a title or time you changed stays until the game itself moves.
- **It works without a connection**: what you add, change, move or delete is kept and sent later.
- **Quick add on computers too**, with its warning when two events clash. The whole form is in More options.
- **Quicker with a keyboard**: N adds an event, and a month's days are one Tab stop, with the arrow keys to go between them.

**Quick add, in Calendar and Tasks**

- **It reads Portuguese as well as English**, in the same field: "Jantar sexta às 20h30".
- **It gets dates and times right**: "fri 5 feb" is 5 February, "9am to 5" ends at 17:00, "at 8 tonight" is 20:00, and "Trip 27-30 dec" is one event of four days.
- **It leaves your titles alone**: "Turn the heating on" keeps its "on". People are read only from an @, so "Birthday present for Rita" isn't Rita's to do; "@Rita" is.

**Tasks**

- **All lists** shows what is due in every list, on phones and computers, and searches all your tasks.
- **Tasks repeat as you need**: every 2 weeks, on weekdays, or on the days you choose, also in words ("Gym every mon and thu").
- **Swiping a repeating task to Tomorrow moves only this one**, and one ticked offline counts for the day you ticked it.
- **New tasks go to the top of the list**, where you type them. On the board they go to the end.
- **A deleted list can be put back** after Edit lists is closed, with all its tasks.
- **Done tasks say when they were done**, the last one first.
- **Links in a task can be tapped**, and a task's form keeps what you typed if you close it before saving.
- **Tasks uses much less data** while it is open.
- **Adding a task to another list doesn't take you there.** "#bills" says where it went, with a link.

**Recipes**

- **Import a recipe from a link**: most recipe sites work, and you check it before saving.
- **Send the ingredients to a task list**, in the amounts for the servings shown.
- **Tick off ingredients as you cook.** The ticks and the servings stay after a reload or when the phone locks.
- **Two people can edit the same recipe**, the ingredients too, and both changes are kept. If you both change the same line, it shows you theirs and keeps yours.
- **Deleted recipes wait in a bin for 30 days**, with their photos.
- **The ingredients come first on a phone**, under a low photo.
- **Photos upload faster**, made smaller on your device first. iPhone (HEIC) photos work in Safari, and other browsers say what to do.
- **A new recipe asks how many it serves**, instead of saving 4. A group can keep 2,000 recipes and 1,000 photos.

**Movies, TV Shows and Books**

- **When the next episode airs**: "S2 E6 airs on Friday 8 January". Next episode only offers what is out, and one tap on the poster marks it watched.
- **Where to watch a title in Portugal**, on its page.
- **One search for movies, TV shows and books**, the best known match first.
- **Stopped**, for what you gave up on. It keeps how far you got, and friends aren't told.
- **The day you finish something is saved**, to change or clear. Only you see it.
- **Search and sort your library.**
- **Bring your movies and shows from Letterboxd or TV Time**, in Profile. You check what was found before anything is added.
- **Trackers opens where you left it**, and going to Books and back keeps you in Library, Discover or Profile.
- **Hours watched use each episode's own length.**
- **Books**: set the number of pages right, follow an e-book or audiobook by percentage, undo a wrong tap on Want to Read, and add a book yourself however many you have.
- **The setup guide starts with movies when opened from Movies.**

**Friends**

- **Recommend is back, and private**: send a title or a book to the friends you pick, with a note. Only they see it.
- **A thumb up or down** on what you've started, which your friends see.
- **People find you only by your exact username or your link.** Searching by name is gone.
- **Block someone**; they aren't told. Someone you decline can't ask again for 30 days.
- **Hide a title or a book from friends.**
- **Profile starts with your friends** and what they did, many titles added together are one line, and books open too. Closing a title goes back to the profile it was opened from.

**Fitness**

- **A rest timer** that starts when you tick a set off, and goes on through a reload.
- **Continue workout** goes on with the one you haven't finished, instead of starting a second.
- **Exercises in body weight or time**: pull-ups in reps, planks in seconds.
- **Renaming an exercise keeps its history and records.**
- **More reps at the same weight is a record too.** A set ticked without reps asks for them, and Remove set has Undo.
- **Charts for runners**, a fastest pace for each distance, and runs of over 59 minutes typed in minutes.
- **Training comes first on Today, and you choose the cards.** A change in body weight has one colour, up or down.
- **Steps are gone**: a website can't read your phone's count. What you logged stays in Download my data.

**Everywhere**

- **Home shows your day**: the events still to come, the tasks due and the next episodes, each a tap away.
- **The theme follows your phone**: Automatic, in Account. If you already have an account, yours stays as it is until you pick it.
- **Changes on a bad connection are kept in every app**, Books and Calendar too, however many. Each app says how many are waiting, and Home sends them if you don't open the app again.
- **A change made offline is only ever saved for whoever made it**, also when someone else logs in on the same device.
- **Download my data says which devices get notifications**, and the privacy page says that changes not sent yet stay on a device after you log out, unless you delete them.
- **Undo stays for 10 seconds**, and Ctrl+Z (Cmd+Z) does it too.
- **Fields and switches are easier to see**, no label is cut off on small phones, and the page for something you can't open offline has Home and Try again.

**Behind the scenes**

- Every Sunday the newest backup is restored as a test, and every browser test runs, on a phone's screen too.
- Each new version is started and tried before it goes live. A deploy never touches the database server, and a rollback the database can't run is refused.
- A calendar file that would take too long to work out is refused, so it can't hold the site up.
- The code is under a licence: all rights reserved.

## v2.0.29 — 2026-12-23

- **The privacy page says everything it should.** Why each thing may be kept, your rights and how to use them, the CNPD if you want to complain, and what goes to the United States: Resend keeps account emails there, not in the EU as the page said. Server logs, contact messages and the calendar link, which shows both partners' events to whoever has it, are on it too, and the shopping list is gone.
- **The old shopping lists are deleted.** Recipes stopped showing them, but their lines were still kept (`038_delete_shopping_list.sql`).
- **Fitness asks before it keeps your body weight and supplements**, since they can say something about your health. If you logged them before, they are hidden until you allow it or delete them. Health data, under Today, takes it back and deletes them.
- **Download my data has the photos too**: a zip file with your profile picture, your recipes' photos and everything else.
- **Sign up says which is taken**, the username or the email, and keeps the password you typed. Trying another username no longer counts towards the limit.
- **Changing your password keeps you logged in** on the device you're using, and logs out the others. An email tells you when it was changed or reset.
- **Forgot your password before confirming your email?** You can reset it now, which confirms the email too.
- **A device logged out from another one forgets what it kept** to open offline, the next time it is online.
- **Logins that ended are deleted within an hour or so**, with their IP address and browser. They were kept for good. Activity goes after 60 days, on time.
- **Harder to guess or misuse**: wrong passwords are limited per account too, an IPv6 network counts as one, links to a new email are limited per address, and messages to Diogo can't use up the emails that password resets need.
- **The link to a new email says what it did** when you open it logged out.
- **The page between logging in or out and the next one** looks like the rest of the site, and has a way on if something fails.
- **Back closes a popup in Account**, instead of leaving the page and losing what you typed.
- **The front page shows the apps.** Screenshots of Planner, Trackers and Fitness take the place of the small icons and ticked lines, and its words say what is here: a planner for couples, trackers and a fitness log. Page titles and descriptions say who and what too, for search results. Privacy and Report a bug are in the website's footer.
- **An app opened from Home opens offline.** Only pages loaded by their address were kept on the device; now every app you open is.
- **Logging out keeps what wasn't saved.** With changes made offline still waiting, Log out says so, and you choose to keep them for your next login or delete them. Someone else's on the same device are never touched.
- **Both made a group? Join the other's.** Alone in yours, you can join your partner's with their invite, and your events, tasks and recipes come with you. Before, you had to delete your group first.
- **New seasons of a show you completed show up.** It goes to the top of your Library, under New episodes, until you watch it or say you've seen it. Before, they were counted as watched.
- **A form that can't be sent keeps what you typed**, and says so, also when the site was updated while it was open. A form open during a deploy now goes on working after it.
- **Add to Home Screen, on Android too**, and on a page of its own: from Home and from Account, which also has Report a bug, as do the error pages.
- **Quick add understands more**: "7.30pm", "8 p.m.", "the day after tomorrow", "the day before Friday", "a week from Monday".
- **Recipes scale right**: 1.500 g doubled is 3000 g, not 3 g, and both parts of "1 lb 2 oz" or "200 g - 250 g" are scaled.
- **Lifting your finger after a long press** on a poster no longer presses what opened under it.
- **Planner's settings no longer say your data is encrypted**, which it isn't beyond the connection: they say who can see it. The email about a changed address links to Report a bug, which works logged out.
- **Trackers, not Shows**, everywhere the old name was left.

## v2.0.28 — 2026-12-23

- **The apps open on a bad connection, and during a deploy.** A page kept on the device shows when the server hasn't answered after 4 seconds, or when only the proxy answers (502, 503 or 504); before, only with no connection at all. One that isn't kept waits, as before.
- **Trackers loads about a quarter less code**: 236 KB instead of 336 for Movies, 240 instead of 330 for Books.
- **Home's counts are up to date when you come back to it**, rather than as they were when it was opened, which in the installed app could be days before.
- **A delete is sent when you leave the app.** One waiting for its Undo is sent as the app is put away or the screen locks; before, closing the app within those 5 seconds could lose it. Back in the app, that Undo is gone; a ticked task's stays.
- **A tap on the tab that is open goes to the top** of its view.
- **Smaller things.** What stops offline changes is said inside the app, in its look, with ‹ Home still there. The initials in the top bar come from your name in every app, as on home. Home's Privacy and Report a bug are easier to tap. Planner's welcome no longer promises a shopping list. A phone's tab bar in Tasks no longer slides off the screen when a list past the edge has tasks due.
- **You stay logged in as long as you use the site.** Opening it on home, as the installed app does, didn't always renew the login on the device, so it could end 30 days after logging in, however often you came. It now lasts 30 days from the last day you used it.
- **Friend requests are easy to find.** They are at the top of your profile, under your name, and the Profile tab counts them in Movies, TV Shows and Books, until you answer.
- **Changing your email is safer.** The old address, if it was confirmed, is told once the email has changed, and password reset links sent to it stop working. Changing or resetting your password cancels a new email that was asked for before it.
- **Leaving a group ends its open invites.** When someone leaves, or deletes their account, invites that weren't used stop working; whoever stays can send a new one.
- **When an email can't be sent, Account says so.** Changing the email said the link was on its way even when it wasn't, and Send it again showed an error page.
- **Recommendations go with the friendship.** Those of someone who is no longer your friend aren't in Discover or counted on home, unless you become friends again.
- **Smaller fixes.** Your profile loads once when opened, not twice. Text with a character that can't be saved, and an event in the year 0, are refused with a message instead of "Something went wrong".
- **Saving no longer undoes what the other one changed.** With a task or an event open in both phones, Save sends only what you changed: a new title keeps the time they moved it to. If you both changed the same part of an event, it says so, and saving again puts yours.
- **A deleted event stays deleted.** Leaving or reloading the page before its Undo had gone brought it back.
- **A calendar left open overnight is on the new day**, and so is Tasks: an event added in the morning went on yesterday. After quick add on a phone, the list under the month shows the day of the new event.
- **A month not loaded yet says so**, instead of "Nothing planned.": Loading the month…, or, offline, that it isn't on this device yet.
- **Together hides and shows what is for both of you**, also when it was added by choosing each person, as every new event is.
- **Clear done** deletes the tasks shown in Done, with Undo. One the other ticks off meanwhile stays.
- **A monthly task on the 31st stays on the 31st**: after 28 February it is due on 31 March, not on the 28th for good. One that had moved to the 28th already needs its date chosen again.
- **Quick add keeps what it can't read whole in the title**: "Trip 27-30 dec" (with a hint to set the dates in More options), "Water plants every 2 weeks", "Buy 1/2 kg butter", "Print Friday's tickets". "Drinks friday night 9pm" is Drinks, on Friday at 21:00.
- **A task's change whose answer is lost on the way is sent again**, once and for all, instead of being said to be undone when it had been made.
- **Two people can edit the same recipe.** Saving an edit changes only what you changed in it; before, it put everything else back as it was when you opened it. The form says when the recipe has just been changed on another device. Routines and runs save the same way.
- **What you type in a workout is saved however you leave it**: Back, Escape, another app, or loading the page again. Before, a weight still being typed was lost. An exercise removed just before closing the workout is always removed.
- **Changes wait while the server is down or you've been logged out.** They were undone; now they're tried again until the server answers, or kept on the device until you log in again. A recipe the server refuses is back in its form with what you typed.
- **What the other one changed shows after a quick change of yours.** Changing something while the app was still loading stopped the loading for good, so theirs stayed out of sight until the next time you came back.
- **The screen stays on** while a recipe or a workout is open, where the browser can.
- **Recipes scale both amounts** in `450g/16oz flour` and `2 cups (480 ml) milk`, and read `1-1/2 cups` as one and a half.
- **Recipe photos**: removing one is kept offline and no longer flashes back, and choosing more than fit says how many are added.
- **Fitness on a phone**: the Reps field of a routine is no longer under the arrows, and a tap outside a form no longer closes it once something is typed. A workout's day can't be in the future, and 22.4 kg again is no longer a record over 22.4 kg.
- **A finished book can go back to Reading**, at the page it was on if it was finished by a stray tap, or at the start. Before, Reading did nothing on it, and the way round through Want to Read lost the page.
- **Search in Movies and TV Shows finds what is there.** It asks TMDB for the tab's kind alone, rather than for both and leaving out half: "friends" in Movies said No movies found. A year at the end works too: "dune 2021".
- **Discover's lists are what they say.** Coming Soon has only movies first in cinemas from tomorrow on, for the next half a year (it had Spirited Away and It's a Wonderful Life). TV's Popular and genres have no talk shows, news, reality or soaps, which have an episode every day and so filled them, and the guide a new account gets.
- **A title in your library opens offline** with its status, progress and seasons, so the next episode can be ticked off without a connection; the rest of its page loads once connected. Before, it stayed on grey lines.
- **A change to a book that can't be saved is undone on screen**, and says so. Before, the new page stayed there with the error over it, and went back later without a word.
- **Add a book yourself starts with the title you searched for**, and a tap outside it no longer closes it once something was typed.
- **Discover is ready after a deploy.** The server loads its lists soon after it starts, one at a time, so the first person to open it doesn't wait for TMDB or Open Library. A request to Open Library that fails in passing is tried once more, and one that fails is logged with why, never with what was searched.
- **One title gone from TMDB no longer keeps the rest of a library from being refreshed** (new seasons, posters, lengths).
- **Restoring a backup works again.** `infra/restore.sh` stopped right after its own safety dump whenever the pictures or photos couldn't be archived, which was every time: nobody has added a recipe photo yet, and that counted as a failure. It is a note now, and `infra/backup.sh`'s exit status tells a missing database dump (1) from missing pictures or photos (2), which a restore doesn't touch.
- **A deploy that goes wrong puts the site back.** `infra/deploy.sh` waits until the new version is healthy, and otherwise starts the previous one again and fails; `.env` only ever names a version that worked. It dumps the database before migrating, tests the nginx config before touching anything, and installs `infra/crontab`: the daily backups decided in November had never been switched on, and ran every 3 days. A rollback to an image still on the server works without Docker Hub.
- **nginx 1.30.9 and Postgres 16.16**, with their security fixes. `docker-compose.prod.yml` names their exact versions now, and a deploy moves the server to them; before, it stayed on October's builds. One that doesn't start is swapped back for the old one.
- **A check every morning** (`.github/workflows/daily-check.yml`, `infra/check.sh`): the containers, the newest backup, the crontab, the certificate, the disk, and the site from outside. GitHub emails when it fails; until now nothing said when a backup did.
- **The app's errors outlive a deploy.** `logs/app.log` on the VPS keeps the last 14 days, readable only by `deploy`; before, each deploy deleted them. A failed deploy no longer prints the app's log in its public run.

## v2.0.27 — 2026-12-22

- **What is due is shown where it is.** A list in Tasks says on its chip how many of its tasks are due today or before (yours or nobody's, in red once one is overdue), and Planner's Tasks tab says how many in all, in Calendar and Recipes too, as home's icon does.
- **One button adds an event on a phone**, the round +, on the day picked: quick add, with the whole form in More options. The + in the toolbar and Add event beside the day are gone there. The month's bars are all as wide as their day again: those with short titles were half as wide, on its right.
- **Quick add reads "sat" and "sun"** where a day would be said ("Haircut sat 11am", "Cinema sat"), not in "sun cream" or "in the sun". In Calendar, "every tuesday" stays in the title and a note says events don't repeat, rather than being taken out and adding one without a word. An event on all that day is named, instead of "You're free then".
- **A recipe's form keeps what is typed** on the device until it is saved: closed, or loaded again, it opens with "Your draft from before" and Start again. A draft of an edit goes only over what was changed in it, and says if the recipe has changed since. A tap outside a form (a recipe, an event, a task) no longer closes it once something was typed.

## v2.0.26 — 2026-12-22

- **Ticking off tasks no longer moves the list under your finger, and has Undo.** Ticked tasks stay where they are, crossed out, until 2 seconds after the last tick, then leave together. Before, each left after half a second and the ones under it moved up, so a quick second tap could tick the wrong one. The message then says what was ticked, with Undo, which puts the tasks back in their places; for a repeating task it says when it's due next, and Undo puts its date back.

## v2.0.25 — 2026-12-22

- **Shared is called Planner** ([docs/decisions/0029](docs/decisions/0029-shared-is-planner.md)), with the same logo, on home, the front page, in the top bar and wherever the site names it. Its addresses follow: `/planner` (opens Calendar), the group's settings at `/planner/settings`, the API at `/api/planner`, and `/#planner` on the front page. `/shared`, `/couples` and `/api/shared` redirect there. Calendar, Tasks and Recipes keep their addresses, and calendar subscriptions and invite links don't change. In Download my data, `shared` is `planner`.
- **Planner's gear is on the right of the top bar**, just before your picture, rather than beside ‹ Home.

## v2.0.24 — 2026-12-22

- **Posters and covers are kept on the device.** The service worker keeps TMDB's posters and Open Library's covers once fetched (the latest 800, deleted on logout), so the library's posters show at once on every visit, and offline, instead of being loaded again; Open Library's covers came through a redirect that was never cached and expired within hours. `/sw.js` has its own Content-Security-Policy, which lets the worker connect to those image hosts (pages still can't).
- **A book's panel works as a title's in Shows.** Remove is under the shelf, as Remove is under a title's status; once removed, Add to your shelves shows at once, saying so with Undo. Edit details is gone, and so is the form behind it. The facts say the year alone: `1965 · 400 pages`, not First published 1965. Books' Library has no search, as Shows' has none. Show all is centered under its grid in all of Trackers' libraries.
- **Trackers' profile and Discover say less.** Your profile's heading is your name (a friend's already was), without My profile, Visible to accepted friends or Edit profile in Account. For You in Discover has no line under its heading.

## v2.0.23 — 2026-12-14

- **Tasks as a board, and in words.** From a tablet up, **Board** shows every list as a column of cards, with Done folded under each. A card is dragged within its list or to a place in another, with a mouse, a finger or the keyboard. Filters search titles and notes, and pick who a task is for and when it's due: "22 to do · 2 overdue". A task can be written in words, in the list or a column: "Pay rent every month on the 1st #home" is due on the 1st, repeats monthly and goes in Home. What was read shows under the field, each with an × to keep those words, and a # offers the lists. On a phone, a task swiped right offers **Tomorrow** and **To** the other one, each with Undo.

## v2.0.22 — 2026-12-14

- **A week in the calendar, and calendars to show or hide** ([docs/decisions/0028](docs/decisions/0028-week-view-layers-board-and-quick-add.md)). Calendar has **Week** again, beside Month and Agenda, on screens wider than a phone: the hours of seven days, events side by side where they overlap, all-day ones in a row on top, a line at the time now, and a click on an empty half hour starts an event there. The view picked last opens next time. On a computer a sidebar has a small month (dots on busy days; a click goes to the day) and the group's calendars, one per person, Together and Benfica's games (dashed, with a ball), each with a tick to hide it in every view; smaller screens open them from the month's or week's name.
- **A pocket calendar on a phone.** The agenda has the week's days in a strip over it, a line at the time now, and "Now" or "in 2h" on the next event. A + writes an event in words: "Dinner with Rita fri 8pm" shows Friday, 20:00 – 21:00 and who, says whether you're free then, and adds it; **More options** opens the full form, filled in.

## v2.0.20 — 2026-12-14

- **Shared's apps are its tabs** ([docs/decisions/0027](docs/decisions/0027-shared-apps-are-tabs.md)). Shared on home opens Calendar, with **Calendar**, **Tasks** and **Recipes** as tabs: along the bottom of a phone, in the top bar on a computer, as Fitness's are. There is no page of blocks to go through any more (`/shared` opens Calendar). The group's settings are a gear beside ‹ Home; they say the group is private, and their ‹ Shared goes back to the app they were opened from.
- **One profile for all of Trackers.** The Profile tab is the same in Movies, TV Shows and Books, with no Movies | TV Shows | Books tabs over it: six numbers (movies watched, TV shows completed, episodes and hours watched, books finished, pages read), then rows of covers, each one row that scrolls sideways, of shows and books together: Watching & reading, Favourites, Up next and Finished (on a friend's, You both want to watch first). Friends' activity has their watching and their reading. Trackers' Movies | TV Shows | Books tabs are their names only, without icons.
- **Movies' Library has no Watching section unless a movie is being watched.** A movie is mostly watched in one go; Watching is still one of its statuses.
- **Discover and the library's titles load less, and faster.** The server keeps Discover's lists (TMDB's and Open Library's) for 12 hours, then still answers with them at once while it loads new ones behind them, for up to a week, so nobody waits on TMDB or Open Library for them; a title's recommendations for a day, a book's page for a day, a search for an hour. The browser keeps Discover's lists for 6 hours, on the device too, so they show at once after a reload (and offline), and a title's or book's page shows its last copy at once (for one in the library, after a reload too) while it loads again.
- **New logos and icons reach every device.** The service worker kept the apps' logos and the icons for good once fetched, so phones still showed Calendar's and Shared's old ones. Its cache is now `diogomota-offline-v5`, which deletes every device's copies on its next visit, and logos and icons are fetched again behind the cache every time, so a new one shows from the next visit without another bump. Movies (`/movies`) is kept for offline use too, as TV Shows is.
- **The calendar on a phone shows what is on each day.** A day of the month has its first two events, each a short bar in its people's colors with its title in it, fading out where it doesn't fit, then `+1`; a tap on the day still lists them all under the month. Invite your partner's × has a corner of its own: Share invite link no longer sits under it.
- **Recipes' welcome is one big block in the middle of the page**, rather than a small one on the left.

## v2.0.19 — 2026-12-12

- **Benfica's games are followed, not imported once.** In the group's settings, **Benfica games** turns green with a tick once pressed: its games to come go into the calendar, and the server checks them again every day, so a game moved to another day or hour moves in the calendar, a new one is added and one called off goes. Pressed again, the games to come leave the calendar (the ones played stay), with Undo. Each game's event knows which game it is, so none is there twice, and games imported before are recognised. Migration `034_calendar_imports.sql` adds `calendar_imports` and `events.source_id` (only added: the previous release keeps working). The group's settings are tidier: **Share invite link** is under the members (no Invite your partner card), the calendar and invite links have a copy icon on their right in place of Copy link, and **Leave the group** is a button in the middle under the cards. Shared's lock says "Private group, data stored is encrypted."; Recipes is "Save your favourite recipes".
- **Fitness's Today, reordered and greener.** Body weight, supplements, training, water and steps, in that order. A card turns light green once it's done for the day: the water's or the steps' goal met, the weight logged, a workout with every set done (or a run), every supplement taken. Logged, body weight folds to a line: its weight and the change since the last weigh-in, red up and green down; with every supplement taken, Supplements folds to its name. Either opens with a tap. Steps has buttons as water has: −500, +500 and +1,000. A supplement is its name only: the dose is gone from the form and the list (its column stays, unread, for a later contract migration).

## v2.0.18 — 2026-11-30

- **Trackers has three tabs: Movies, TV Shows and Books.** Movies (`/movies`) and TV Shows (`/shows`) are tabs of their own over Library, Discover and Profile, in place of a TV Shows | Movies switch under a Shows tab; switching between them keeps the view you're on, and Trackers on home opens on Movies. Discover's search field is typed into where it is (in Movies, TV Shows and Books): its results take the lists' place, with no popup, and clearing it (or Escape) brings the lists back. A title's page has TMDB's logo right under More like this, with no line and gap between them, and can't be pulled down past its top (where a phone still bounces, the poster's blur shows above it, not a white band). **Recipes is one page**: no Favourites, no shopping list and no bottom bar; old links to `/recipes/favourites` and `/recipes/shopping` open the recipes, and home no longer counts lines to buy (the shopping API and its data are kept). On **Shared**, "Private group: only you and your partner." and **Group settings** are in the middle, Group settings a pill like home's Account settings.

## v2.0.17 — 2026-11-30

- **A title opens as a page of its own.** In Trackers, a show, movie or book fills the whole screen when opened (with its content in a column in the middle on a computer), instead of a popup over the view with the page showing around it. A title in the library has **Favourite** and **Remove** side by side under its status, half each, so removing it no longer means scrolling to the bottom (Undo is still offered). **Planned**, **Watching** and **Completed** each have their own colour (amber, blue, green), on the status, the Add to Library buttons and the posters' chooser, and each plays its own short move when chosen: Planned's bookmark drops in, Watching's play button spins up, Completed's tick pops in with a bounce (nothing with reduced motion). Gone: **Recommend to a friend** on a title (a friend's recommendations still show in Discover), and the search box in Shows' Library.

## v2.0.16 — 2026-11-30

- **Home is three apps: Shared, Trackers and Fitness** ([docs/decisions/0025](docs/decisions/0025-three-apps-on-home.md)). No folders: **Fitness** is on home itself; **Trackers** is Shows with Books as its other tab (Shows | Books over the views, Trackers in the top bar), in place of the Shows and Books icons; **Shared** (For Couples before) opens `/shared`, its Calendar, Tasks and Recipes as blocks with what is waiting in each, and Group settings; its apps have ‹ Shared in their top bar. Old folder links go to their app, and an invite opens Shared. The CI jobs have names that say what they run: **Lint, typecheck & unit tests**, **Integration tests** and **End-to-end tests** (in a deploy, under **Tests**, beside **Build and scan the image**, **Push the image and release** and **Deploy to the VPS**).

## v2.0.14 — 2026-11-23

- `033_recipes_without_owner.sql` deletes the recipes and shopping lines that had neither a group nor a user (left by an image older than v2.0.2 deleting an account), which nobody could see, and queues their photos' files for removal.

## v2.0.13 — 2026-11-23

- `032_task_assignee_id.sql` drops tasks' single-assignee column (a task's people have been `task_assignees` since 021), and a rollback to an image older than v2.0.11 no longer works.

## v2.0.9 — 2026-11-23

- **The contract migration** (`030_contract.sql`, [docs/decisions/0004](docs/decisions/0004-expand-and-contract-migrations.md)): the database drops what no release reads any more: events' notes, the passwords' copies in `users` (`password_hash`, `password_changed_at`, and the trigger that kept them in step with Better Auth's accounts), `password_resets`, the old 1–5 ratings of titles and the first Benfica app's fixtures. Nothing changes on the site; a rollback to an image older than v1.2.17 no longer works.

## v2.0.5 — 2026-11-22

- **Lighter pages, a bounded upload, less old code.** Each page loads only the styles it uses (`cssChunking: "graph"` in `next.config.ts`): every page used to load every app's CSS, about 190 KB; now `/login` loads 23 KB, the front page 74 KB and the apps 46–69 KB. A profile picture's upload is counted as it is read, as a recipe photo's is, so one sent without a length is held to 20 MB too. In the delete-account form, **Download your data** is a plain download, so opening the form no longer runs the export in the background. `/robots.txt` and `/sitemap.xml` exist (they were 404s). Gone: the calendar's old week and day views' styles and layout, and other styles, icons, types and helpers nothing used.

## v2.0.4 — 2026-11-22

- **A new icon, and folders that open like a phone's.** The site's icon (the browser tab, the Home Screen, link previews) is a bubbly "dm" on a coral-to-pink tile, in the apps' icons' style, in place of `>_`. A folder on home grows out of its tile into its popup and shrinks back into it, with its apps there from the start rather than coming in one by one. In Safari, a folder's small icons sat too low, and For Couples' third ran off the bottom of its tile; they now sit two to a row from the top, the same distance from every edge. On the front page, **How to add to Home Screen** is **Add to Home Screen**, and a few lines are shorter.

## v2.0.3 — 2026-11-22

- **A top bar with ‹ Home** ([docs/decisions/0024](docs/decisions/0024-a-top-bar-with-home.md)). The apps and the pages around them have a bar at the top: ‹ Home on the left (to your profile and folders, or the front page logged out), the app's name in the middle, and your picture on the right, the way to Account. The bottom bar on a phone has only the app's own tabs, and **Apps** is gone from it. Calendar and Tasks, with one view each, have no bottom bar and fill the screen. Account, the group's settings, Privacy, Report a bug and the login pages have only the top bar. On a computer it is one header: ‹ Home and the app's name, the tabs in the middle, Account on the right. A friend's profile has **‹ Back**, to where you opened it from.

## v2.0.2 — 2026-11-21

- **Home is folders, and For Couples is a group of two** ([docs/decisions/0023](docs/decisions/0023-folders-and-a-group-for-couples.md)). Logged in, home shows your picture, name and (@username) with **Account settings**, over three folders in a row, For Couples, Trackers and Health, each opening in a popup with its apps (`/?p=folder:couples`) and counting what's waiting in them. For Couples has a lock, and a gear to the group's settings. **Tasks** is an app of its own (`/tasks`), Calendar is at `/calendar` with only the calendar, and the group's settings (members, invite, import, subscription, activity, leaving) are at `/couples`; `/shared`, `/shared/tasks`, `/shared/settings` and `/benfica` redirect. A group holds two people. **Recipes is the group's**: both of you share its recipes, photos and one shopping list; recipes you had come into the group when you create or join one, and stay with it if you leave. An invite now opens home with For Couples open. Migration 029 adds `space_id` to `recipes` and `shopping_items` (only added and loosened: the previous release keeps working). The service worker's cache is new (v3).

## v2.0.1 — 2026-11-21

- **The front page, simpler** ([docs/decisions/0016](docs/decisions/0016-the-front-page-is-a-website.md)): the apps in three groups (For Couples, Trackers, Health), each with its apps' small icons and a few lines; How it works with each number beside its title, bigger; How to add to Home Screen, step by step on an iPhone, in place of Questions; less room under the last band; on a phone, the menu's links before the apps. **Shared is called Calendar** (its address stays `/shared`). **Report a bug** (`/report-bug`, from home's footer) emails Diogo what went wrong, with the version and browser. **Remember me** on Log in: unticked, the session ends when the browser closes.
- **Faster checks** ([docs/decisions/0022](docs/decisions/0022-small-deploy-gate.md)): a deploy now waits for formatting, lint, typecheck, unit and integration tests and about 30 `@smoke` browser tests on a production build, in parallel jobs, while the image is built and scanned beside them, instead of the whole browser suite before the build. `npm run test:affected` runs only what an uncommitted change can break, fastest first. The browser suite has 142 tests instead of 188 (duplicates merged, axe once per view), and runs faster: cheap password hashing with test hooks on, a production build with four workers, the longest tests first.

## v2.0.0 — 2026-11-18

- **2.0.0 remediation:** pending offline changes survive app switching, reloads and releases; simultaneous tabs use separate journals, and unsupported queues offer recovery downloads. Books owner views reopen offline, and successful account transitions clear private cached data across tabs.
- Shared task patches preserve concurrent edits, recurring completions identify their occurrence, calendar imports serialize, and exports/feeds keep membership authorization through their reads. Account deletion is atomic with retryable media cleanup (additive migration 028).
- Photo uploads accept the advertised limit through nginx and Next.js. Logs redact bearer links, failed media backups retain older archives, and the main deployment gate runs isolated integration, full behavioral and production-mode regressions. See [rollout and rollback instructions](docs/operations.md#remediation-rollout-and-media-cleanup).

## v1.2.17 — 2026-11-18

- **Benfica is no longer an app**: its games are imported into Shared's calendar from Shared's Settings (Import calendars), which is where `/benfica` now redirects. Home, the front page, About, Privacy and Download my data no longer have it, and its API (`/api/benfica/*`) is gone. Its table, `benfica_fixtures`, stayed until the contract migration 030.
- **Books looks and works as Shows does**: Library has Currently Reading, Want to Read and Finished as grids of covers, with each book's progress on its card and cover, quick actions (⋯, a long press or a right click) for the shelf and the pages read, and a search past 6 books. Discover has a search field and Open Library's lists as rows that scroll sideways, with + on each cover to put it on a shelf. A book has a panel of its own, like a show's: its cover, author, first publication, subjects and description from Open Library (`/api/books/works/:id`), its shelf, its progress with Pages read, Edit details and Remove from shelves with Undo. Search finds books as you type, and Add a book yourself is there for one Open Library doesn't have. Open Library requests are limited to 60 a minute per user (from 20).
- Recipes: a new recipe's form no longer asks how many it serves: it serves 4, which its page scales and Edit recipe changes.

## v1.2.16 — 2026-11-18

- Social is gone as an app: Shows and Books each have a **Profile** tab with your profile for that app, your friends' activity there (watching in Shows, reading in Books) and Friends (search, requests, removal with Undo). A friend's profile is `/shows/profile/<id>` or `/books/profile/<id>`, inside the app. Old `/social` links redirect to Shows' Profile. Friend requests now count on Shows' home icon.
- Shared: Settings has **Import calendars**, for now with Benfica games: Benfica's upcoming games from football-data.org, added to the calendar as two-hour events for the whole space, never twice. The calendar opens on the month, on a phone too.

## v1.2.15 — 2026-11-18

- Books has a Discover tab with Trending, Popular today and Top rated lists from Open Library, with shelf selection when adding a book and Added indicators across lists. No additional API key is required.

## v1.2.12 — 2026-11-17

- **Benfica**, the sixth app: private home fixtures with Lisbon kickoff times, attendance plans, ticket status and calendar reminders. Stadium days shows Going and Maybe plans by month. Export one match or upcoming plans as `.ics` with reminder alarms for calendar apps. Includes search, edits, removal with Undo, home and front-page integration, Privacy and Download my data. Migration 026 adds `benfica_fixtures`.

## v1.2.11 — 2026-11-17

- **Books**, the fifth app: `/books` searches Open Library or adds books manually, with Want to Read, Currently Reading and Finished shelves. Page progress is saved per account; reaching the last page finishes a book. Removal offers Undo. Books joins the home screen, front page, Privacy and Download my data. Migration 025 adds the private `books` table.

## v1.2.10 — 2026-11-17

- **Fitness**, the fourth app ([docs/decisions/0018](docs/decisions/0018-fitness.md)): `/fitness` plans workouts and tracks fitness, hydration and body weight, each yours alone. **Today** is a day of the log (‹ and › to the days before): its workouts and runs, water against a daily goal (a glass or a bottle a tap away), steps and body weight typed in (with the change since the last weigh-in), and supplements ticked off. **Workouts** has gym routines (exercises with sets × reps; Start and Edit) and the history of workouts and runs by month. A workout lists each exercise's last time and its sets (kg, reps, a tick), starts at the last time's weights, and marks a personal record with a trophy. **Progress** has the last 7 days, personal records (heaviest set, estimated one-rep max, longest run, fastest pace) and charts of strength, body weight, steps and water, each with a table. It works offline as Recipes does. Home counts the supplements left to take today; the front page, About, Privacy and Download my data have it. Migration 024 adds six `fitness_*` tables (only added: the previous release keeps working).

## v1.2.9 — 2026-11-17

- Logged in, `/` is "Diogo’s Apps" (the first word of your name, or your username without one), with no header or tab bar: its icons are the way to everything, Account among them. Three icons to a row on a phone, four wider. Its footer is Version · Privacy (About is gone from it). Home is called Apps everywhere: the last tab of every tab bar, with a grid icon. On `/account` the tab bar is only Apps.
- Popups on iPhones (a new event, a task, a show's details, a recipe) were an empty white box: Safari sized them from their content's flex basis of 0. The content is now as tall as what is in it (a basis of auto), scrolling inside past the popup's max-height.
- The front page's introduction is Share your calendar and register your shows watchlist!, and under Sign up and Login there is nothing more: no Have an account? Log in, and no pictures of the apps. The apps' sections keep their pictures from 48rem; a phone has only their words. The website's footer is on the page's own gray, not a white band.
- `/about`: DevOps engineer based in Lisbon, Portugal; This site is in Diogo's own words; Get in touch is a form (name, email, message) that emails `CONTACT_EMAIL` with Reply-To the sender, so the address is no longer on any page (`/privacy` links to the form instead).

## v1.2.8 — 2026-11-16

- **Recipes**, the third app ([docs/decisions/0017](docs/decisions/0017-recipes.md)): `/recipes` keeps the recipes you want to cook again, each yours alone. A recipe has its ingredients and steps (a line each, pasted lists tidied), photos (up to 10, the first the cover, made smaller on the server), where it came from, tags, notes and how many it serves. Recipes has a search, a sort and the tags as chips; Favourites, the ones with a heart; a recipe's page scales its ingredients to the servings chosen (fractions, decimals and ranges written as they were) and adds them to the shopping list, unticking what's in the cupboard. Shopping is a list typed in or from recipes, ticked off in the shop, with Clear ticked. It works offline as Shows does (photos need the connection). Home counts what's left to buy; the front page, its header and footer, About and Privacy have it; Download my data has the recipes and the list, and deleting the account deletes the photos. Migration 023 adds `recipes`, `recipe_photos` and `shopping_items` (only added: the previous release keeps working). The photos are files on the `appdata` volume, archived by `infra/backup.sh` as `recipe-photos_*.tar.gz`; nginx lets 21 MB through to their upload.

## v1.2.7 — 2026-11-16

- The front page is a website ([docs/decisions/0016](docs/decisions/0016-the-front-page-is-a-website.md)), for whoever comes from a link and doesn't know the site: logged out, `diogomota.com/` has a header (the `>_` mark, Apps with a menu of them, How it works, About; Log in and Sign up; on a phone, Sign up and a menu with the rest), the headline Small apps for the things you share with people, the apps in browser windows, a section per app (its headline, what it does, Open), How it works, Questions, Sign up once more, and a footer of links with the year and the version. `/about` is in the same look, black and monospace no more, without See the apps (IBM Plex Mono is gone), and so is `/privacy` logged out. The link previews and the site's description say what the site is.
- Account: Data / Privacy page is the last of the settings' rows (Manage), with the Privacy page, Download my data and Delete my account; Your data under Log out is gone.
- Shared: the calendar's toolbar is all together in the middle, and Month comes before Agenda.
- A new email is confirmed once the link sent to it is opened, also for an account that never confirmed its first (since Better Auth 1.7.18 it stayed "not confirmed").

## v1.2.6 — 2026-11-14

- Account: its title in the middle; Password is a row like the others, and Log out stands alone, as wide as the rows, in the accent with its icon. Data / Privacy page is the last row (v1.2.7). Password fields have Show/Hide. Confirm your email's Send it again sends from home.

## v1.2.5 — 2026-11-14

- One branch, `main`, and no Dependabot ([docs/decisions/0015](docs/decisions/0015-only-main.md)): its seven pull requests are closed and updates are made by hand. Next.js 16.4.5, React 19.3.1, Better Auth 1.7.18, TanStack Query 5.106.1, Playwright 1.65, ESLint 10, Vitest 5, `docker/login-action` 4.8.0. Not yet: TypeScript 7, Node 25, `@types/node` 26.

## v1.2.4 — 2026-11-14

- Home is the apps ([docs/decisions/0014](docs/decisions/0014-home-is-the-apps.md)): `diogomota.com/` is what `/apps` was, and `/apps` redirects there. Logged in, Home, in the middle, over the apps' icons, big, in a grid like a phone's home screen (two to a row on a phone, four wider), each with a badge of what is waiting (Shared: your tasks due today or before; Shows: friend requests and new recommendations) and going back to the view last used in it. Version · Privacy · About are at the bottom of the page. Logged out, the website's front page (v1.2.7); the intro is `/about`.
- One tab bar everywhere: Account (or Log in and Sign up, each its own icon) and Home, which is also each app's last tab, in place of Apps. The top bar, the account menu and Back to apps are gone. The header is only the tabs. The 404 and error pages are in the apps' look.
- Avatars without a photo show two initials from the name. The activity feeds' avatars are round again; their recommendations to you say "to you", and Shared's shows the latest 5 with Show more, a run of one thing as one line.
- Popups on phones are as tall as what is in them. The login pages' small print is no longer double-spaced.
- Shared: on a phone, the month is bars per day, and a tap on a day lists its events under it, with Add event; on a wide screen, an event of several days is one bar across them and timed events start with their time. Events for two people are in both colors; the agenda says which day of several it is. Who? is chips with each person's picture and first name. An event's exports are one Add to my calendar button. The calendar's toolbar stays where it is between Agenda and Month. Tasks has Due today in the accent, Today/Tomorrow/Next week in a task's popup, a List choice that moves a task, and the lists as a column on wide screens; its heading is gone, as in the other views. Leave this space, not group.
- Shows: Added by Friends right after Recommended by Friends in Discover. Watching cards tick their next episode in one tap (the button turns green, then the next episode comes in), and Library's posters no longer repeat their section's status; past 6 titles, Library has a search and a sort. A show being watched has its progress first in its panel. The friend field is Add a friend. The guide's Next is no longer under the tab bar on phones, and opening a new event from a link no longer causes a hydration error.
- Migration 022 adds `recommendations.seen_at` (only added: the previous release keeps working). `CONTACT_EMAIL` puts an email link on Privacy.

## v1.2.3 — 2026-11-14

- Motion, one system ([docs/decisions/0013](docs/decisions/0013-motion-system.md)): popups grow in from what opened them and go back into it; Agenda | Month, TV Shows | Movies, a title's status and the tab bar's underline slide (and stretch) between options; list rows come in one after another; icons crossfade; a ticked task leaves on an arc; a title added flies into Library; the All day switch's knob stretches and its color fills from it; dragging past an edge rubber-bands. No bounce on everyday parts, exits quicker than entrances, nothing with reduced motion.
- Type and layout: tighter headings, readable line lengths, no widows, tabular numbers in counts, and no sideways jump when a dialog opens.
- Invite codes are shown in two groups of four, and read with spaces, dashes or as the whole pasted link.

## v1.2.2 — 2026-11-14

- Launcher and Account: one tab bar with Account (the profile picture) and Apps, the current one marked; Log out is on Account, which has no top bar or Back to apps. Both apps lose the top bar and gain Apps in their tab bar. On a phone the tab bar is along the bottom; on a wider screen it is the header, at the top.

## v1.2.1 — 2026-11-14

- Shared: Month and Agenda only, compact controls, full-width calendar, smaller event text, and no color legend or Today button. The toolbar has ‹ the month and year › together, then Agenda | Month (both shown) and Add event. The agenda lists every event from today on, 20 at a time with Show more, in a centered column with margins; the month keeps the whole width. Events and tasks select individual people without an All shortcut.
- Tasks: multiple assignees with profile pictures; a task's row is the title, the pictures, the due date and the rest in one line that wraps; Extra options groups Who?, Due date, Repeat?, and Notes. Edit replaces Edit lists, and task entry stays above existing tasks.
- Settings: shorter invite copy and Copy link before Add to my calendar. The calendar link is blurred until Show.
- Popups retain visible margins and no longer slide up on phones.
- Shows: Recommend to a friend, More like this, then Remove from library without a divider. Poster rows use visible scrollbars instead of arrows. Mobile friends have a centered Check profile; completion counts appear above hours watched.
- Migration 021 adds task assignments while keeping the legacy single-assignee column compatible with older clients and rollbacks.

## v1.2.0 — 2026-11-13

From the v1.2.0 review.

**Accounts**

- Better Auth in place of Auth.js: database sessions, ended at once by logging out, a password change or deleting the account. Everyone logs in once more after the deploy; passwords stay the same.
- Signing up sends a link to confirm the email; password resets only go to a confirmed one, and the newest reset link is the only one that works.
- Changing the email sends a link to the new address; it changes once the link is opened.
- Account: Download my data and Delete my account. A Privacy page says what is kept.

**Both apps**

- Each view and open panel is in the URL: a reload keeps them, and links open them.
- On a phone, the tabs are along the bottom of the screen.
- Undo instead of "are you sure?" for deleting and leaving.
- Two themes, Light and Dark.
- The apps open without a connection (in production), and changes made offline go out once it's back.
- Log in first, Sign up filled, everywhere.

**Shared**

- For couples: the welcome and `/apps` say so; a new space asks to invite your partner.
- Invite links (with the phone's share sheet), from any member.
- Calendar: the agenda (the default on a phone), three days for a week on a phone, swipe between periods, a line at the time it is now, events dragged with the mouse, events for two people or more, the whole calendar as a subscription for Google, Apple or Outlook Calendar. Events have no notes.
- Tasks: repeating tasks; what the other member changes shows up while Tasks is open.
- Settings: recent activity.

**Shows**

- The Watchlist is Library.
- A title's panel: its genres, the friends who have it, More like this, Recommend to a friend.
- Discover: Recommended by Friends; sections load as they come near; the TV Shows | Movies choice is remembered.
- A friend's profile: what you both want to watch. Profile: your friends' activity.
- TMDB's logo and notice are back.

**Behind the scenes**

- Node 24, Prettier, unit tests, and every Playwright test in CI; the image is scanned before it's pushed; Dependabot every week; rate limits in nginx; migrations expand and contract.

## v1.1.0

Profile pictures, names, a cleaner calendar and the Shows guide (2026-11-11 and 2026-11-12).

## v1.0.0 — 2026-11-02

Launch: the site, Shared and Shows.
