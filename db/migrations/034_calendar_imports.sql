-- Calendars a group follows, for now Benfica's games: their events are kept in
-- step with the source, checked again every day (lib/calendar-imports.ts).
-- Only added: the previous release keeps working.
CREATE TABLE calendar_imports (
  space_id   uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  source     text NOT NULL CHECK (source IN ('benfica')),
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- The last time its events were brought in step; null until the first time.
  synced_at  timestamptz,
  PRIMARY KEY (space_id, source)
);

-- Which game (or other outside event) an event is, as "benfica:<match id>": a
-- game moved to another day or hour moves its event instead of adding another.
-- Null for the events people add themselves.
ALTER TABLE events ADD COLUMN source_id text;
CREATE UNIQUE INDEX events_space_source_id_idx ON events (space_id, source_id) WHERE source_id IS NOT NULL;
