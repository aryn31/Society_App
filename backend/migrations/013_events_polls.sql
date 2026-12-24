-- Milestone 6, part 3: events with RSVPs, and polls with one vote per flat.

CREATE TABLE event (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL REFERENCES society(id),
  title        text NOT NULL,
  description  text,
  location     text,
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz,
  capacity     integer CHECK (capacity > 0),
  cancelled_at timestamptz,
  created_by   uuid NOT NULL REFERENCES app_user(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at >= starts_at),
  UNIQUE (society_id, id)
);
CREATE INDEX event_society_idx ON event (society_id, starts_at);

CREATE TABLE event_rsvp (
  society_id uuid NOT NULL,
  event_id   uuid NOT NULL,
  user_id    uuid NOT NULL REFERENCES app_user(id),
  guests     integer NOT NULL DEFAULT 0 CHECK (guests BETWEEN 0 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id),
  FOREIGN KEY (society_id, event_id) REFERENCES event (society_id, id)
);

CREATE TABLE poll (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id  uuid NOT NULL REFERENCES society(id),
  question    text NOT NULL,
  description text,
  closes_at   timestamptz NOT NULL,
  closed_at   timestamptz,
  created_by  uuid NOT NULL REFERENCES app_user(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (society_id, id)
);
CREATE INDEX poll_society_idx ON poll (society_id, created_at DESC);

CREATE TABLE poll_option (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  poll_id    uuid NOT NULL,
  label      text NOT NULL,
  position   integer NOT NULL,
  FOREIGN KEY (society_id, poll_id) REFERENCES poll (society_id, id),
  UNIQUE (poll_id, id)
);

-- One vote per flat, whoever in the flat casts it.
CREATE TABLE poll_vote (
  society_id uuid NOT NULL,
  poll_id    uuid NOT NULL,
  flat_id    uuid NOT NULL,
  option_id  uuid NOT NULL,
  voted_by   uuid NOT NULL REFERENCES app_user(id),
  voted_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, flat_id),
  FOREIGN KEY (poll_id, option_id) REFERENCES poll_option (poll_id, id),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['event', 'event_rsvp', 'poll', 'poll_option', 'poll_vote'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id())', t || '_all', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON event, poll TO societyhub_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON event_rsvp TO societyhub_app;
GRANT SELECT, INSERT ON poll_option TO societyhub_app;
GRANT SELECT, INSERT, UPDATE ON poll_vote TO societyhub_app;
