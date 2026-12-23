-- 046_books_stopped_percent_finish_date: a fourth shelf, Stopped, for a book
-- given up on; progress by percentage; and the day a book was finished.
--
-- The previous release works with it: it leaves the new columns alone (both have
-- "none" as their default), and shows a Stopped book on no shelf until this
-- release is back, without failing on it.

-- safe: only allows one more shelf than before, so what the previous release writes still fits
ALTER TABLE books
  DROP CONSTRAINT books_shelf_check,
  ADD CONSTRAINT books_shelf_check
    CHECK (shelf IN ('want-to-read', 'currently-reading', 'finished', 'stopped'));

-- How far through it, for a book followed by percentage (an e-book, an
-- audiobook); null for one followed by pages, as all are so far.
ALTER TABLE books ADD COLUMN percent_read smallint CHECK (percent_read BETWEEN 0 AND 100);

-- The day (in Lisbon) it was finished, for a finished one; null when that isn't
-- known. The books finished before now stay without one: updated_at isn't it.
ALTER TABLE books ADD COLUMN finished_on date;
