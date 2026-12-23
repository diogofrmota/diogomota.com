-- 041_followed_calendars: a group follows any calendar by its link (.ics), and
-- Portugal's holidays (lib/followed-calendars.ts); and a game's event knows what
-- its source last said of it, so what someone changed on purpose stays.
-- Only added: the previous release keeps working.
CREATE TABLE followed_calendars (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id   uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('link', 'holidays')),
  -- Often a secret: whoever has it reads that calendar. Only for its links.
  url        text CHECK (char_length(url) <= 2000),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  color      text NOT NULL CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  created_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- The last time its events were brought in step, and the last time that was
  -- tried, with what went wrong then (null: nothing).
  synced_at  timestamptz,
  checked_at timestamptz,
  problem    text,
  CHECK ((kind = 'link') = (url IS NOT NULL))
);
-- Each once in a group: a link by its address, the holidays by having none.
CREATE UNIQUE INDEX followed_calendars_space_url_idx ON followed_calendars (space_id, url) WHERE url IS NOT NULL;
CREATE UNIQUE INDEX followed_calendars_space_holidays_idx ON followed_calendars (space_id) WHERE kind = 'holidays';

-- Which of them an event came from: it goes with it. Null for the group's own, and Benfica's games.
ALTER TABLE events ADD COLUMN calendar_id uuid REFERENCES followed_calendars (id) ON DELETE CASCADE;
CREATE INDEX events_calendar_id_idx ON events (calendar_id) WHERE calendar_id IS NOT NULL;

-- What football-data.org last said of a game: {title, startsAt, allDay, confirmed}.
ALTER TABLE events ADD COLUMN source_said jsonb;
