import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';
import type { Tx } from '../database/index.js';

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export const hashPassword = (password: string): Promise<string> =>
  argon2.hash(password, { type: argon2.argon2id });

export const verifyPassword = (hash: string, password: string): Promise<boolean> =>
  argon2.verify(hash, password);

@Injectable()
export class UsersService {
  findByEmail(tx: Tx, email: string) {
    return tx.selectFrom('app_user').selectAll().where('email', '=', email).executeTakeFirst();
  }

  findPublicByIds(tx: Tx, ids: string[]) {
    if (!ids.length) return Promise.resolve([]);
    return tx.selectFrom('app_user').select(['id', 'name', 'email']).where('id', 'in', ids).execute();
  }

  async create(
    tx: Tx,
    user: { email: string; name: string; passwordHash: string; totpSecretEnc?: string },
  ): Promise<string> {
    const row = await tx
      .insertInto('app_user')
      .values({
        email: user.email,
        name: user.name,
        password_hash: user.passwordHash,
        is_platform_owner: user.totpSecretEnc !== undefined,
        totp_secret_enc: user.totpSecretEnc ?? null,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return row.id;
  }
}
