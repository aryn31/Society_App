-- Milestone 5: assets and jobs, staff and vendors, expenses and budgets.

CREATE TABLE staff (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  name       text NOT NULL,
  phone      text,
  job_title  text NOT NULL,
  duty_start time,
  duty_end   time,
  duty_days  text,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (society_id, id)
);

CREATE TABLE vendor (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES society(id),
  name       text NOT NULL,
  phone      text,
  service    text NOT NULL,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (society_id, id)
);

CREATE TABLE attendance (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id  uuid NOT NULL,
  staff_id    uuid NOT NULL,
  work_date   date NOT NULL,
  status      text NOT NULL CHECK (status IN ('present', 'absent', 'leave')),
  recorded_by uuid NOT NULL REFERENCES app_user(id),
  FOREIGN KEY (society_id, staff_id) REFERENCES staff (society_id, id),
  UNIQUE (staff_id, work_date)
);

CREATE TABLE contract (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL,
  vendor_id    uuid NOT NULL,
  title        text NOT NULL,
  starts_on    date NOT NULL,
  ends_on      date NOT NULL,
  amount_paise integer CHECK (amount_paise >= 0),
  reminded_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id, vendor_id) REFERENCES vendor (society_id, id),
  CHECK (ends_on >= starts_on)
);

CREATE TABLE asset (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id  uuid NOT NULL,
  name        text NOT NULL,
  category    text NOT NULL CHECK (category IN (
    'lift', 'generator', 'water_pump', 'electrical', 'plumbing', 'cctv', 'fire_safety',
    'cleaning', 'garden', 'clubhouse', 'hostel', 'common_area', 'other')),
  location    text,
  notes       text,
  repeat_days integer CHECK (repeat_days > 0),
  staff_id    uuid,
  vendor_id   uuid,
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id) REFERENCES society(id),
  FOREIGN KEY (society_id, staff_id) REFERENCES staff (society_id, id),
  FOREIGN KEY (society_id, vendor_id) REFERENCES vendor (society_id, id),
  UNIQUE (society_id, id)
);

CREATE TABLE job (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL,
  asset_id     uuid,
  title        text NOT NULL,
  description  text,
  due_date     date NOT NULL,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  staff_id     uuid,
  vendor_id    uuid,
  cost_paise   integer CHECK (cost_paise >= 0),
  completed_at timestamptz,
  reminded_at  timestamptz,
  created_by   uuid REFERENCES app_user(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id) REFERENCES society(id),
  FOREIGN KEY (society_id, asset_id) REFERENCES asset (society_id, id),
  FOREIGN KEY (society_id, staff_id) REFERENCES staff (society_id, id),
  FOREIGN KEY (society_id, vendor_id) REFERENCES vendor (society_id, id)
);
CREATE INDEX job_society_idx ON job (society_id, status, due_date);
CREATE INDEX job_asset_idx ON job (asset_id);

CREATE TABLE expense (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL,
  category     text NOT NULL CHECK (category IN (
    'salaries', 'repairs', 'utilities', 'security', 'cleaning', 'garden', 'insurance', 'events', 'admin', 'other')),
  description  text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  expense_date date NOT NULL,
  vendor_id    uuid,
  job_id       uuid REFERENCES job(id),
  status       text NOT NULL DEFAULT 'paid' CHECK (status IN ('due', 'paid')),
  paid_on      date,
  reference    text,
  created_by   uuid NOT NULL REFERENCES app_user(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (society_id) REFERENCES society(id),
  FOREIGN KEY (society_id, vendor_id) REFERENCES vendor (society_id, id),
  CHECK ((status = 'paid') = (paid_on IS NOT NULL))
);
CREATE INDEX expense_society_idx ON expense (society_id, expense_date DESC);

CREATE TABLE budget (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id   uuid NOT NULL REFERENCES society(id),
  category     text NOT NULL,
  month        date NOT NULL CHECK (date_trunc('month', month) = month),
  amount_paise integer NOT NULL CHECK (amount_paise >= 0),
  UNIQUE (society_id, category, month)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['staff', 'vendor', 'attendance', 'contract', 'asset', 'job', 'expense', 'budget'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (society_id = current_society_id()) WITH CHECK (society_id = current_society_id())', t || '_all', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO societyhub_app', t);
  END LOOP;
END $$;
GRANT DELETE ON expense, budget, attendance, contract TO societyhub_app;
