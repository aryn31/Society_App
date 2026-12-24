-- Milestone 6, part 1: the gate. Visitors are expected (pre-approved by a resident), or arrive unannounced
-- and wait for a resident's decision. The guard records entry and exit.

CREATE TABLE visitor (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id     uuid NOT NULL,
  flat_id        uuid NOT NULL,
  name           text NOT NULL,
  phone          text,
  kind           text NOT NULL CHECK (kind IN ('guest', 'delivery', 'cab', 'service', 'other')),
  vehicle_number text,
  purpose        text,
  code           text,
  status         text NOT NULL CHECK (status IN ('expected', 'waiting', 'approved', 'denied', 'inside', 'left', 'cancelled')),
  expected_on    date,
  created_by     uuid NOT NULL REFERENCES app_user(id),
  decided_by     uuid REFERENCES app_user(id),
  entered_at     timestamptz,
  left_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE INDEX visitor_society_idx ON visitor (society_id, created_at DESC);
CREATE INDEX visitor_flat_idx ON visitor (flat_id, created_at DESC);
CREATE UNIQUE INDEX visitor_code_idx ON visitor (society_id, code) WHERE status = 'expected';

ALTER TABLE visitor ENABLE ROW LEVEL SECURITY;
CREATE POLICY visitor_all ON visitor
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, UPDATE ON visitor TO societyhub_app;
