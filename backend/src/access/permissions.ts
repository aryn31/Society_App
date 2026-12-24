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
  'upkeep.read': ['society_admin', 'committee', 'treasurer', 'staff'],
  'upkeep.manage': ['society_admin', 'committee'],
  'upkeep.work': ['society_admin', 'committee', 'staff'],
  'staff.read': ['society_admin', 'committee', 'treasurer'],
  'staff.manage': ['society_admin', 'committee'],
  'accounts.read': ['society_admin', 'treasurer', 'committee'],
  'accounts.manage': ['society_admin', 'treasurer'],
  'gate.read': ['society_admin', 'committee', 'guard'],
  'gate.work': ['society_admin', 'guard'],
  'parking.read': ['society_admin', 'committee', 'guard'],
  'parking.manage': ['society_admin'],
  'events.manage': ['society_admin', 'committee'],
  'documents.manage': ['society_admin', 'committee'],
  'listings.moderate': ['society_admin', 'committee'],
  'support.raise': ['society_admin'],
  'contacts.manage': ['society_admin', 'committee'],
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export const can = (roles: Role[], permission: Permission): boolean =>
  roles.some((role) => (PERMISSIONS[permission] as Role[]).includes(role));

/** What a group manager may read inside the societies of their group. Never anything that changes data. */
const GROUP_VIEW: Permission[] = [
  'society.read', 'members.read', 'property.read', 'billing.read', 'lookup.read',
  'blacklist.read', 'complaints.manage', 'notices.manage', 'bookings.manage', 'dashboard.read',
  'upkeep.read', 'staff.read', 'accounts.read', 'gate.read', 'parking.read',
];

export const groupViewCan = (permission: Permission): boolean => GROUP_VIEW.includes(permission);
