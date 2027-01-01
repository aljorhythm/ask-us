-- The app's own id for a human on support whom it signs in: their name can change, and go to someone else. Nobody has one until the app next
-- says who they are.
ALTER TABLE ask_us.callers ADD COLUMN app_id text UNIQUE;
