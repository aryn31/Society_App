-- Tentative time a visitor is expected to leave. Optional; the guard sees it and is warned when it has passed.
ALTER TABLE visitor ADD COLUMN expected_out_at timestamptz;
