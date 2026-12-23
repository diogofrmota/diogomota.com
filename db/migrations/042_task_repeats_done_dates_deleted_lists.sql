-- 042_task_repeats_done_dates_deleted_lists: more ways to repeat a task, an
-- occurrence moved on its own, when a task was done, and a deleted list that can
-- be put back (app/lib/tasks.ts). Only added: the previous release keeps working.

-- More than every day, week, month or year: {"repeat": "weekly", "every": 2,
-- "weekdays": [1, 4]}, every 2 weeks on Monday and Thursday (0 is Sunday). Null:
-- just `repeat`, which stays the closest of the four, for the previous release.
-- One whose "repeat" isn't the task's is from before that release changed it: ignored.
ALTER TABLE tasks ADD COLUMN repeat_rule jsonb;

-- This occurrence alone was moved (a swipe to Tomorrow): the day the repeats go
-- by, and the due date it was moved to. Ignored once the due date is another.
ALTER TABLE tasks ADD COLUMN moved_from date, ADD COLUMN moved_to date;

-- When it was ticked off. Null for tasks done before this was kept: nobody knows.
ALTER TABLE tasks ADD COLUMN completed_at timestamptz;

-- The previous release only writes is_complete. A later contract migration drops
-- this, once no deployed image is from before this one.
CREATE FUNCTION tasks_completed_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW.is_complete THEN NEW.completed_at := NULL;
  ELSIF NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at THEN NEW.completed_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tasks_completed_at BEFORE UPDATE OF is_complete ON tasks
  FOR EACH ROW WHEN (OLD.is_complete IS DISTINCT FROM NEW.is_complete) EXECUTE FUNCTION tasks_completed_at();

-- A deleted list with its tasks, for Undo: kept a day, then deleted for good.
CREATE TABLE deleted_task_lists (
  id         uuid PRIMARY KEY,
  space_id   uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  list       jsonb NOT NULL,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX deleted_task_lists_space_id_idx ON deleted_task_lists (space_id);
