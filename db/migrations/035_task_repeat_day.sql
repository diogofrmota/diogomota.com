-- The day of the month a task repeating monthly (or yearly) is due on: 31 for
-- "every month on the 31st", which is due on 28 February and then on 31 March
-- again, not on the 28th for good (lib/task-types.ts, nextDue). Set when its due
-- date or how often it repeats is chosen; null (the tasks from before) goes by
-- the due date alone. Only added: the previous release keeps working, and what it
-- changes meanwhile is right, as a day that isn't the due date's is ignored.
ALTER TABLE tasks ADD COLUMN repeat_day smallint;
