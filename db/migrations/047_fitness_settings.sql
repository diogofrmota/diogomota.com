-- 047_fitness_settings: how each user set up Fitness: the cards they hid on
-- Today (lib/fitness-types.ts, todayCards), and the rest timer between sets, in
-- seconds (0: off), with its sound or not. No row until something is changed.
-- Only added: the previous release, which doesn't know this table, keeps working.
--
-- Steps are no longer asked for or shown. fitness_days.steps and
-- fitness_goals.steps stay, for the previous release and for Download my data.
CREATE TABLE fitness_settings (
  user_id      uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  hidden_cards text[] NOT NULL DEFAULT '{}',
  rest_seconds integer NOT NULL DEFAULT 90 CHECK (rest_seconds BETWEEN 0 AND 3600),
  rest_sound   boolean NOT NULL DEFAULT true
);
