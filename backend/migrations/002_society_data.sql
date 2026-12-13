-- Milestone 2: plans, society profile, towers, flats, residents, vehicles, join requests.

CREATE FUNCTION current_join_code() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.join_code', true), '') $$;
CREATE FUNCTION new_join_code() RETURNS text LANGUAGE sql VOLATILE AS
  $$ SELECT upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)) $$;

-- Society profile ----------------------------------------------------------

ALTER TABLE society
  ADD COLUMN rules text,
  ADD COLUMN emergency_contacts jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN join_code text NOT NULL DEFAULT new_join_code() UNIQUE;

-- A join code reveals only its own society.
CREATE POLICY society_read_by_code ON society FOR SELECT
  USING (join_code = current_join_code());

-- Plans and subscriptions (owned by the platform) --------------------------

CREATE TABLE plan (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  period      text NOT NULL CHECK (period IN ('monthly', 'quarterly', 'yearly')),
  price_paise integer NOT NULL CHECK (price_paise >= 0),
  features    text[] NOT NULL DEFAULT '{}',
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX plan_name_idx ON plan (lower(name), period);

CREATE TABLE subscription (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  plan_id    uuid NOT NULL REFERENCES plan(id),
  starts_on  date NOT NULL,
  ends_on    date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX subscription_society_idx ON subscription (society_id, created_at DESC);

-- Property -----------------------------------------------------------------
-- Foreign keys carry society_id, because key checks ignore row-level security.

CREATE TABLE tower (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  name       text NOT NULL,
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX tower_name_idx ON tower (society_id, lower(name));

CREATE TABLE flat (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  tower_id   uuid NOT NULL,
  number     text NOT NULL,
  floor      integer,
  type       text,
  area_sqft  integer CHECK (area_sqft > 0),
  UNIQUE (society_id, id),
  FOREIGN KEY (society_id, tower_id) REFERENCES tower (society_id, id)
);
CREATE UNIQUE INDEX flat_number_idx ON flat (tower_id, lower(number));

CREATE TABLE occupancy (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  flat_id    uuid NOT NULL,
  relation   text NOT NULL CHECK (relation IN ('owner', 'tenant', 'family')),
  name       text NOT NULL,
  email      text CHECK (email = lower(email)),
  phone      text,
  lives_here boolean NOT NULL DEFAULT true,
  moved_in   date NOT NULL DEFAULT CURRENT_DATE,
  moved_out  date CHECK (moved_out >= moved_in),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE INDEX occupancy_flat_idx ON occupancy (flat_id);
CREATE INDEX occupancy_email_idx ON occupancy (society_id, email);
CREATE UNIQUE INDEX occupancy_current_idx ON occupancy (flat_id, email) WHERE moved_out IS NULL;

CREATE TABLE vehicle (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  flat_id    uuid NOT NULL,
  number     text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('car', 'two_wheeler', 'other')),
  UNIQUE (society_id, number),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);

-- Joining ------------------------------------------------------------------

CREATE TABLE email_code (
  email      text PRIMARY KEY,
  code_hash  text NOT NULL,
  attempts   integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL
);

CREATE TABLE join_request (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  flat_id    uuid NOT NULL,
  user_id    uuid NOT NULL REFERENCES app_user(id),
  relation   text NOT NULL CHECK (relation IN ('owner', 'tenant', 'family')),
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by uuid REFERENCES app_user(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE UNIQUE INDEX join_request_pending_idx ON join_request (flat_id, user_id) WHERE status = 'pending';

-- Row-level security -------------------------------------------------------

ALTER TABLE subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE tower        ENABLE ROW LEVEL SECURITY;
ALTER TABLE flat         ENABLE ROW LEVEL SECURITY;
ALTER TABLE occupancy    ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle      ENABLE ROW LEVEL SECURITY;
ALTER TABLE join_request ENABLE ROW LEVEL SECURITY;

CREATE POLICY subscription_read ON subscription FOR SELECT
  USING (society_id = current_society_id() OR is_platform());
CREATE POLICY subscription_insert ON subscription FOR INSERT WITH CHECK (is_platform());

CREATE POLICY tower_all ON tower
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
CREATE POLICY flat_all ON flat
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
CREATE POLICY occupancy_all ON occupancy
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());
CREATE POLICY vehicle_all ON vehicle
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());

CREATE POLICY join_request_read ON join_request FOR SELECT
  USING (society_id = current_society_id() OR user_id = current_user_id());
CREATE POLICY join_request_insert ON join_request FOR INSERT
  WITH CHECK (society_id = current_society_id());
CREATE POLICY join_request_update ON join_request FOR UPDATE
  USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id());

GRANT SELECT, INSERT, UPDATE ON plan, occupancy, join_request TO societyhub_app;
GRANT SELECT, INSERT ON subscription TO societyhub_app;
-- Towers, flats and vehicles added by mistake can be deleted; foreign keys protect history.
GRANT SELECT, INSERT, UPDATE, DELETE ON tower, flat, vehicle, email_code TO societyhub_app;
