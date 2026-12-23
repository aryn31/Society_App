import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';
import type { AuthedRequest } from '../auth/index.js';
import { MembershipsService } from './memberships.service.js';
import { can, groupViewCan, type Permission } from './permissions.js';

const PERMISSION = 'access:permission';
export const RequirePermission = (permission: Permission) => SetMetadata(PERMISSION, permission);

const ALLOW_RESTRICTED = 'access:allow-restricted';
/** Still allowed when the society's subscription has lapsed: paying dues, reading the inbox. */
export const AllowWhenRestricted = () => SetMetadata(ALLOW_RESTRICTED, true);

/**
 * For routes under societies/:societyId. Roles are read from the database on
 * every request. A route with no declared permission is refused.
 */
@Injectable()
export class SocietyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly memberships: MembershipsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const { societyId } = request.params;
    const permission = this.reflector.get<Permission | undefined>(PERMISSION, context.getHandler());
    // Same answer for "no such society" and "not a member".
    const denied = new ForbiddenException('You do not have access to this');
    if (!permission || typeof societyId !== 'string' || !isUUID(societyId)) throw denied;
    const roles = await this.memberships.rolesOf(societyId, request.principal.userId);
    const reads = request.method === 'GET' || request.method === 'HEAD';
    if (!can(roles, permission)) {
      // A manager of the society's group may look, never change anything.
      const looking = roles.length === 0 && reads && groupViewCan(permission)
        && (await this.memberships.isGroupViewer(societyId, request.principal.userId));
      if (!looking) throw denied;
    }
    // A lapsed subscription limits the society, not the platform owner's tools.
    const status = await this.memberships.societyStatus(societyId);
    if (status === 'suspended') {
      throw new ForbiddenException('This society is suspended because its subscription was not renewed. Contact the platform owner.');
    }
    if (status === 'restricted' && !reads && !this.reflector.get<boolean | undefined>(ALLOW_RESTRICTED, context.getHandler())) {
      throw new ForbiddenException('This society\'s subscription has lapsed. Records are read-only until it is renewed.');
    }
    return true;
  }
}
