-- How many episodes a completed TV show had when more came out: they are the
-- ones watched, and the rest are new (lib/show-types.ts, newEpisodes). Null while
-- it has no more than when it was marked completed. Filled in as the show's copy
-- is refreshed from TMDB (lib/shows.ts, saveTitle), and emptied when the title's
-- status is set. Only added: the previous release keeps working.
ALTER TABLE user_shows ADD COLUMN completed_episodes integer;
