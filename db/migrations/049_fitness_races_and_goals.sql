-- 049_fitness_races_and_goals: what to aim for in Fitness. Races planned, official
-- or casual, each with a goal time; what a run was (training, or a race), and the
-- pace it aimed for; a goal for each lift; and goals for the body weight and the week.
-- Only added: the previous release, which doesn't know any of it, keeps working
-- (a run it adds is a training run).
--
-- Steps are asked for and shown again (fitness_days.steps, fitness_goals.steps).

-- A race to run: its day, name, distance (metres) and the time aimed for
-- (seconds; the pace follows). Its result is the run that names it (race_id).
CREATE TABLE fitness_races (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date       date NOT NULL,
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  kind       text NOT NULL CHECK (kind IN ('casual', 'official')),
  distance_m integer NOT NULL CHECK (distance_m BETWEEN 10 AND 500000),
  goal_s     integer CHECK (goal_s BETWEEN 1 AND 359999),
  notes      text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX fitness_races_user_idx ON fitness_races (user_id, date);

-- What a run was, its name when it was a race, the pace it aimed for (seconds a
-- kilometre), and the planned race it is the result of.
ALTER TABLE fitness_runs
  ADD COLUMN kind text NOT NULL DEFAULT 'training' CHECK (kind IN ('training', 'casual', 'official')),
  ADD COLUMN name text NOT NULL DEFAULT '' CHECK (char_length(name) <= 80),
  ADD COLUMN goal_pace_s integer CHECK (goal_pace_s BETWEEN 120 AND 1800),
  ADD COLUMN race_id uuid REFERENCES fitness_races (id) ON DELETE SET NULL;

CREATE INDEX fitness_runs_race_idx ON fitness_runs (race_id);

-- A goal for a lift, its exercise matched by name as everywhere: a weight for
-- some reps, a number of reps, or a time in seconds; by a day, or whenever.
CREATE TABLE fitness_lift_goals (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  exercise   text NOT NULL CHECK (char_length(exercise) BETWEEN 1 AND 80),
  measure    text NOT NULL CHECK (measure IN ('weight', 'reps', 'seconds')),
  target     numeric(7, 2) NOT NULL CHECK (target > 0 AND target <= 36000),
  reps       integer NOT NULL DEFAULT 1 CHECK (reps BETWEEN 1 AND 1000),
  by_date    date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX fitness_lift_goals_user_idx ON fitness_lift_goals (user_id, created_at);

-- The body weight aimed for, and what it was when that was set (health data:
-- only with users.health_consent_at, and deleted with it); workouts and metres
-- run a week, and the pace of a training run (null: no goal).
ALTER TABLE fitness_goals
  ADD COLUMN weight_kg numeric(4, 1) CHECK (weight_kg BETWEEN 20 AND 400),
  ADD COLUMN weight_start_kg numeric(4, 1) CHECK (weight_start_kg BETWEEN 20 AND 400),
  ADD COLUMN workouts_week integer NOT NULL DEFAULT 3 CHECK (workouts_week BETWEEN 1 AND 14),
  ADD COLUMN run_week_m integer CHECK (run_week_m BETWEEN 1000 AND 500000),
  ADD COLUMN run_pace_s integer CHECK (run_pace_s BETWEEN 120 AND 1800);
