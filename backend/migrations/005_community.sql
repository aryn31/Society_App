-- Clubhouse bookings, blacklist, and groups of societies.

CREATE TABLE society_group (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX society_group_name_idx ON society_group (lower(name));
ALTER TABLE society ADD COLUMN group_id uuid REFERENCES society_group(id);
ALTER TABLE society_group ENABLE ROW LEVEL SECURITY;
CREATE POLICY society_group_all ON society_group
  USING (is_platform()) WITH CHECK (is_platform());
GRANT SELECT, INSERT, UPDATE, DELETE ON society_group TO societyhub_app;

CREATE TABLE booking (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  user_id    uuid NOT NULL REFERENCES app_user(id),
  facility   text NOT NULL DEFAULT 'clubhouse',
  title      text NOT NULL,
  event_date date NOT NULL,
  start_time time NOT NULL,
  end_time   time NOT NULL,
  guests     integer CHECK (guests >= 0),
  note       text,
  status     text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid REFERENCES app_user(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
CREATE INDEX booking_society_idx ON booking (society_id, event_date);
ALTER TABLE booking ENABLE ROW LEVEL SECURITY;
CREATE POLICY booking_all ON booking
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, UPDATE ON booking TO societyhub_app;

CREATE TABLE blacklist_entry (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id     uuid NOT NULL REFERENCES society(id),
  kind           text NOT NULL CHECK (kind IN ('resident', 'visitor', 'vendor', 'other')),
  name           text NOT NULL,
  phone          text,
  flat_label     text,
  vehicle_number text,
  reason         text NOT NULL,
  created_by     uuid NOT NULL REFERENCES app_user(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  lifted_at      timestamptz,
  lifted_by      uuid REFERENCES app_user(id),
  lift_note      text
);
CREATE INDEX blacklist_society_idx ON blacklist_entry (society_id, created_at DESC);
ALTER TABLE blacklist_entry ENABLE ROW LEVEL SECURITY;
CREATE POLICY blacklist_all ON blacklist_entry
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, UPDATE ON blacklist_entry TO societyhub_app;
