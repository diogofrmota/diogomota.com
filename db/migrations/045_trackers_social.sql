-- 045_trackers_social: a thumbs up or down on a title or book, hiding one from
-- friends, blocking someone, a declined request that can't be sent again at once,
-- and recommendations with a note, of books too (docs/decisions/0011 is revised).
-- Only added: the previous release keeps working. It doesn't know a hidden title
-- or a block, so for the moments it still serves (or after a rollback) those show.

-- The user's own thumb: 1 liked it, -1 not for them, null not said. And whether
-- friends see it anywhere: their profile, the activity, the counts.
ALTER TABLE user_shows
  ADD COLUMN thumb smallint CHECK (thumb IN (-1, 1)),
  ADD COLUMN hidden boolean NOT NULL DEFAULT false;
ALTER TABLE books
  ADD COLUMN thumb smallint CHECK (thumb IN (-1, 1)),
  ADD COLUMN hidden boolean NOT NULL DEFAULT false;

-- Who blocked whom in Trackers. It ends their friendship, and until it is taken
-- back neither finds the other (lib/friends.ts).
CREATE TABLE user_blocks (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE, -- blocked them
  blocked_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_id),
  CHECK (user_id <> blocked_id)
);
CREATE INDEX user_blocks_blocked_id_idx ON user_blocks (blocked_id);

-- Friend requests that were declined: the same person can't ask again for a
-- while, and then the row is deleted (lib/activity.ts, deleteOldActivity).
CREATE TABLE declined_requests (
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE, -- sent the request
  friend_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE, -- declined it
  declined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);
CREATE INDEX declined_requests_friend_id_idx ON declined_requests (friend_id);

-- A recommendation is of a title (show_id) or of a book from Open Library, whose
-- card is kept with it: books have no table of their own that isn't someone's.
ALTER TABLE recommendations
  ALTER COLUMN show_id DROP NOT NULL,
  ADD COLUMN note text CHECK (char_length(note) BETWEEN 1 AND 280),
  ADD COLUMN catalog_id text CHECK (catalog_id ~ '^OL[0-9]+W$'),
  ADD COLUMN book_title text CHECK (char_length(book_title) BETWEEN 1 AND 300),
  ADD COLUMN book_author text CHECK (char_length(book_author) <= 500),
  ADD COLUMN book_cover_id integer CHECK (book_cover_id > 0);
CREATE UNIQUE INDEX recommendations_book_key ON recommendations (from_user, to_user, catalog_id);
-- safe: the previous release always writes show_id and never catalog_id, so what it writes fits
ALTER TABLE recommendations ADD CONSTRAINT recommendations_of_check
  CHECK ((show_id IS NULL) <> (catalog_id IS NULL) AND (catalog_id IS NULL) = (book_title IS NULL));
