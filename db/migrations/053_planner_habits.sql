-- 053_planner_habits: what someone gets done, day after day (docs/decisions/0048): the tasks
-- each person ticked off on each day, for the streak and the counts in Tasks; and whether to
-- be told in the evening how the day went. Only added: the previous release keeps working
-- (what is ticked off while it serves isn't in a day).

-- A task ticked off by someone on a day (in Lisbon): once a day each, however often it is
-- ticked again. No reference to the task: cleared or deleted, it was still done. Only
-- whoever ticked it off ever sees any of it (app/lib/task-ticks.ts).
CREATE TABLE task_ticks (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  task_id uuid NOT NULL,
  done_on date NOT NULL,
  PRIMARY KEY (user_id, done_on, task_id)
);

-- What the last weeks' activity still says was ticked off (kept 60 days), so nobody starts from nothing.
INSERT INTO task_ticks (user_id, task_id, done_on)
  SELECT DISTINCT user_id, substr(data->>'key', 11)::uuid, (created_at AT TIME ZONE 'Europe/Lisbon')::date
  FROM activity
  WHERE kind = 'task-done' AND user_id IS NOT NULL
    AND data->>'key' ~ '^task-done:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  ON CONFLICT DO NOTHING;

-- In the evening, what was done and what tomorrow has: only if asked for.
ALTER TABLE users ADD COLUMN notify_evening boolean NOT NULL DEFAULT false;
