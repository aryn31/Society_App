import {
  Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Res, StreamableFile, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AllowWhenRestricted, RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { PageQuery } from '../common/page.dto.js';
import { DatabaseService } from '../database/index.js';
import {
  AdjustmentDto, BillQuery, CancelBillDto, CreateChargeDto, IssueDto, PaymentAccountDto, PayDto, PeriodQuery,
  RecordPaymentDto, RemindDto, ReportQuery, SettingsDto, UpdateChargeDto, VerifyPaymentDto,
} from './billing.dto.js';
import { BillsService } from './bills.service.js';
import { ChargesService } from './charges.service.js';
import { PaymentsService } from './payments.service.js';
import { PdfService } from './pdf.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

const csvCell = (value: unknown) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // stops spreadsheets running a cell as a formula
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const rupees = (paise: number) => (paise / 100).toFixed(2);

@ApiTags('billing')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class BillingController {
  constructor(
    private readonly db: DatabaseService,
    private readonly charges: ChargesService,
    private readonly bills: BillsService,
    private readonly payments: PaymentsService,
    private readonly pdf: PdfService,
  ) {}

  // --- set-up -----------------------------------------------------------------

  @Get('billing/charges') @RequirePermission('billing.read')
  listCharges(@Param('societyId') societyId: string) {
    return this.charges.list(societyId);
  }

  @Post('billing/charges') @RequirePermission('billing.manage')
  addCharge(@Param('societyId') societyId: string, @Body() body: CreateChargeDto, @CurrentUser() user: Principal) {
    return this.charges.create(societyId, body, user.userId);
  }

  @Put('billing/charges/:headId') @HttpCode(204) @RequirePermission('billing.manage')
  async updateCharge(@Param('societyId') societyId: string, @Id('headId') headId: string, @Body() body: UpdateChargeDto, @CurrentUser() user: Principal) {
    await this.charges.update(societyId, headId, body, user.userId);
  }

  @Get('billing/settings') @RequirePermission('billing.read')
  settings(@Param('societyId') societyId: string) {
    return this.charges.getSettings(societyId);
  }

  @Put('billing/settings') @HttpCode(204) @RequirePermission('billing.manage')
  async saveSettings(@Param('societyId') societyId: string, @Body() body: SettingsDto, @CurrentUser() user: Principal) {
    await this.charges.saveSettings(societyId, body, user.userId);
  }

  @Get('billing/payment-account') @RequirePermission('billing.account')
  account(@Param('societyId') societyId: string) {
    return this.charges.accountStatus(societyId);
  }

  @Put('billing/payment-account') @HttpCode(204) @RequirePermission('billing.account')
  async saveAccount(@Param('societyId') societyId: string, @Body() body: PaymentAccountDto, @CurrentUser() user: Principal) {
    await this.charges.saveAccount(societyId, body, user.userId);
  }

  // --- the monthly run --------------------------------------------------------

  @Get('billing/preview') @RequirePermission('billing.manage')
  preview(@Param('societyId') societyId: string, @Query() query: PeriodQuery) {
    return this.bills.preview(societyId, query.period);
  }

  @Post('billing/issue') @HttpCode(200) @RequirePermission('billing.manage')
  issue(@Param('societyId') societyId: string, @Body() body: IssueDto, @CurrentUser() user: Principal) {
    return this.bills.issue(societyId, body.period, user.userId);
  }

  @Get('billing/summary') @RequirePermission('billing.read')
  summary(@Param('societyId') societyId: string, @Query() query: PeriodQuery) {
    return this.bills.summary(societyId, query.period);
  }

  @Post('billing/reminders') @HttpCode(200) @RequirePermission('billing.manage')
  remind(@Param('societyId') societyId: string, @Body() body: RemindDto, @CurrentUser() user: Principal) {
    return this.bills.remind(societyId, body.period, user.userId);
  }

  // --- bills ------------------------------------------------------------------

  @Get('bills') @RequirePermission('billing.read')
  listBills(@Param('societyId') societyId: string, @Query() query: BillQuery) {
    return this.bills.list(societyId, query);
  }

  @Get('bills/:billId') @RequirePermission('billing.read')
  bill(@Param('societyId') societyId: string, @Id('billId') billId: string) {
    return this.bills.get(societyId, billId);
  }

  @Post('bills/:billId/cancel') @HttpCode(204) @RequirePermission('billing.manage')
  async cancel(@Param('societyId') societyId: string, @Id('billId') billId: string, @Body() body: CancelBillDto, @CurrentUser() user: Principal) {
    await this.bills.cancel(societyId, billId, body.reason, user.userId);
  }

  @Post('bills/:billId/adjustments') @HttpCode(204) @RequirePermission('billing.manage')
  async adjust(@Param('societyId') societyId: string, @Id('billId') billId: string, @Body() body: AdjustmentDto, @CurrentUser() user: Principal) {
    await this.bills.adjust(societyId, billId, body.description, body.amountPaise, user.userId);
  }

  // --- payments ---------------------------------------------------------------

  @Get('payments') @RequirePermission('billing.read')
  listPayments(@Param('societyId') societyId: string, @Query() query: PageQuery) {
    return this.payments.list(societyId, query);
  }

  @Post('payments') @RequirePermission('billing.manage') @AllowWhenRestricted()
  record(@Param('societyId') societyId: string, @Body() body: RecordPaymentDto, @CurrentUser() user: Principal) {
    return this.payments.recordOffline(societyId, body, user.userId);
  }

  @Post('payments/:paymentId/bounce') @HttpCode(204) @RequirePermission('billing.manage')
  async bounce(@Param('societyId') societyId: string, @Id('paymentId') paymentId: string, @CurrentUser() user: Principal) {
    await this.payments.bounce(societyId, paymentId, user.userId);
  }

  @Get('payments/:paymentId/receipt') @RequirePermission('billing.read')
  async receipt(@Param('societyId') societyId: string, @Id('paymentId') paymentId: string, @Res({ passthrough: true }) res: Response) {
    return this.sendReceipt(res, await this.payments.receipt(societyId, paymentId));
  }

  private async sendReceipt(res: Response, data: Awaited<ReturnType<PaymentsService['receipt']>>) {
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${data.number}.pdf"` });
    return new StreamableFile(await this.pdf.receipt(data));
  }

  // --- the collection report --------------------------------------------------

  @Get('billing/report') @RequirePermission('billing.read')
  async report(@Param('societyId') societyId: string, @Query() query: ReportQuery, @Res({ passthrough: true }) res: Response) {
    const report = await this.bills.report(societyId, query.period);
    if (query.format === 'csv') {
      const header = ['Flat', 'Billed to', 'Bill total (INR)', 'Paid (INR)', 'Balance (INR)', 'Status'];
      const lines = report.rows.map((r) => [r.flat, r.billedTo, rupees(r.totalPaise), rupees(r.paidPaise), rupees(r.balancePaise), r.status].map(csvCell).join(','));
      res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="collection-${query.period}.csv"` });
      return new StreamableFile(Buffer.from([header.join(','), ...lines].join('\n') + '\n', 'utf8'));
    }
    if (query.format === 'pdf') {
      const name = await this.db.run({ societyId }, async (tx) => (await tx.selectFrom('society').select('name').executeTakeFirstOrThrow()).name);
      res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="collection-${query.period}.pdf"` });
      return new StreamableFile(await this.pdf.report(report, name));
    }
    return report;
  }

  // --- the signed-in resident's own flats -------------------------------------

  @Get('my-flats/:flatId/account') @RequirePermission('society.read')
  myAccount(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @CurrentUser() user: Principal) {
    return this.payments.myAccount(societyId, flatId, user);
  }

  @Get('my-flats/:flatId/bills/:billId') @RequirePermission('society.read')
  myBill(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Id('billId') billId: string, @CurrentUser() user: Principal) {
    return this.payments.myBill(societyId, flatId, billId, user);
  }

  @Post('my-flats/:flatId/pay') @HttpCode(200) @RequirePermission('society.read') @AllowWhenRestricted()
  pay(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: PayDto, @CurrentUser() user: Principal) {
    return this.payments.startOnline(societyId, flatId, body.amountPaise, user);
  }

  @Post('my-flats/:flatId/pay/verify') @HttpCode(200) @RequirePermission('society.read') @AllowWhenRestricted()
  verify(@Param('societyId') societyId: string, @Id('flatId') flatId: string, @Body() body: VerifyPaymentDto, @CurrentUser() user: Principal) {
    return this.payments.verifyOnline(societyId, flatId, body, user);
  }

  @Get('my-flats/:flatId/payments/:paymentId/receipt') @RequirePermission('society.read')
  async myReceipt(
    @Param('societyId') societyId: string, @Id('flatId') flatId: string, @Id('paymentId') paymentId: string,
    @CurrentUser() user: Principal, @Res({ passthrough: true }) res: Response,
  ) {
    return this.sendReceipt(res, await this.payments.receipt(societyId, paymentId, { user, flatId }));
  }
}
