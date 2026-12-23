-- 048_automatic_theme: a third choice of theme, Automatic (app/lib/themes.ts):
-- Light or Dark, as the device is set. New accounts start with it.
--
-- The column takes any id since 015, and the previous release shows Light for
-- one it doesn't know, so it works with this on, and after a rollback.
--
-- Accounts there are keep the theme they have: whether Light was chosen, or only
-- what they started with, was never recorded.
ALTER TABLE users ALTER COLUMN theme_preference SET DEFAULT 'automatic';
