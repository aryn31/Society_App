-- A proper emergency contacts section. The short list that used to live in the society profile is copied over.

CREATE TABLE emergency_contact (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  category   text NOT NULL CHECK (category IN (
    'security', 'ambulance', 'fire', 'police', 'medical', 'maintenance', 'management', 'utilities', 'other')),
  name       text NOT NULL,
  phone      text NOT NULL,
  note       text,
  position   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX emergency_contact_idx ON emergency_contact (society_id, category, position);
ALTER TABLE emergency_contact ENABLE ROW LEVEL SECURITY;
CREATE POLICY emergency_contact_all ON emergency_contact
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON emergency_contact TO societyhub_app;

INSERT INTO emergency_contact (society_id, category, name, phone, position)
SELECT s.id,
  CASE
    WHEN e.name ILIKE '%fire%' THEN 'fire'
    WHEN e.name ILIKE '%ambulance%' THEN 'ambulance'
    WHEN e.name ILIKE '%police%' THEN 'police'
    WHEN e.name ILIKE '%security%' OR e.name ILIKE '%guard%' THEN 'security'
    WHEN e.name ILIKE '%maintenance%' OR e.name ILIKE '%lift%' OR e.name ILIKE '%plumb%' OR e.name ILIKE '%electric%' THEN 'maintenance'
    WHEN e.name ILIKE '%manage%' OR e.name ILIKE '%office%' OR e.name ILIKE '%secretary%' THEN 'management'
    WHEN e.name ILIKE '%hospital%' OR e.name ILIKE '%doctor%' THEN 'medical'
    ELSE 'other'
  END,
  left(e.name, 80), left(e.phone, 20), (e.ord - 1)::int
FROM society s
CROSS JOIN LATERAL (
  SELECT j.value ->> 'name' AS name, j.value ->> 'phone' AS phone, j.ord
  FROM jsonb_array_elements(s.emergency_contacts) WITH ORDINALITY AS j(value, ord)
) e
WHERE e.name IS NOT NULL AND e.phone IS NOT NULL;
