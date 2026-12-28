-- A notice can be given a time after which it is deleted automatically. Optional.
ALTER TABLE notice ADD COLUMN expires_at timestamptz;
CREATE INDEX notice_expiry_idx ON notice (expires_at) WHERE expires_at IS NOT NULL;
