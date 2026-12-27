# 0043 — Pages loaded ahead, and built files kept by nginx

**Decided:** 2026-12-27.

**Why:** the user asked for load times to be measured and made better, with caching on the server or on the devices, as the users are few. Measured first (`npm run load-times`), the time wasn't where a cache of data would help: the queries of a page take a few milliseconds in all, and the server answers in 25 to 70 ms.

**What was slow, and what it is now** (a phone 60 ms from the server, its processor four times slower than a desktop's; the median of three on a busy computer, so the taps' halving is sure and a tenth here or there isn't):

|                                     | Before   | After    |
| ----------------------------------- | -------- | -------- |
| From home to Planner, a later tap   | 1,710 ms | 840 ms   |
| Calendar to Tasks, a later tap      | 1,890 ms | 850 ms   |
| From home to Fitness, a later tap   | 1,030 ms | 500 ms   |
| TV Shows to Books, a later tap      | 580 ms   | 380 ms   |
| Calendar opened again               | 1,430 ms | 1,180 ms |
| Fitness opened again                | 1,560 ms | 1,000 ms |
| Calendar opened for the first time  | 4,570 ms | 3,810 ms |
| nginx, before a script's first byte | 14–28 ms | 2 ms     |

- **A tap waited for the server.** The links between apps, Planner's tabs and Trackers' parts now load their page ahead, whole (`prefetch`), and keep it five minutes. What such a page says of now (counts, the group) the browser checks itself once it shows. Two changes nobody checks refresh the pages kept: the notifications seen, and a group's name.
- **Not loaded ahead:** Planner from home, for someone without a group, as opening it makes one.
- **Dates were slow to write.** `dateLabel` made a new `Intl.DateTimeFormat` for each date, two fifths of drawing Tasks. They are kept, and `localParts` uses the offsets `lib/time-zones.ts` already keeps.
- **nginx compressed every script again for each request.** It keeps the built files compressed (`/_next/static/`), which also answers a page still open from the version before a deploy.

**Left out:**

- **Showing the kept page before asking the server.** It would save the wait on every open, but a device logged out from another one would show its pages again ([0021](0021-offline-durability-and-test-isolation.md)): a kept page still shows only when the server doesn't answer.
- **Keeping sessions in the server's memory.** It saves a few milliseconds, and logging out everywhere must work at once.

**Costs:** opening home, Planner or Trackers asks the server for up to three more pages. A count can be up to five minutes old for the moment before it is checked.
