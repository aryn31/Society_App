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
import { can, type Permission } from './permissions.js';

const PERMISSION = 'access:permission';
export const RequirePermission = (permission: Permission) => SetMetadata(PERMISSION, permission);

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
    if (!can(roles, permission)) throw denied;
    return true;
  }
}
