import type { Role } from '../database/index.js';

export const ROLES: Role[] = ['society_admin', 'treasurer', 'committee', 'resident', 'guard', 'staff'];

const PERMISSIONS = {
  'society.read': ROLES,
  'members.read': ['society_admin', 'treasurer', 'committee'],
  'members.manage': ['society_admin'],
  'audit.read': ['society_admin'],
  'society.manage': ['society_admin'],
  'property.read': ['society_admin', 'treasurer', 'committee'],
  'property.manage': ['society_admin'],
  'join.review': ['society_admin', 'committee'],
  'billing.read': ['society_admin', 'treasurer', 'committee'],
  'billing.manage': ['society_admin', 'treasurer'],
  'billing.account': ['society_admin'],
  'lookup.read': ['society_admin', 'treasurer', 'committee', 'guard'],
  'bookings.manage': ['society_admin', 'committee'],
  'blacklist.read': ['society_admin', 'committee', 'guard'],
  'blacklist.manage': ['society_admin', 'committee'],
  'complaints.manage': ['society_admin', 'committee'],
  'notices.manage': ['society_admin', 'committee'],
  'dashboard.read': ['society_admin', 'treasurer', 'committee'],
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export const can = (roles: Role[], permission: Permission): boolean =>
  roles.some((role) => (PERMISSIONS[permission] as Role[]).includes(role));

/** What a group manager may read inside the societies of their group. Never anything that changes data. */
const GROUP_VIEW: Permission[] = [
  'society.read', 'members.read', 'property.read', 'billing.read', 'lookup.read',
  'blacklist.read', 'complaints.manage', 'notices.manage', 'bookings.manage', 'dashboard.read',
];

export const groupViewCan = (permission: Permission): boolean => GROUP_VIEW.includes(permission);
