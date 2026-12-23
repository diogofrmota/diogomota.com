# 0011 — No ratings in Shows: TMDB's only

**Decided:** v1.1.0.

**Why:** a personal 1–5 rating was rarely set and cluttered every card and panel; what friends want to know is what the others watch and finish.

**What it is:** cards and panels show TMDB's average; `user_shows.rating` stayed, unread, until the contract migration (`030_contract.sql`) dropped it.

**Costs:** For You can't learn from what someone disliked.

**Revised, 2026-12-23:** replaced by [0036](0036-thumbs-recommendations-and-blocking.md): a thumb up or down is back, and friends see it. There are still no stars.
