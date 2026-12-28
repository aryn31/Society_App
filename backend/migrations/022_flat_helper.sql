-- Household help (maid, cook, driver and so on) that a flat's owner or tenant adds for their own flat.
-- Separate from society staff, who work for the society.

CREATE TABLE flat_helper (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  flat_id    uuid NOT NULL,
  name       text NOT NULL,
  phone      text,
  job_title  text NOT NULL,
  work_days  text,
  work_start time,
  work_end   time,
  added_by   uuid NOT NULL REFERENCES app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE INDEX flat_helper_flat_idx ON flat_helper (flat_id);

ALTER TABLE flat_helper ENABLE ROW LEVEL SECURITY;
CREATE POLICY flat_helper_all ON flat_helper
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON flat_helper TO societyhub_app;
