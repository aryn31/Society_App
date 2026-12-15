import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/index.js';
import { decrypt, encrypt } from '../common/crypto.js';
import { CONFIG, type Config } from '../config.js';
import { DatabaseService, type Tx } from '../database/index.js';
import type { CreateChargeDto, PaymentAccountDto, SettingsDto, UpdateChargeDto } from './billing.dto.js';
import type { GatewayCredentials } from './gateway.js';

export const DEFAULT_SETTINGS = { due_day: 10, late_fee_paise: 0, grace_days: 0 };

@Injectable()
export class ChargesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  private record(tx: Tx, societyId: string, actorUserId: string, action: string, entityId: string, detail: Record<string, unknown> = {}) {
    return this.audit.record(tx, { societyId, actorUserId, action, entityType: action.split('.')[0]!, entityId, detail });
  }

  // --- charge heads -----------------------------------------------------------

  async list(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const heads = await this.heads(tx);
      const rates = await tx.selectFrom('charge_rate').select(['head_id', 'flat_type', 'amount_paise']).orderBy('flat_type').execute();
      return heads.map((h) => ({
        id: h.id, name: h.name, basis: h.basis, amountPaise: h.amount_paise, taxBp: h.tax_bp, active: h.active,
        rates: rates.filter((r) => r.head_id === h.id).map((r) => ({ flatType: r.flat_type, amountPaise: r.amount_paise })),
      }));
    });
  }

  heads(tx: Tx) {
    return tx.selectFrom('charge_head').selectAll().orderBy('name').execute();
  }

  rates(tx: Tx) {
    return tx.selectFrom('charge_rate').selectAll().execute();
  }

  create(societyId: string, input: CreateChargeDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const head = await tx.insertInto('charge_head')
        .values({ society_id: societyId, name: input.name, basis: input.basis, amount_paise: input.amountPaise, tax_bp: input.taxBp ?? 0 })
        .returning('id').executeTakeFirstOrThrow();
      await this.record(tx, societyId, actorUserId, 'charge.created', head.id, { name: input.name });
      return head;
    });
  }

  update(societyId: string, headId: string, input: UpdateChargeDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const head = await tx.updateTable('charge_head')
        .set({ name: input.name, amount_paise: input.amountPaise, tax_bp: input.taxBp, active: input.active })
        .where('id', '=', headId).returning('basis').executeTakeFirst();
      if (!head) throw new NotFoundException('Charge not found');
      if (input.rates) {
        if (head.basis !== 'flat' && input.rates.length) throw new BadRequestException('Only per-flat charges can differ by flat type');
        await tx.deleteFrom('charge_rate').where('head_id', '=', headId).execute();
        const seen = new Set<string>();
        for (const rate of input.rates) {
          const flatType = rate.flatType.toLowerCase();
          if (seen.has(flatType)) throw new BadRequestException(`Flat type ${rate.flatType} is listed twice`);
          seen.add(flatType);
          await tx.insertInto('charge_rate')
            .values({ society_id: societyId, head_id: headId, flat_type: flatType, amount_paise: rate.amountPaise })
            .execute();
        }
      }
      // Bills already issued keep the amounts they were issued with.
      await this.record(tx, societyId, actorUserId, 'charge.updated', headId, { name: input.name });
    });
  }

  // --- settings ---------------------------------------------------------------

  async settings(tx: Tx) {
    return (await tx.selectFrom('billing_settings').select(['due_day', 'late_fee_paise', 'grace_days']).executeTakeFirst()) ?? DEFAULT_SETTINGS;
  }

  getSettings(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const s = await this.settings(tx);
      return { dueDay: s.due_day, lateFeePaise: s.late_fee_paise, graceDays: s.grace_days };
    });
  }

  saveSettings(societyId: string, input: SettingsDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const values = { due_day: input.dueDay, late_fee_paise: input.lateFeePaise, grace_days: input.graceDays };
      await tx.insertInto('billing_settings').values({ society_id: societyId, ...values })
        .onConflict((oc) => oc.column('society_id').doUpdateSet(values)).execute();
      await this.record(tx, societyId, actorUserId, 'billing.settings_changed', societyId, { ...input });
    });
  }

  // --- the society's own payment account --------------------------------------

  accountStatus(societyId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const row = await tx.selectFrom('society_payment_account').select('key_id').executeTakeFirst();
      return { configured: Boolean(row), keyId: row?.key_id ?? null };
    });
  }

  saveAccount(societyId: string, input: PaymentAccountDto, actorUserId: string) {
    return this.db.run({ societyId }, async (tx) => {
      const values = {
        key_id: input.keyId,
        key_secret_enc: encrypt(input.keySecret, this.config.encryptionKey),
        webhook_secret_enc: encrypt(input.webhookSecret, this.config.encryptionKey),
        updated_at: new Date(),
      };
      await tx.insertInto('society_payment_account').values({ society_id: societyId, ...values })
        .onConflict((oc) => oc.column('society_id').doUpdateSet(values)).execute();
      // The secrets never go into the audit log.
      await this.record(tx, societyId, actorUserId, 'payment_account.changed', societyId, { keyId: input.keyId });
    });
  }

  /** Decrypted only where a payment is made or checked; never returned by the API. */
  async credentials(tx: Tx): Promise<(GatewayCredentials & { webhookSecret: string }) | null> {
    const row = await tx.selectFrom('society_payment_account').selectAll().executeTakeFirst();
    if (!row) return null;
    return {
      keyId: row.key_id,
      keySecret: decrypt(row.key_secret_enc, this.config.encryptionKey),
      webhookSecret: decrypt(row.webhook_secret_enc, this.config.encryptionKey),
    };
  }
}
