# 0035 — The theme follows the device

**Decided:** 2026-12-23. Updates [0005](0005-two-themes.md) and [0016](0016-the-front-page-is-a-website.md) (Light, logged out).

**Why:** a phone set to dark opened a white site, and the other way round.

**What it is:** Automatic is a third choice, one or the other of the same two themes, by the device's own setting. It is done in CSS alone, so the page never flashes the wrong one. New accounts and logged-out pages have it. Accounts from before keep Light or Dark: whether they chose it or never looked was not recorded.

Lines that only divide use `--border`; the outlines of fields and switches use `--control-border`, with at least 3:1 contrast in both themes.

**Costs:** the installed app's opening screen and link previews can't follow the device, and stay light. The previous release shows Light to someone on Automatic.
