# 0010 — Open sign-up, with the email confirmed after

**Decided:** sign-up open since v0.5; confirmation since v1.2.0.

**Why:** friends sign up from a link; a sign-up code would be one more thing to send. But an unconfirmed email could be someone else's, and get their password resets.

**What it is:** signing up logs straight in and sends a link; until it's opened the account works, a note says so, and resets don't go to that email. A new email only applies once its link is opened.

**Costs:** sign-up still tells whether a username or email is taken. Anyone can make an account (and use the TMDB token through Shows).

**Update, 2026-12-23:** resets now go to an email not confirmed yet, and opening one confirms it. Without that, whoever forgot their password before confirming was locked out for good. The worry above, that an unconfirmed email could be someone else's, comes to this: whoever owns the address could take over an account somebody else made with it, which the maker risks by using an address that isn't theirs. Only opening the link confirms it, not asking for one. Sign-up now says which of the username and the email is taken, which one shared message hid; it could already be found out by trying each alone, so tries are limited (30 an hour per network) instead. Changing the email in Account still says nothing of whether an account has the new one.
