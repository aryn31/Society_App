import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/index.js';
import { DatabaseService, type Period, type Tx } from '../database/index.js';
import type { CreatePlanDto, UpdatePlanDto } from './plans.dto.js';

const MONTHS: Record<Period, number> = { monthly: 1, quarterly: 3, yearly: 12 };

@Injectable()
export class PlansService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.db.run({ platform: true }, (tx) =>
      tx.selectFrom('plan').selectAll().orderBy('price_paise').orderBy('name').execute(),
    );
  }

  create(input: CreatePlanDto, actorUserId: string) {
    return this.db.run({ platform: true }, async (tx) => {
      const plan = await tx.insertInto('plan')
        .values({ name: input.name, period: input.period, price_paise: input.pricePaise, features: input.features ?? [] })
        .returningAll()
        .executeTakeFirstOrThrow();
      await this.record(tx, actorUserId, 'plan.created', plan.id, { ...input });
      return plan;
    });
  }

  update(planId: string, input: UpdatePlanDto, actorUserId: string) {
    return this.db.run({ platform: true }, async (tx) => {
      const changes = {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.pricePaise !== undefined && { price_paise: input.pricePaise }),
        ...(input.features !== undefined && { features: input.features }),
        ...(input.active !== undefined && { active: input.active }),
      };
      if (!Object.keys(changes).length) throw new BadRequestException('Nothing to change');
      const plan = await tx.updateTable('plan').set(changes).where('id', '=', planId).returningAll().executeTakeFirst();
      if (!plan) throw new NotFoundException('Plan not found');
      await this.record(tx, actorUserId, 'plan.updated', planId, { ...input });
      return plan;
    });
  }

  /** Runs in the caller's platform transaction. The newest subscription is the current one. */
  async subscribe(tx: Tx, societyId: string, planId: string, startsOn: string | undefined, actorUserId: string) {
    const plan = await tx.selectFrom('plan').select(['name', 'period', 'price_paise'])
      .where('id', '=', planId).where('active', '=', true).executeTakeFirst();
    if (!plan) throw new BadRequestException('Choose an active plan');
    const start = startsOn ? sql<string>`${startsOn}::date` : sql<string>`CURRENT_DATE`;
    const row = await tx.insertInto('subscription')
      .values({
        society_id: societyId,
        plan_id: planId,
        price_paise: plan.price_paise,
        starts_on: start,
        ends_on: sql`(${start} + make_interval(months => ${MONTHS[plan.period]}))::date`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await this.audit.record(tx, {
      societyId,
      actorUserId,
      action: 'subscription.started',
      entityType: 'subscription',
      entityId: row.id,
      detail: { name: plan.name },
    });
  }

  current(tx: Tx, societyId: string) {
    return tx.selectFrom('subscription')
      .innerJoin('plan', 'plan.id', 'subscription.plan_id')
      .select(['subscription.id', 'plan.id as plan_id', 'plan.name', 'plan.period', 'subscription.price_paise', 'subscription.starts_on', 'subscription.ends_on'])
      .where('subscription.society_id', '=', societyId)
      .orderBy('subscription.created_at', 'desc')
      .limit(1)
      .executeTakeFirst();
  }

  private record(tx: Tx, actorUserId: string, action: string, id: string, detail: Record<string, unknown>) {
    return this.audit.record(tx, { societyId: null, actorUserId, action, entityType: 'plan', entityId: id, detail });
  }
}
