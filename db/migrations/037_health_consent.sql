-- When the user allowed Fitness to keep their body weight and supplements, which
-- can say something about their health (GDPR, article 9): null until they do, and
-- again once they take it back, which deletes both (lib/fitness.ts). What was
-- logged before this was asked stays, not shown, until they answer. Only added:
-- the previous release keeps working.
ALTER TABLE users ADD COLUMN health_consent_at timestamptz;
