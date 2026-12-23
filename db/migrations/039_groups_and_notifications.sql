-- 039_groups_and_notifications: people can be in several groups, of up to ten,
-- and are told what is coming up and what the others changed (docs/decisions/0030).
-- Only added: the previous release keeps working.

-- Who is in which group, with their color in it (lib/spaces.ts). users.space_id is
-- now the one of them each has open, and space_color and space_joined_at are
-- theirs in it, as the previous release reads them.
CREATE TABLE space_members (
  space_id         uuid NOT NULL REFERENCES spaces (id) ON DELETE CASCADE,
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  color            text NOT NULL CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  joined_at        timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- What the others did up to then has been seen (lib/notifications.ts).
  activity_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- And up to then, sent to their devices.
  notified_at      timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (space_id, user_id)
);
CREATE INDEX space_members_user_id_idx ON space_members (user_id);
INSERT INTO space_members (space_id, user_id, color, joined_at)
SELECT space_id, id, coalesce(space_color, '#4477AA'), coalesce(space_joined_at, created_at)
FROM users WHERE space_id IS NOT NULL;

-- The previous release only writes users: whoever it puts in a group is a member
-- of it, and whoever it takes out isn't. Opening another group is neither. A later
-- contract migration drops it, once no deployed image is from before this one.
CREATE FUNCTION users_sync_space_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.space_id IS NULL THEN
    DELETE FROM space_members WHERE space_id = OLD.space_id AND user_id = NEW.id;
  ELSE
    INSERT INTO space_members (space_id, user_id, color, joined_at)
    VALUES (NEW.space_id, NEW.id, coalesce(NEW.space_color, '#4477AA'), coalesce(NEW.space_joined_at, clock_timestamp()))
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_sync_space_member AFTER UPDATE OF space_id ON users
  FOR EACH ROW WHEN (OLD.space_id IS DISTINCT FROM NEW.space_id) EXECUTE FUNCTION users_sync_space_member();

-- A group's name, once someone gives it one ("Flat"); without it, its people's.
ALTER TABLE spaces ADD COLUMN name text CHECK (char_length(name) BETWEEN 1 AND 40);

-- What each wants to be told. The minutes before an event (0: as it starts; null:
-- no reminder), in notifications and in the subscribed calendar alike.
ALTER TABLE users
  ADD COLUMN event_reminder_minutes integer DEFAULT 30 CHECK (event_reminder_minutes BETWEEN 0 AND 10080),
  ADD COLUMN notify_tasks boolean NOT NULL DEFAULT true,
  ADD COLUMN notify_changes boolean NOT NULL DEFAULT true;

-- The devices that asked for notifications (Web Push). Each goes with its login:
-- a device that is logged out gets no more.
CREATE TABLE push_subscriptions (
  endpoint   text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  p256dh     text NOT NULL,
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_subscriptions_user_id_idx ON push_subscriptions (user_id);
CREATE INDEX push_subscriptions_session_id_idx ON push_subscriptions (session_id);

-- The site's key pair for them (VAPID), made the first time it is needed: one row.
CREATE TABLE push_keys (
  only_one    boolean PRIMARY KEY DEFAULT true CHECK (only_one),
  public_key  text NOT NULL,
  private_key text NOT NULL
);

-- Up to when the reminders have been sent (lib/reminders.ts): one row.
CREATE TABLE reminder_runs (
  only_one boolean PRIMARY KEY DEFAULT true CHECK (only_one),
  sent_to  timestamptz NOT NULL
);
INSERT INTO reminder_runs (sent_to) VALUES (now());
