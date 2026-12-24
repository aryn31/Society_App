-- Milestone 6, part 6: facilities beyond the clubhouse (party hall, tennis court, guest room, ...).
-- A booking with no facility is the clubhouse, as before.

CREATE TABLE facility (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id  uuid NOT NULL REFERENCES society(id),
  name        text NOT NULL,
  description text,
  open_time   time NOT NULL DEFAULT '06:00',
  close_time  time NOT NULL DEFAULT '22:00',
  max_hours   integer CHECK (max_hours > 0),
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (close_time > open_time),
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX facility_name_idx ON facility (society_id, lower(name));
ALTER TABLE facility ENABLE ROW LEVEL SECURITY;
CREATE POLICY facility_all ON facility
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, UPDATE ON facility TO societyhub_app;

ALTER TABLE booking ADD COLUMN facility_id uuid;
ALTER TABLE booking ADD FOREIGN KEY (society_id, facility_id) REFERENCES facility (society_id, id);
CREATE INDEX booking_facility_idx ON booking (facility_id, event_date);
