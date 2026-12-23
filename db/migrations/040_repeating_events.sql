-- 040_repeating_events: events repeat, and have a place, a link, notes and a time
-- zone of their own (lib/events.ts, lib/event-repeats.ts). Only added: the previous
-- release keeps working, and shows a repeating event once, on its first date.
-- safe: its checks are only of the new columns, which the previous release never writes
ALTER TABLE events
  ADD COLUMN place text NOT NULL DEFAULT '' CHECK (char_length(place) <= 200),
  ADD COLUMN link  text CHECK (char_length(link) <= 2000),
  ADD COLUMN notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 5000),
  -- The zone its hours are in ("Asia/Tokyo"); null: Lisbon's, as an all-day event's days are.
  ADD COLUMN time_zone text,
  -- How it repeats, or null: {every, unit, weekdays, monthDay, until}. The row is its
  -- first date; the others are worked out as they are read.
  ADD COLUMN repeat jsonb,
  -- Its dates that aren't as it says: deleted, or changed on their own.
  ADD COLUMN repeat_skips date[] NOT NULL DEFAULT '{}',
  -- One changed on its own: of which repeating event, and in place of which of its dates.
  ADD COLUMN series_id  uuid REFERENCES events (id) ON DELETE CASCADE,
  ADD COLUMN series_day date,
  ADD CONSTRAINT events_series_check CHECK ((series_id IS NULL) = (series_day IS NULL)),
  ADD CONSTRAINT events_repeat_check CHECK (repeat IS NULL OR series_id IS NULL);
CREATE UNIQUE INDEX events_series_day_idx ON events (series_id, series_day) WHERE series_id IS NOT NULL;
-- The repeating ones are read whatever days are asked for.
CREATE INDEX events_repeating_idx ON events (space_id) WHERE repeat IS NOT NULL;
