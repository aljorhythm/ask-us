-- Which session of an agent works on a thread, and until when. Beside the log, since it isn't part of what was said.
ALTER TABLE ask_us.threads
  ADD COLUMN taken_by jsonb, -- Actor, with its session
  ADD COLUMN taken_until timestamptz,
  ADD CHECK ((taken_by IS NULL) = (taken_until IS NULL));
