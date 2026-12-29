-- Matchers: who an entry tags. Null when its writer left it out. A held one's count once it's released.
ALTER TABLE ask_us.entries ADD COLUMN tagged jsonb;
