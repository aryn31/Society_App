export type Role = 'society_admin' | 'treasurer' | 'committee' | 'resident' | 'guard' | 'staff';

export const ROLE_NAMES: Record<Role, string> = {
  society_admin: 'Society admin',
  treasurer: 'Treasurer',
  committee: 'Committee member',
  resident: 'Resident',
  guard: 'Security guard',
  staff: 'Staff',
};

export interface Me {
  id: string;
  email: string;
  name: string;
  platformOwner: boolean;
  societies: { id: string; name: string; status: string; roles: Role[] }[];
}

export interface Society {
  id: string;
  name: string;
  address: string;
  registration_details: string | null;
  status: string;
  created_at: string;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  since: string;
}

export interface Invitation {
  id: string;
  name: string;
  email: string;
  role: Role;
  expires_at: string;
}

export interface AuditEntry {
  id: string;
  action: string;
  actor_name: string | null;
  detail: Record<string, unknown>;
  created_at: string;
}
