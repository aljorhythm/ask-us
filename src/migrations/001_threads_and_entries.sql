-- Who may call: the app, and each actor on support. Never a reporter: the app says who they are.
CREATE TABLE ask_us.callers (
  id text PRIMARY KEY,
  type text NOT NULL CHECK (type IN ('app', 'agent support', 'human support')),
  name text NOT NULL UNIQUE,
  shows jsonb NOT NULL, -- matchers: who they may show what they write to
  secret text NOT NULL -- a key's hash, or a password's
);

CREATE TABLE ask_us.threads (
  id uuid PRIMARY KEY,
  reporter_id text NOT NULL,
  reporter jsonb NOT NULL
);
CREATE INDEX threads_reporter ON ask_us.threads (reporter_id);

CREATE TABLE ask_us.entries (
  thread uuid NOT NULL REFERENCES ask_us.threads ON DELETE CASCADE,
  n integer NOT NULL, -- its place in the log
  id uuid NOT NULL UNIQUE,
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor jsonb NOT NULL,
  view jsonb NOT NULL,
  expected_actors jsonb NOT NULL, -- matchers: whose turn it is after this, and nobody's if empty
  gate jsonb,
  release uuid UNIQUE REFERENCES ask_us.entries (id), -- the held entry this lets the reporter view
  text text,
  refs jsonb,
  data jsonb,
  sent text NOT NULL, -- a hash of what was sent, to tell a retry from an id used twice
  PRIMARY KEY (thread, n)
);

-- An entry never changes, and goes only when its thread does.
CREATE FUNCTION ask_us.entries_never_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT FROM ask_us.threads WHERE id = OLD.thread) THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'entries never change';
END $$;
CREATE TRIGGER entries_never_change BEFORE UPDATE OR DELETE ON ask_us.entries
  FOR EACH ROW EXECUTE FUNCTION ask_us.entries_never_change();

-- Whether any of the matchers matches this actor. The same rule as matchesAny in actor.ts.
CREATE FUNCTION ask_us.matches(matchers jsonb, actor_type text, actor_identity jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT EXISTS (
    SELECT FROM jsonb_array_elements(matchers) m
    WHERE m->>'type' = actor_type AND (m->'identity' IS NULL OR m->'identity' = actor_identity)
  )
$$;
