-- Milestone 6, part 4: a document library (links, since there is no file storage yet) and a classifieds board.

CREATE TABLE society_document (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id  uuid NOT NULL REFERENCES society(id),
  title       text NOT NULL,
  category    text NOT NULL CHECK (category IN ('rules', 'minutes', 'financial', 'forms', 'legal', 'other')),
  url         text NOT NULL CHECK (url ~ '^https://'),
  description text,
  committee_only boolean NOT NULL DEFAULT false,
  created_by  uuid NOT NULL REFERENCES app_user(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX society_document_idx ON society_document (society_id, created_at DESC);

CREATE TABLE listing (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id    uuid NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('sale', 'rent', 'wanted', 'service', 'free')),
  title         text NOT NULL,
  description   text,
  price_paise   integer CHECK (price_paise >= 0),
  contact_phone text,
  flat_id       uuid NOT NULL,
  posted_by     uuid NOT NULL REFERENCES app_user(id),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'removed')),
  removed_reason text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL DEFAULT now() + interval '30 days',
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE INDEX listing_society_idx ON listing (society_id, created_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['society_document', 'listing'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id())', t || '_all', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO societyhub_app', t);
  END LOOP;
END $$;
