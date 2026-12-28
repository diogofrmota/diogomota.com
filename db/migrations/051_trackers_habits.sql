-- 051_trackers_habits: a reason to come back to Trackers every day (docs/decisions/0046):
-- how much is read each day, goals for the year, cheers between friends, and what each
-- person was told of their friends. Only added: the previous release keeps working (what is
-- read while it serves isn't in a day).

-- How much of a book was read on a day (in Lisbon), as its page was changed. `percent` is of
-- one followed by percentage without a page count, whose pages aren't known. It goes with the book.
CREATE TABLE reading_days (
  book_id uuid NOT NULL REFERENCES books (id) ON DELETE CASCADE,
  read_on date NOT NULL,
  pages   integer NOT NULL DEFAULT 0 CHECK (pages >= 0),
  percent smallint NOT NULL DEFAULT 0 CHECK (percent BETWEEN 0 AND 100),
  PRIMARY KEY (book_id, read_on)
);

-- The days before today on which someone watched or read something they have removed since:
-- only that they did, so taking a title out of the library doesn't end a streak (app/lib/trackers.ts).
CREATE TABLE tracker_days (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  day     date NOT NULL,
  PRIMARY KEY (user_id, day)
);

-- How many movies, TV shows and books each wants to finish in a year; null: no goal for those.
CREATE TABLE tracker_goals (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  year    smallint NOT NULL CHECK (year BETWEEN 2000 AND 2999),
  movies  smallint CHECK (movies BETWEEN 1 AND 999),
  shows   smallint CHECK (shows BETWEEN 1 AND 999),
  books   smallint CHECK (books BETWEEN 1 AND 999),
  PRIMARY KEY (user_id, year)
);

-- A friend cheered someone for finishing a title (show_id) or a book of theirs (book_id).
-- Only the two of them know. Kept as long as the activity (app/lib/activity.ts).
CREATE TABLE cheers (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_user  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  to_user    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE, -- finished it
  show_id    uuid REFERENCES shows (id) ON DELETE CASCADE,
  book_id    uuid REFERENCES books (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at    timestamptz, -- by to_user, in the app
  told_at    timestamptz, -- to their devices (app/lib/social-alerts.ts)
  CHECK (from_user <> to_user),
  CHECK ((show_id IS NULL) <> (book_id IS NULL)),
  UNIQUE (from_user, to_user, show_id),
  UNIQUE (from_user, to_user, book_id)
);
CREATE INDEX cheers_to_user_idx ON cheers (to_user, created_at DESC);
CREATE INDEX cheers_show_id_idx ON cheers (show_id) WHERE show_id IS NOT NULL;
CREATE INDEX cheers_book_id_idx ON cheers (book_id) WHERE book_id IS NOT NULL;

-- When a request (or that it was accepted) and a recommendation were told to the device of who
-- they are for, and when whoever recommended something was told that it was finished. Null: not yet.
ALTER TABLE friendships ADD COLUMN told_at timestamptz;
ALTER TABLE recommendations
  ADD COLUMN told_at timestamptz,
  ADD COLUMN finished_told_at timestamptz;
-- What is there already isn't news.
UPDATE friendships SET told_at = now();
UPDATE recommendations SET told_at = now();

-- Whether to be told what friends do for you, and in the evening that a streak would end with
-- the day (only if asked for). And up to when they have seen what their friends did.
ALTER TABLE users
  ADD COLUMN notify_friends boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_streak boolean NOT NULL DEFAULT false,
  ADD COLUMN social_seen_at timestamptz NOT NULL DEFAULT now();
