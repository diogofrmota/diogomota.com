-- 044_library_stopped_dates_airing: a fourth status, Stopped, for a title given up
-- on; the days titles and episodes were watched; and, of each title's copy from
-- TMDB, the episodes still to air, how long each one is, and where it can be
-- watched in Portugal.
--
-- The previous release works with it: it leaves the new columns and table alone,
-- and shows a Stopped title in none of the library's sections until this release
-- is back, without failing on it.

-- safe: only allows one more status than before, so what the previous release writes still fits
ALTER TABLE user_shows
  DROP CONSTRAINT user_shows_status_check,
  ADD CONSTRAINT user_shows_status_check CHECK (status IN ('watching', 'planned', 'completed', 'stopped'));

-- The day (in Lisbon) it was finished, for a completed one; null when that isn't
-- known. The titles completed before now stay without one: updated_at isn't it.
ALTER TABLE user_shows ADD COLUMN finished_on date;

-- The day each episode was marked as watched, one at a time. Only from now on, and
-- not for the ones a jump to a later episode passes over: when those were watched
-- isn't known. It goes with the title.
CREATE TABLE episode_watches (
  user_show_id uuid NOT NULL REFERENCES user_shows (id) ON DELETE CASCADE,
  season       integer NOT NULL CHECK (season > 0),
  episode      integer NOT NULL CHECK (episode > 0),
  watched_on   date NOT NULL,
  PRIMARY KEY (user_show_id, season, episode)
);

-- A title's copy without upcoming_episodes is from before this release, and is
-- fetched from TMDB again when it is next needed (lib/shows.ts).
ALTER TABLE shows
  -- tv: the episodes that hadn't aired when it was fetched: [{season, episode, airDate}], in order.
  ADD COLUMN upcoming_episodes jsonb,
  -- tv: each episode's minutes, season 1 first: [[45, 52, null], [50]]; null where TMDB has none.
  ADD COLUMN episode_runtimes jsonb,
  -- Where to watch it in Portugal (JustWatch's data, through TMDB): lib/show-types.ts, WhereToWatch.
  ADD COLUMN watch_providers jsonb;
