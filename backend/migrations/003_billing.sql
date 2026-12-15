-- Milestone 3: charges, bills, payments, receipts and each society's payment account.
-- Money is stored as whole paise. Issued bills are never edited: corrections are
-- later lines on the bill, or a cancellation.

CREATE FUNCTION today_ist() RETURNS date LANGUAGE sql STABLE AS
  $$ SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date $$;

CREATE TABLE billing_settings (
  society_id     uuid PRIMARY KEY REFERENCES society(id),
  due_day        integer NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 28),
  late_fee_paise integer NOT NULL DEFAULT 0 CHECK (late_fee_paise >= 0),
  grace_days     integer NOT NULL DEFAULT 0 CHECK (grace_days BETWEEN 0 AND 60)
);

CREATE TABLE charge_head (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL REFERENCES society(id),
  name         text NOT NULL,
  -- flat: one amount per flat (or per flat type); sqft: per square foot;
  -- car / two_wheeler: per registered vehicle of that kind.
  basis        text NOT NULL CHECK (basis IN ('flat', 'sqft', 'car', 'two_wheeler')),
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  tax_bp       integer NOT NULL DEFAULT 0 CHECK (tax_bp BETWEEN 0 AND 10000),
  active       boolean NOT NULL DEFAULT true,
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX charge_head_name_idx ON charge_head (society_id, lower(name));

CREATE TABLE charge_rate (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL,
  head_id      uuid NOT NULL,
  flat_type    text NOT NULL CHECK (flat_type = lower(flat_type)),
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  FOREIGN KEY (society_id, head_id) REFERENCES charge_head (society_id, id),
  UNIQUE (head_id, flat_type)
);

CREATE TABLE counter (
  society_id uuid NOT NULL REFERENCES society(id),
  name       text NOT NULL,
  value      integer NOT NULL,
  PRIMARY KEY (society_id, name)
);

CREATE TABLE bill (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id       uuid NOT NULL,
  flat_id          uuid NOT NULL,
  number           text NOT NULL,
  period           date NOT NULL CHECK (extract(day FROM period) = 1),
  due_date         date NOT NULL,
  status           text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'cancelled')),
  total_paise      integer NOT NULL CHECK (total_paise >= 0),
  late_fee_applied boolean NOT NULL DEFAULT false,
  cancelled_reason text,
  last_reminded_at timestamptz,
  created_at       timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (society_id, id),
  UNIQUE (society_id, number),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
-- One live bill per flat and month: running the billing twice cannot duplicate it.
CREATE UNIQUE INDEX bill_live_idx ON bill (flat_id, period) WHERE status <> 'cancelled';
CREATE INDEX bill_period_idx ON bill (society_id, period);

CREATE TABLE bill_line (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL,
  bill_id      uuid NOT NULL,
  kind         text NOT NULL CHECK (kind IN ('charge', 'late_fee', 'adjustment')),
  description  text NOT NULL,
  amount_paise integer NOT NULL,
  tax_paise    integer NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  FOREIGN KEY (society_id, bill_id) REFERENCES bill (society_id, id)
);
CREATE INDEX bill_line_bill_idx ON bill_line (bill_id);

CREATE TABLE payment (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id         uuid NOT NULL,
  flat_id            uuid NOT NULL,
  method             text NOT NULL CHECK (method IN ('online', 'cash', 'cheque', 'bank_transfer')),
  amount_paise       integer NOT NULL CHECK (amount_paise > 0),
  status             text NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'bounced')),
  received_on        date,
  reference          text,
  note               text,
  gateway_order_id   text UNIQUE,
  gateway_payment_id text UNIQUE,
  recorded_by        uuid REFERENCES app_user(id),
  created_at         timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (society_id, id),
  FOREIGN KEY (society_id, flat_id) REFERENCES flat (society_id, id)
);
CREATE INDEX payment_flat_idx ON payment (flat_id);
CREATE INDEX payment_pending_idx ON payment (created_at) WHERE status = 'pending' AND method = 'online';

CREATE TABLE payment_allocation (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL,
  payment_id   uuid NOT NULL,
  bill_id      uuid NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  FOREIGN KEY (society_id, payment_id) REFERENCES payment (society_id, id),
  FOREIGN KEY (society_id, bill_id) REFERENCES bill (society_id, id),
  UNIQUE (payment_id, bill_id)
);
CREATE INDEX allocation_bill_idx ON payment_allocation (bill_id);

CREATE TABLE receipt (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  payment_id uuid NOT NULL UNIQUE,
  number     text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (society_id, number),
  FOREIGN KEY (society_id, payment_id) REFERENCES payment (society_id, id)
);

-- Each society collects into its own Razorpay account. Secrets are encrypted by the app.
CREATE TABLE society_payment_account (
  society_id        uuid PRIMARY KEY REFERENCES society(id),
  key_id            text NOT NULL,
  key_secret_enc    text NOT NULL,
  webhook_secret_enc text NOT NULL,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

-- Row-level security -------------------------------------------------------

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['billing_settings', 'charge_head', 'charge_rate', 'counter', 'bill',
    'bill_line', 'payment', 'payment_allocation', 'receipt', 'society_payment_account']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id())',
      t || '_scope', t);
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE ON billing_settings, charge_head, counter, bill, payment,
  payment_allocation, society_payment_account TO societyhub_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON charge_rate TO societyhub_app;
-- Lines and receipts are never changed after they are written.
GRANT SELECT, INSERT ON bill_line, receipt TO societyhub_app;
