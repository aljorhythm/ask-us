-- Which threads someone on support reaches: all, or those that ever waited on them by name. Whoever is there already keeps them all. New ones
-- are always added with one or the other.
ALTER TABLE ask_us.callers ADD COLUMN reaches text NOT NULL DEFAULT 'all' CHECK (reaches IN ('all', 'tagged'));
