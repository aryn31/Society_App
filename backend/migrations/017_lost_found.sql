-- Lost and found: anyone in the society (guards and staff too) reports something lost or found.

CREATE TABLE lost_found_item (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id     uuid NOT NULL REFERENCES society(id),
  kind           text NOT NULL CHECK (kind IN ('lost', 'found')),
  title          text NOT NULL,
  description    text,
  place          text,
  happened_on    date NOT NULL,
  contact_phone  text,
  reported_by    uuid NOT NULL REFERENCES app_user(id),
  status         text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'removed')),
  resolved_note  text,
  removed_reason text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  resolved_at    timestamptz
);
CREATE INDEX lost_found_idx ON lost_found_item (society_id, created_at DESC);
ALTER TABLE lost_found_item ENABLE ROW LEVEL SECURITY;
CREATE POLICY lost_found_all ON lost_found_item
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, UPDATE ON lost_found_item TO societyhub_app;
