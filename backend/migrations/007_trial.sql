-- Milestone 4: subscription states, notifications, complaints, notices.

-- Subscriptions remember the price they were sold at, and payments are recorded by hand.
ALTER TABLE subscription ADD COLUMN price_paise integer;
UPDATE subscription s SET price_paise = p.price_paise FROM plan p WHERE p.id = s.plan_id;
ALTER TABLE subscription ALTER COLUMN price_paise SET NOT NULL;
ALTER TABLE subscription ADD CONSTRAINT subscription_price_check CHECK (price_paise >= 0);
ALTER TABLE subscription ADD CONSTRAINT subscription_id_society_key UNIQUE (society_id, id);

CREATE TABLE subscription_payment (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id      uuid NOT NULL,
  subscription_id uuid NOT NULL,
  amount_paise    integer NOT NULL CHECK (amount_paise > 0),
  received_on     date NOT NULL DEFAULT CURRENT_DATE,
  reference       text,
  note            text,
  recorded_by     uuid NOT NULL REFERENCES app_user(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id, subscription_id) REFERENCES subscription (society_id, id)
);
CREATE INDEX subscription_payment_idx ON subscription_payment (society_id, received_on);
ALTER TABLE subscription_payment ENABLE ROW LEVEL SECURITY;
CREATE POLICY subscription_payment_read ON subscription_payment FOR SELECT
  USING (society_id = current_society_id() OR is_platform());
CREATE POLICY subscription_payment_insert ON subscription_payment FOR INSERT WITH CHECK (is_platform());
GRANT SELECT, INSERT ON subscription_payment TO societyhub_app;

-- Notifications: an in-app inbox, with email delivered in the background -------

CREATE TABLE notification (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id     uuid NOT NULL REFERENCES society(id),
  user_id        uuid NOT NULL REFERENCES app_user(id),
  kind           text NOT NULL,
  title          text NOT NULL,
  body           text NOT NULL DEFAULT '',
  link           text,
  read_at        timestamptz,
  email_status   text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'failed', 'skipped')),
  email_attempts integer NOT NULL DEFAULT 0,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notification_inbox_idx ON notification (society_id, user_id, created_at DESC);
CREATE INDEX notification_email_idx ON notification (created_at) WHERE email_status IN ('pending', 'failed');
ALTER TABLE notification ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_scope ON notification
  USING (society_id = current_society_id() OR is_platform())
  WITH CHECK (society_id = current_society_id() OR is_platform());
GRANT SELECT, INSERT, UPDATE ON notification TO societyhub_app;

-- Device tokens are stored for a later push service; nothing sends to them yet.
CREATE TABLE device_token (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES app_user(id),
  token      text NOT NULL UNIQUE,
  platform   text NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE device_token ENABLE ROW LEVEL SECURITY;
CREATE POLICY device_token_own ON device_token
  USING (user_id = current_user_id()) WITH CHECK (user_id = current_user_id());
GRANT SELECT, INSERT, DELETE ON device_token TO societyhub_app;

-- Complaints ---------------------------------------------------------------

CREATE TABLE complaint (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id      uuid NOT NULL REFERENCES society(id),
  number          text NOT NULL,
  created_by      uuid NOT NULL REFERENCES app_user(id),
  flat_id         uuid,
  category        text NOT NULL CHECK (category IN
    ('plumbing', 'electrical', 'lift', 'cleaning', 'security', 'parking', 'noise', 'water', 'other')),
  priority        text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  title           text NOT NULL,
  description     text NOT NULL,
  status          text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  assigned_to     uuid REFERENCES app_user(id),
  resolution_note text,
  resolved_at     timestamptz,
  closed_at       timestamptz,
  rating          integer CHECK (rating BETWEEN 1 AND 5),
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (society_id, id),
  UNIQUE (society_id, number),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE INDEX complaint_list_idx ON complaint (society_id, status, created_at DESC);
CREATE INDEX complaint_owner_idx ON complaint (society_id, created_by);

CREATE TABLE complaint_event (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL,
  complaint_id uuid NOT NULL,
  actor_user_id uuid REFERENCES app_user(id),
  kind         text NOT NULL CHECK (kind IN ('comment', 'status', 'assigned', 'priority', 'rating')),
  body         text NOT NULL DEFAULT '',
  internal     boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (society_id, complaint_id) REFERENCES complaint (society_id, id)
);
CREATE INDEX complaint_event_idx ON complaint_event (complaint_id, created_at);

-- Notices -------------------------------------------------------------------

CREATE TABLE notice (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  kind       text NOT NULL CHECK (kind IN ('notice', 'circular', 'water', 'power')),
  title      text NOT NULL,
  body       text NOT NULL,
  -- all: everyone. tower, role, flat: only those named in notice_target.
  audience   text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'tower', 'role', 'flat')),
  created_by uuid NOT NULL REFERENCES app_user(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (society_id, id)
);
CREATE INDEX notice_list_idx ON notice (society_id, created_at DESC);

CREATE TABLE notice_target (
  society_id uuid NOT NULL,
  notice_id  uuid NOT NULL,
  value      text NOT NULL,
  PRIMARY KEY (notice_id, value),
  FOREIGN KEY (society_id, notice_id) REFERENCES notice (society_id, id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['complaint', 'complaint_event', 'notice', 'notice_target'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id())',
      t || '_scope', t);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE ON complaint TO societyhub_app;
GRANT SELECT, INSERT ON complaint_event TO societyhub_app;
GRANT SELECT, INSERT, DELETE ON notice_target TO societyhub_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON notice TO societyhub_app;
