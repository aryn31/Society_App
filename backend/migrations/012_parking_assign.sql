-- Milestone 6, part 2: parking. A slot can hold one of its flat's vehicles; the society also has visitor slots,
-- and the guard puts a visitor who is inside into a free one.

ALTER TABLE parking_slot ADD COLUMN vehicle_id uuid REFERENCES vehicle(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX parking_slot_vehicle_idx ON parking_slot (vehicle_id) WHERE vehicle_id IS NOT NULL;
GRANT UPDATE ON parking_slot TO societyhub_app;

CREATE TABLE visitor_slot (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  number     text NOT NULL,
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX visitor_slot_number_idx ON visitor_slot (society_id, lower(number));
ALTER TABLE visitor_slot ENABLE ROW LEVEL SECURITY;
CREATE POLICY visitor_slot_all ON visitor_slot
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, DELETE ON visitor_slot TO societyhub_app;

ALTER TABLE visitor ADD COLUMN slot_id uuid REFERENCES visitor_slot(id);
CREATE UNIQUE INDEX visitor_slot_inside_idx ON visitor (slot_id) WHERE status = 'inside' AND slot_id IS NOT NULL;
