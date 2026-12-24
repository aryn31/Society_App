-- Milestone 6, part 5: support requests from a society's admin to the platform owner (PL-8).

CREATE TABLE support_ticket (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number          integer GENERATED ALWAYS AS IDENTITY,
  society_id      uuid NOT NULL REFERENCES society(id),
  subject         text NOT NULL,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_by      uuid NOT NULL REFERENCES app_user(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  closed_at       timestamptz,
  UNIQUE (society_id, id)
);
CREATE INDEX support_ticket_idx ON support_ticket (society_id, last_message_at DESC);
CREATE INDEX support_ticket_open_idx ON support_ticket (last_message_at DESC) WHERE status = 'open';

CREATE TABLE support_message (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id  uuid NOT NULL,
  ticket_id   uuid NOT NULL,
  author_id   uuid NOT NULL REFERENCES app_user(id),
  from_platform boolean NOT NULL,
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id, ticket_id) REFERENCES support_ticket (society_id, id)
);
CREATE INDEX support_message_idx ON support_message (ticket_id, created_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['support_ticket', 'support_message'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (society_id = current_society_id() OR is_platform()) WITH CHECK (society_id = current_society_id() OR is_platform())', t || '_scope', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON support_ticket TO societyhub_app;
GRANT SELECT, INSERT ON support_message TO societyhub_app;
