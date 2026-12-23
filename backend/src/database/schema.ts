import type { ColumnType, Generated } from 'kysely';

type CreatedAt = ColumnType<Date, never, never>;
type NullableDate = ColumnType<Date | null, Date | null | undefined, Date | null>;

export type Role =
  | 'society_admin'
  | 'treasurer'
  | 'committee'
  | 'resident'
  | 'guard'
  | 'staff';

export type SocietyStatus = 'setup' | 'active' | 'grace' | 'restricted' | 'suspended';

export type BillStatus = 'issued' | 'cancelled';
export type PaymentMethod = 'online' | 'cash' | 'cheque' | 'bank_transfer';
export type PaymentStatus = 'pending' | 'succeeded' | 'failed' | 'bounced';
export type ChargeBasis = 'flat' | 'sqft' | 'car' | 'two_wheeler';

export type BookingStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type BlacklistKind = 'resident' | 'visitor' | 'vendor' | 'other';

export type ComplaintCategory = 'plumbing' | 'electrical' | 'lift' | 'cleaning' | 'security' | 'parking' | 'noise' | 'water' | 'other';
export type ComplaintPriority = 'low' | 'medium' | 'high';
export type ComplaintStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type NoticeKind = 'notice' | 'circular' | 'water' | 'power';
export type NoticeAudience = 'all' | 'tower' | 'role' | 'flat';

export type Relation = 'owner' | 'tenant' | 'family';
export type Period = 'monthly' | 'quarterly' | 'yearly';
export type VehicleKind = 'car' | 'two_wheeler' | 'other';

export interface EmergencyContact {
  name: string;
  phone: string;
}

