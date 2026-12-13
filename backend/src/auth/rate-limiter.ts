import { HttpException, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { DatabaseService } from '../database/index.js';

/** Fixed-window counter kept in the database, so it holds across app instances. */
@Injectable()
export class RateLimiter {
  constructor(private readonly db: DatabaseService) {}

  async hit(key: string, limit: number, windowSeconds: number): Promise<void> {
    const size = windowSeconds * 1000;
    const windowStart = new Date(Math.floor(Date.now() / size) * size);
    // Committed on its own, so a failed request still counts.
    const hits = await this.db.run({}, async (tx) => {
      const row = await tx
        .insertInto('rate_limit')
        .values({ key, window_start: windowStart, hits: 1 })
        .onConflict((oc) =>
          oc.columns(['key', 'window_start']).doUpdateSet({ hits: sql`rate_limit.hits + 1` }),
        )
        .returning('hits')
        .executeTakeFirstOrThrow();
      return row.hits;
    });
    if (hits > limit) throw new HttpException('Too many attempts. Try again later.', 429);
  }
}
