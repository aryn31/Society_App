import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { PropertyModule } from '../property/index.js';
import { BillingController } from './billing.controller.js';
import { BillsService } from './bills.service.js';
import { ChargesService } from './charges.service.js';
import { PaymentGateway, RazorpayGateway } from './gateway.js';
import { JobsService } from './jobs.service.js';
import { LedgerService } from './ledger.service.js';
import { PaymentsService } from './payments.service.js';
import { PdfService } from './pdf.service.js';
import { WebhookController } from './webhook.controller.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, PropertyModule],
  controllers: [BillingController, WebhookController],
  providers: [
    ChargesService, LedgerService, BillsService, PaymentsService, PdfService, JobsService,
    { provide: PaymentGateway, useClass: RazorpayGateway },
  ],
  exports: [BillsService, JobsService],
})
export class BillingModule {}
