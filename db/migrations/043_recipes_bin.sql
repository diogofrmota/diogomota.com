-- 043_recipes_bin: a deleted recipe is kept in its group's bin for 30 days, with
-- its photos, to be put back (app/lib/recipes.ts). When it was deleted; null: it
-- wasn't. Only added: the previous release, which doesn't know it, shows the
-- recipes in the bin as if they were never deleted, and deletes for good.
ALTER TABLE recipes ADD COLUMN deleted_at timestamptz;

-- For the bins to look in and the hourly look for what is past its 30 days: few rows.
CREATE INDEX recipes_deleted_idx ON recipes (deleted_at) WHERE deleted_at IS NOT NULL;
