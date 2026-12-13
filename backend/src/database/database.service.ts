import { Inject, Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Kysely, PostgresDialect, sql, Transaction } from 'kysely';
import pg from 'pg';
import { CONFIG, type Config } from '../config.js';
import type { Database } from './schema.js';

export type Tx = Transaction<Database>;

// Calendar dates stay as "YYYY-MM-DD" text, free of time-zone shifts.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

/** What row-level security lets one transaction see. Empty means no tenant data. */
export interface Scope {
  societyId?: string;
  userId?: string;
  inviteHash?: string;
  joinCode?: string;
  platform?: boolean;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnApplicationShutdown {
  private readonly db: Kysely<Database>;

  constructor(@Inject(CONFIG) config: Config) {
    this.db = new Kysely<Database>({
      dialect: new PostgresDialect({
        pool: new pg.Pool({ connectionString: config.databaseUrl, max: 10 }),
      }),
    });
  }

  /** Refuse to start with a role that would silently skip tenant isolation. */
  async onModuleInit(): Promise<void> {
    const { rows } = await sql<{ unsafe: boolean }>`
      SELECT rolsuper OR rolbypassrls
             OR EXISTS (SELECT 1 FROM pg_tables
                        WHERE schemaname = 'public' AND tableowner = current_user) AS unsafe
      FROM pg_roles WHERE rolname = current_user`.execute(this.db);
    if (rows[0]?.unsafe !== false) {
      throw new Error('DATABASE_URL must use a role that is subject to row-level security');
    }
  }

  /**
   * The only way to reach the database. Scope settings are local to the
   * transaction, so they cannot leak to the next user of a pooled connection.
   */
  run<T>(scope: Scope, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (tx) => {
      await sql`SELECT
        set_config('app.society_id', ${scope.societyId ?? ''}, true),
        set_config('app.user_id', ${scope.userId ?? ''}, true),
        set_config('app.invite_hash', ${scope.inviteHash ?? ''}, true),
        set_config('app.join_code', ${scope.joinCode ?? ''}, true),
        set_config('app.platform', ${scope.platform ? 'on' : ''}, true)`.execute(tx);
      return work(tx);
    });
  }

  async onApplicationShutdown(): Promise<void> {
    await this.db.destroy();
  }
}
