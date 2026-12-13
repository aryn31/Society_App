-- Foundation: identity, tenancy, roles, audit.
-- Society-owned rows are protected by row-level security. The application
-- connects as societyhub_app, which cannot bypass it.

CREATE FUNCTION current_society_id() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.society_id', true), '')::uuid $$;
CREATE FUNCTION current_user_id() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;
CREATE FUNCTION current_invite_hash() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.invite_hash', true), '') $$;
CREATE FUNCTION is_platform() RETURNS boolean LANGUAGE sql STABLE AS
  $$ SELECT COALESCE(current_setting('app.platform', true), '') = 'on' $$;

-- Identity (global, not owned by a society) --------------------------------

CREATE TABLE app_user (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email             text NOT NULL UNIQUE CHECK (email = lower(email)),
  name              text NOT NULL,
  password_hash     text NOT NULL,
  is_platform_owner boolean NOT NULL DEFAULT false,
  totp_secret_enc   text,
  totp_last_step    bigint,
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT is_platform_owner OR totp_secret_enc IS NOT NULL)
);

CREATE TABLE session (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               uuid NOT NULL REFERENCES app_user(id),
  refresh_hash          text NOT NULL UNIQUE,
  previous_refresh_hash text,
  mfa                   boolean NOT NULL DEFAULT false,
  expires_at            timestamptz NOT NULL,
  revoked_at            timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX session_user_idx ON session (user_id);
CREATE INDEX session_previous_idx ON session (previous_refresh_hash);

CREATE TABLE password_reset (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES app_user(id),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz
);

CREATE TABLE rate_limit (
  key          text NOT NULL,
  window_start timestamptz NOT NULL,
  hits         integer NOT NULL,
  PRIMARY KEY (key, window_start)
);

-- Tenancy ------------------------------------------------------------------

CREATE TABLE society (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 text NOT NULL,
  address              text NOT NULL,
  registration_details text,
  status               text NOT NULL DEFAULT 'setup'
    CHECK (status IN ('setup', 'active', 'grace', 'restricted', 'suspended')),
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE membership (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  user_id    uuid NOT NULL REFERENCES app_user(id),
  role       text NOT NULL CHECK (role IN
    ('society_admin', 'treasurer', 'committee', 'resident', 'guard', 'staff')),
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at   timestamptz
);
CREATE UNIQUE INDEX membership_active_idx
  ON membership (society_id, user_id, role) WHERE ended_at IS NULL;
CREATE INDEX membership_user_idx ON membership (user_id);

CREATE TABLE invitation (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id  uuid NOT NULL REFERENCES society(id),
  email       text NOT NULL CHECK (email = lower(email)),
  name        text NOT NULL,
  role        text NOT NULL CHECK (role IN
    ('society_admin', 'treasurer', 'committee', 'resident', 'guard', 'staff')),
  token_hash  text NOT NULL UNIQUE,
  invited_by  uuid NOT NULL REFERENCES app_user(id),
  expires_at  timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invitation_society_idx ON invitation (society_id);

CREATE TABLE audit_log (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  society_id    uuid REFERENCES society(id),
  actor_user_id uuid REFERENCES app_user(id),
  action        text NOT NULL,
  entity_type   text NOT NULL,
  entity_id     text NOT NULL,
  detail        jsonb NOT NULL DEFAULT '{}',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_society_idx ON audit_log (society_id, id DESC);

CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS
  $$ BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Row-level security -------------------------------------------------------

ALTER TABLE society    ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log  ENABLE ROW LEVEL SECURITY;

CREATE POLICY society_read ON society FOR SELECT USING (
  id = current_society_id()
  OR is_platform()
  OR EXISTS (SELECT 1 FROM membership m
             WHERE m.society_id = society.id
               AND m.user_id = current_user_id()
               AND m.ended_at IS NULL)
);
CREATE POLICY society_insert ON society FOR INSERT WITH CHECK (is_platform());
CREATE POLICY society_update ON society FOR UPDATE
  USING (id = current_society_id() OR is_platform())
  WITH CHECK (id = current_society_id() OR is_platform());

-- A signed-in user may read their own memberships, but never write them.
CREATE POLICY membership_read ON membership FOR SELECT USING (
  society_id = current_society_id() OR is_platform() OR user_id = current_user_id()
);
CREATE POLICY membership_insert ON membership FOR INSERT
  WITH CHECK (society_id = current_society_id() OR is_platform());
CREATE POLICY membership_update ON membership FOR UPDATE
  USING (society_id = current_society_id() OR is_platform())
  WITH CHECK (society_id = current_society_id() OR is_platform());

-- An invite token reveals only its own invitation.
CREATE POLICY invitation_read ON invitation FOR SELECT USING (
  society_id = current_society_id() OR is_platform()
  OR token_hash = current_invite_hash()
);
CREATE POLICY invitation_insert ON invitation FOR INSERT
  WITH CHECK (society_id = current_society_id() OR is_platform());
CREATE POLICY invitation_update ON invitation FOR UPDATE
  USING (society_id = current_society_id() OR is_platform())
  WITH CHECK (society_id = current_society_id() OR is_platform());

CREATE POLICY audit_read ON audit_log FOR SELECT USING (
  society_id = current_society_id() OR is_platform()
);
CREATE POLICY audit_insert ON audit_log FOR INSERT WITH CHECK (
  society_id IS NULL OR society_id = current_society_id() OR is_platform()
);

-- Privileges: no DELETE on tenant data, no UPDATE on the audit log ---------

GRANT USAGE ON SCHEMA public TO societyhub_app;
GRANT SELECT, INSERT, UPDATE ON app_user, session, password_reset, society,
  membership, invitation TO societyhub_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limit TO societyhub_app;
GRANT SELECT, INSERT ON audit_log TO societyhub_app;
