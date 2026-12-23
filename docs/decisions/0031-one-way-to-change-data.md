# 0031 — One way to change data, in every app

**Decided:** 2026-12-23. Updates [0002](0002-tanstack-query-offline.md), [0009](0009-undo-instead-of-confirm.md) and [0021](0021-offline-durability-and-test-isolation.md).

**Why:** four apps each had a copy of the code that saves and undoes, each with its own gaps: Books lost a change when a request hung, Calendar refused to work offline, and changes past the server's limit were thrown away.

**What it is:** `components/common/changes.ts`. A change is plain data, shown at once over the server's last answer, kept on the device and sent one at a time, in order. Every change is safe to send twice (ids are made in the browser). No answer in a minute, a server that is down and "too many requests" all mean "try again later", not "undone". A change refused later says so. Home sends what an app left waiting. Undo lasts 10 seconds, and Ctrl+Z does it too.

**Kept on purpose**, although it is a lot for a small site: a journal for each tab with Web Locks (two tabs never send the same change, and a closed tab's isn't lost), journals in `localStorage` apart from the views in IndexedDB (a full cache can't cost a change), checks of whose changes they are, and the recovery download. Each protects work or an account, and has a test.

**Costs:** a change can be refused long after it was made, when its form is gone. What can't wait still needs the connection: photos, restoring from the bin, and groups.
