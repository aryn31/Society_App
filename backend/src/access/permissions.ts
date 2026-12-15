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
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export const can = (roles: Role[], permission: Permission): boolean =>
  roles.some((role) => (PERMISSIONS[permission] as Role[]).includes(role));
