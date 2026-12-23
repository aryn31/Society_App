-- Parking slots: each belongs to one flat, and a slot number is unique within a society.

CREATE TABLE parking_slot (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  flat_id    uuid NOT NULL,
  number     text NOT NULL,
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE UNIQUE INDEX parking_slot_number_idx ON parking_slot (society_id, lower(number));
CREATE INDEX parking_slot_flat_idx ON parking_slot (flat_id);

ALTER TABLE parking_slot ENABLE ROW LEVEL SECURITY;
CREATE POLICY parking_slot_all ON parking_slot
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());

GRANT SELECT, INSERT, DELETE ON parking_slot TO societyhub_app;
