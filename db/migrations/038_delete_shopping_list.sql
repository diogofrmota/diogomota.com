-- Deletes every line of the shopping list, which Recipes no longer has: nobody
-- could see or delete theirs, and the privacy page doesn't list them. Only the
-- rows: the table stays, empty, for as long as a deployed image reads it.
DELETE FROM shopping_items;