export interface Database {
  plan: {
    id: Generated<string>;
    name: string;
    period: Period;
    price_paise: number;
    features: Generated<string[]>;
    active: Generated<boolean>;
    created_at: CreatedAt;
  };
  subscription: {
    id: Generated<string>;
    society_id: string;
    plan_id: string;
    starts_on: string;
    ends_on: ColumnType<string, unknown, never>;
    price_paise: number;
    created_at: CreatedAt;
  };
  tower: { id: Generated<string>; society_id: string; name: string };
  flat: {
    id: Generated<string>;
    society_id: string;
    tower_id: string;
    number: string;
    floor: number | null;
    type: string | null;
    area_sqft: number | null;
  };
  occupancy: {
    id: Generated<string>;
    society_id: string;
    flat_id: string;
    relation: Relation;
    name: string;
    email: string | null;
    phone: string | null;
    lives_here: Generated<boolean>;
    moved_in: Generated<string>;
    moved_out: ColumnType<string | null, never, string>;
  };
  vehicle: {
    id: Generated<string>;
    society_id: string;
    flat_id: string;
    number: string;
    kind: VehicleKind;
  };
  parking_slot: {
    id: Generated<string>;
    society_id: string;
    flat_id: string;
    number: string;
  };
  email_code: { email: string; code_hash: string; attempts: Generated<number>; expires_at: Date };
  join_request: {
    id: Generated<string>;
    society_id: string;
    flat_id: string;
    user_id: string;
    relation: Relation;
    status: Generated<'pending' | 'approved' | 'rejected'>;
    decided_by: ColumnType<string | null, never, string>;
    decided_at: ColumnType<Date | null, never, Date>;
    created_at: CreatedAt;
  };
  app_user: {
    id: Generated<string>;
    email: string;
    name: string;
    password_hash: string;
    is_platform_owner: Generated<boolean>;
    totp_secret_enc: string | null;
    totp_last_step: ColumnType<string | null, never, string | number | null>;
    created_at: CreatedAt;
  };
  session: {
    id: Generated<string>;
    user_id: string;
    refresh_hash: string;
    previous_refresh_hash: string | null;
    mfa: Generated<boolean>;
    expires_at: Date;
    revoked_at: NullableDate;
    created_at: CreatedAt;
  };
  password_reset: {
    token_hash: string;
    user_id: string;
    expires_at: Date;
    used_at: NullableDate;
  };
  rate_limit: { key: string; window_start: Date; hits: number };
  society: {
    id: Generated<string>;
    name: string;
    address: string;
    registration_details: string | null;
    status: Generated<SocietyStatus>;
    rules: ColumnType<string | null, never, string | null>;
    emergency_contacts: ColumnType<EmergencyContact[], never, string>;
    join_code: ColumnType<string, never, unknown>;
    group_id: ColumnType<string | null, string | null | undefined, string | null>;
    created_at: CreatedAt;
  };
  membership: {
    id: Generated<string>;
    society_id: string;
    user_id: string;
    role: Role;
    created_at: CreatedAt;
    ended_at: NullableDate;
  };
  invitation: {
    id: Generated<string>;
    society_id: string;
    email: string;
    name: string;
    role: Role;
    token_hash: string;
    invited_by: string;
    expires_at: Date;
    accepted_at: NullableDate;
    revoked_at: NullableDate;
    created_at: CreatedAt;
  };
  audit_log: {
    id: Generated<string>;
    society_id: string | null;
    actor_user_id: string | null;
    action: string;
    entity_type: string;
    entity_id: string;
    detail: ColumnType<Record<string, unknown>, string, never>;
    created_at: CreatedAt;
  };
  billing_settings: { society_id: string; due_day: number; late_fee_paise: number; grace_days: number };
  charge_head: {
    id: Generated<string>;
    society_id: string;
    name: string;
    basis: ChargeBasis;
    amount_paise: number;
    tax_bp: Generated<number>;
    active: Generated<boolean>;
  };
  charge_rate: { id: Generated<string>; society_id: string; head_id: string; flat_type: string; amount_paise: number };
  counter: { society_id: string; name: string; value: number };
  bill: {
    id: Generated<string>;
    society_id: string;
    flat_id: string;
    number: string;
    period: string;
    due_date: string;
    status: Generated<BillStatus>;
    total_paise: number;
    late_fee_applied: Generated<boolean>;
    cancelled_reason: string | null;
    last_reminded_at: Date | null;
    created_at: CreatedAt;
  };
  bill_line: {
    id: Generated<string>;
    society_id: string;
    bill_id: string;
    seq: Generated<string>;
    kind: 'charge' | 'late_fee' | 'adjustment';
    description: string;
    amount_paise: number;
    tax_paise: Generated<number>;
  };
  payment: {
    id: Generated<string>;
    society_id: string;
    flat_id: string;
    method: PaymentMethod;
    amount_paise: number;
    status: PaymentStatus;
    received_on: string | null;
    reference: string | null;
    note: string | null;
    gateway_order_id: string | null;
    gateway_payment_id: string | null;
    recorded_by: string | null;
    created_at: CreatedAt;
  };
  payment_allocation: { id: Generated<string>; society_id: string; payment_id: string; bill_id: string; amount_paise: number };
  receipt: { id: Generated<string>; society_id: string; payment_id: string; number: string; created_at: CreatedAt };
  society_payment_account: {
    society_id: string;
    key_id: string;
    key_secret_enc: string;
    webhook_secret_enc: string;
    updated_at: ColumnType<Date, never, Date>;
  };
  society_group: { id: Generated<string>; name: string; created_at: CreatedAt };
  group_manager: { group_id: string; user_id: string; created_at: CreatedAt };
  booking: {
    id: Generated<string>;
    society_id: string;
    user_id: string;
    facility: Generated<string>;
    title: string;
    event_date: string;
    start_time: string;
    end_time: string;
    guests: number | null;
    note: string | null;
    status: Generated<BookingStatus>;
    decided_by: ColumnType<string | null, never, string>;
    decided_at: ColumnType<Date | null, never, Date>;
    created_at: CreatedAt;
  };
  blacklist_entry: {
    id: Generated<string>;
    society_id: string;
    kind: BlacklistKind;
    name: string;
    phone: string | null;
    flat_label: string | null;
    vehicle_number: string | null;
    reason: string;
    created_by: string;
    created_at: CreatedAt;
    lifted_at: ColumnType<Date | null, never, Date>;
    lifted_by: ColumnType<string | null, never, string>;
    lift_note: ColumnType<string | null, never, string | null>;
  };
  subscription_payment: {
    id: Generated<string>;
    society_id: string;
    subscription_id: string;
    amount_paise: number;
    received_on: Generated<string>;
    reference: string | null;
    note: string | null;
    recorded_by: string;
    created_at: CreatedAt;
  };
  notification: {
    id: Generated<string>;
    society_id: string;
    user_id: string;
    kind: string;
    title: string;
    body: Generated<string>;
    link: string | null;
    read_at: ColumnType<Date | null, never, Date>;
    email_status: ColumnType<'pending' | 'sent' | 'failed' | 'skipped', 'pending' | 'skipped' | undefined, 'pending' | 'sent' | 'failed' | 'skipped'>;
    email_attempts: ColumnType<number, never, number>;
    created_at: CreatedAt;
  };
  device_token: { id: Generated<string>; user_id: string; token: string; platform: 'android' | 'ios' | 'web'; created_at: CreatedAt };
  complaint: {
    id: Generated<string>;
    society_id: string;
    number: string;
    created_by: string;
    flat_id: string | null;
    category: ComplaintCategory;
    priority: ColumnType<ComplaintPriority, ComplaintPriority | undefined, ComplaintPriority>;
    title: string;
    description: string;
    status: ColumnType<ComplaintStatus, ComplaintStatus | undefined, ComplaintStatus>;
    assigned_to: ColumnType<string | null, never, string | null>;
    resolution_note: ColumnType<string | null, never, string | null>;
    resolved_at: ColumnType<Date | null, never, Date | null>;
    closed_at: ColumnType<Date | null, never, Date>;
    rating: ColumnType<number | null, never, number | null>;
    created_at: CreatedAt;
  };
  complaint_event: {
    id: Generated<string>;
    society_id: string;
    complaint_id: string;
    actor_user_id: string | null;
    kind: 'comment' | 'status' | 'assigned' | 'priority' | 'rating';
    body: Generated<string>;
    internal: Generated<boolean>;
    created_at: CreatedAt;
  };
  notice: {
    id: Generated<string>;
    society_id: string;
    kind: NoticeKind;
    title: string;
    body: string;
    audience: Generated<NoticeAudience>;
    created_by: string;
    created_at: CreatedAt;
  };
  notice_target: { society_id: string; notice_id: string; value: string };
}
