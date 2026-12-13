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
}
