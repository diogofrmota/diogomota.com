-- 050_checklists_countdowns_episode_alerts: a checklist in a task, events pinned to
-- home, and whether a TV show has ended, with alerts of its new episodes. Only added:
-- the previous release keeps working (it leaves a checklist as it is, a repeating
-- task's too).

-- A task's checklist, in order: [{"id": uuid, "title": text, "done": boolean}] (app/lib/task-types.ts,
-- applyChecklist). Null: none. Not NOT NULL: a list deleted by the previous release is put back without it.
ALTER TABLE tasks ADD COLUMN checklist jsonb;

-- The events each person counts down to on home. A repeating event's row stands for its
-- next date. Whoever leaves the group doesn't see it any more (app/lib/home-today.ts).
CREATE TABLE event_pins (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id   uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX event_pins_event_id_idx ON event_pins (event_id);

-- tv: whether it is over for good (TMDB's Ended or Canceled), or more can come. Null in a
-- copy from before this, which is fetched again when it is next needed (app/lib/shows.ts).
ALTER TABLE shows ADD COLUMN ended boolean;

-- Whether to be told of new episodes; and, of a show followed, how many episodes had
-- aired when its person was last told (app/lib/episode-alerts.ts). Null: not looked at yet.
ALTER TABLE users ADD COLUMN notify_episodes boolean NOT NULL DEFAULT true;
ALTER TABLE user_shows ADD COLUMN episodes_told integer;
