-- 052_fitness_habits: what Fitness needs to be kept up day after day. What earlier
-- days were measured by, so a harder goal never undoes them; the days to train and
-- what to be reminded of; and how long a workout took. Only added: the previous
-- release, which doesn't know any of it, keeps working (it measures every day by
-- the goals of now, and a workout it adds has no duration).

-- The daily goals, the workouts a week and the cards whose goals counted (steps,
-- water, supplements, weight) up to and including a day: kept when one of them
-- changes (app/lib/fitness-goals.ts, goalsToKeep). The days after the last one are
-- measured by fitness_goals and fitness_settings. The names of the cards are not
-- health data, but weight and supplements go from here too when the consent does.
CREATE TABLE fitness_earlier_goals (
  user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  until         date NOT NULL,
  steps         integer NOT NULL,
  water_ml      integer NOT NULL,
  workouts_week integer NOT NULL,
  cards         text[] NOT NULL,
  PRIMARY KEY (user_id, until)
);

-- When to be told, on Lisbon's clock, that the day doesn't count yet (null: never);
-- the days of the week to train on (0 is Sunday) and when to be told on them that
-- nothing was trained yet (null: never); and whether to be told on Monday morning
-- how the week before went. All of it off until asked for. The devices are Planner's
-- and Trackers' (push_subscriptions). updated_at: with nothing logged, nor the
-- settings changed, for two weeks, nothing more is told.
ALTER TABLE fitness_settings
  ADD COLUMN evening_at time,
  ADD COLUMN train_days smallint[] NOT NULL DEFAULT '{}' CHECK (train_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  ADD COLUMN train_at time,
  ADD COLUMN recap boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- How long a workout done here took, in seconds, from its start to when it was
-- finished; null for one from before this, or put in afterwards.
ALTER TABLE fitness_workouts ADD COLUMN duration_s integer CHECK (duration_s BETWEEN 1 AND 86400);
