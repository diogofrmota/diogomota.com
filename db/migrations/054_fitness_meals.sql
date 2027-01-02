-- 054_fitness_meals: what was eaten each day, and what the kcal calculator was told, in
-- Fitness's Diet (docs/decisions/0049). Only added: the previous release keeps working (it
-- shows neither, and a deleted account takes both with it).

-- A meal: what it was and its kcal, on a day (a date in Lisbon). No kinds of meals, nothing else
-- of what was in it.
CREATE TABLE fitness_meals (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date       date NOT NULL,
  title      text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  kcal       integer NOT NULL CHECK (kcal BETWEEN 0 AND 20000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fitness_meals_user_date_idx ON fitness_meals (user_id, date);

-- What the daily maintenance is worked out from (app/lib/fitness-diet.ts), with the body weight
-- logged last. Health data, as that weight is: only kept with users.health_consent_at, and deleted
-- when that is taken back (app/lib/fitness.ts, setHealthConsent).
CREATE TABLE fitness_maintenance (
  user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  sex        text NOT NULL CHECK (sex IN ('male', 'female')), -- the formula's
  birth_year smallint NOT NULL CHECK (birth_year BETWEEN 1900 AND 2999),
  height_cm  smallint NOT NULL CHECK (height_cm BETWEEN 100 AND 250),
  activity   text NOT NULL CHECK (activity IN ('sitting', 'light', 'moderate', 'very', 'extreme')),
  updated_at timestamptz NOT NULL DEFAULT now()
);
