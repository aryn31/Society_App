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

export interface Database {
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
