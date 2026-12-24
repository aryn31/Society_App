import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { AccountsService } from './accounts.service.js';
import { PeopleService } from './people.service.js';
import {
  ActiveDto, AssetDto, AssetUpdateDto, AttendanceDto, AttendanceQuery, BudgetDto, ContractDto, ExpenseDto, ExpenseQuery,
  JobDto, JobQuery, JobStatusDto, MonthQuery, PayExpenseDto, RangeQuery, StaffDto, VendorDto,
} from './upkeep.dto.js';
import { UpkeepService } from './upkeep.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

const csvCell = (value: unknown) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`; // stops spreadsheets running a cell as a formula
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const rupees = (paise: number) => (paise / 100).toFixed(2);

@ApiTags('upkeep')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class UpkeepController {
  constructor(
    private readonly upkeep: UpkeepService,
    private readonly people: PeopleService,
    private readonly accounts: AccountsService,
  ) {}

  // --- assets and jobs ---------------------------------------------------------

  @Get('assets') @RequirePermission('upkeep.read')
  assets(@Param('societyId') societyId: string) { return this.upkeep.listAssets(societyId); }

  @Post('assets') @RequirePermission('upkeep.manage')
  addAsset(@Param('societyId') societyId: string, @Body() body: AssetDto, @CurrentUser() user: Principal) {
    return this.upkeep.createAsset(societyId, body, user.userId);
  }

  @Patch('assets/:assetId') @HttpCode(204) @RequirePermission('upkeep.manage')
  async updateAsset(@Param('societyId') societyId: string, @Id('assetId') id: string, @Body() body: AssetUpdateDto, @CurrentUser() user: Principal) {
    await this.upkeep.updateAsset(societyId, id, body, user.userId);
  }

  @Get('jobs') @RequirePermission('upkeep.read')
  jobs(@Param('societyId') societyId: string, @Query() query: JobQuery) { return this.upkeep.listJobs(societyId, query); }

  @Post('jobs') @RequirePermission('upkeep.manage')
  addJob(@Param('societyId') societyId: string, @Body() body: JobDto, @CurrentUser() user: Principal) {
    return this.upkeep.createJob(societyId, body, user.userId);
  }

  @Post('jobs/:jobId/status') @HttpCode(204) @RequirePermission('upkeep.work')
  async jobStatus(@Param('societyId') societyId: string, @Id('jobId') id: string, @Body() body: JobStatusDto, @CurrentUser() user: Principal) {
    await this.upkeep.setStatus(societyId, id, body, user.userId);
  }

  // --- staff -------------------------------------------------------------------

  @Get('staff') @RequirePermission('staff.read')
  staff(@Param('societyId') societyId: string) { return this.people.listStaff(societyId); }

  @Post('staff') @RequirePermission('staff.manage')
  addStaff(@Param('societyId') societyId: string, @Body() body: StaffDto, @CurrentUser() user: Principal) {
    return this.people.addStaff(societyId, body, user.userId);
  }

  @Post('staff/:staffId/active') @HttpCode(204) @RequirePermission('staff.manage')
  async staffActive(@Param('societyId') societyId: string, @Id('staffId') id: string, @Body() body: ActiveDto, @CurrentUser() user: Principal) {
    await this.people.setStaffActive(societyId, id, body.active, user.userId);
  }

  @Get('attendance') @RequirePermission('staff.read')
  attendance(@Param('societyId') societyId: string, @Query() query: AttendanceQuery) { return this.people.attendance(societyId, query.date); }

  @Get('attendance/summary') @RequirePermission('staff.read')
  attendanceSummary(@Param('societyId') societyId: string, @Query() query: MonthQuery) { return this.people.attendanceSummary(societyId, query.month); }

  @Post('attendance') @HttpCode(204) @RequirePermission('staff.manage')
  async mark(@Param('societyId') societyId: string, @Body() body: AttendanceDto, @CurrentUser() user: Principal) {
    await this.people.markAttendance(societyId, body, user.userId);
  }

  // --- vendors -----------------------------------------------------------------

  @Get('vendors') @RequirePermission('staff.read')
  vendors(@Param('societyId') societyId: string) { return this.people.listVendors(societyId); }

  @Post('vendors') @RequirePermission('staff.manage')
  addVendor(@Param('societyId') societyId: string, @Body() body: VendorDto, @CurrentUser() user: Principal) {
    return this.people.addVendor(societyId, body, user.userId);
  }

  @Get('vendors/:vendorId') @RequirePermission('staff.read')
  vendor(@Param('societyId') societyId: string, @Id('vendorId') id: string) { return this.people.vendorDetail(societyId, id); }

  @Post('vendors/:vendorId/active') @HttpCode(204) @RequirePermission('staff.manage')
  async vendorActive(@Param('societyId') societyId: string, @Id('vendorId') id: string, @Body() body: ActiveDto, @CurrentUser() user: Principal) {
    await this.people.setVendorActive(societyId, id, body.active, user.userId);
  }

  @Post('vendors/:vendorId/contracts') @RequirePermission('staff.manage')
  addContract(@Param('societyId') societyId: string, @Id('vendorId') id: string, @Body() body: ContractDto, @CurrentUser() user: Principal) {
    return this.people.addContract(societyId, id, body, user.userId);
  }

  @Delete('contracts/:contractId') @HttpCode(204) @RequirePermission('staff.manage')
  async removeContract(@Param('societyId') societyId: string, @Id('contractId') id: string, @CurrentUser() user: Principal) {
    await this.people.removeContract(societyId, id, user.userId);
  }

  // --- accounts ----------------------------------------------------------------

  @Get('expenses') @RequirePermission('accounts.read')
  expenses(@Param('societyId') societyId: string, @Query() query: ExpenseQuery) { return this.accounts.listExpenses(societyId, query); }

  @Post('expenses') @RequirePermission('accounts.manage')
  addExpense(@Param('societyId') societyId: string, @Body() body: ExpenseDto, @CurrentUser() user: Principal) {
    return this.accounts.addExpense(societyId, body, user.userId);
  }

  @Post('expenses/:expenseId/pay') @HttpCode(204) @RequirePermission('accounts.manage')
  async payExpense(@Param('societyId') societyId: string, @Id('expenseId') id: string, @Body() body: PayExpenseDto, @CurrentUser() user: Principal) {
    await this.accounts.pay(societyId, id, body, user.userId);
  }

  @Delete('expenses/:expenseId') @HttpCode(204) @RequirePermission('accounts.manage')
  async removeExpense(@Param('societyId') societyId: string, @Id('expenseId') id: string, @CurrentUser() user: Principal) {
    await this.accounts.remove(societyId, id, user.userId);
  }

  @Get('budgets') @RequirePermission('accounts.read')
  budgets(@Param('societyId') societyId: string, @Query() query: MonthQuery) { return this.accounts.budgetVsActual(societyId, query.month); }

  @Post('budgets') @HttpCode(204) @RequirePermission('accounts.manage')
  async setBudget(@Param('societyId') societyId: string, @Body() body: BudgetDto, @CurrentUser() user: Principal) {
    await this.accounts.setBudget(societyId, body, user.userId);
  }

  @Get('accounts/report') @RequirePermission('accounts.read')
  async report(@Param('societyId') societyId: string, @Query() query: RangeQuery, @Res({ passthrough: true }) res: Response) {
    const report = await this.accounts.report(societyId, query.from, query.to);
    if (query.format !== 'csv') return report;
    const lines = [
      ['Month', 'Income (INR)', 'Expenses (INR)', 'Net (INR)'],
      ...report.rows.map((r) => [r.month, rupees(r.incomePaise), rupees(r.expensePaise), rupees(r.netPaise)]),
      ['Total', rupees(report.totals.incomePaise), rupees(report.totals.expensePaise), rupees(report.totals.netPaise)],
      [],
      ['Expense category', 'Amount (INR)'],
      ...report.expenseByCategory.map((c) => [c.category, rupees(c.paise)]),
      [],
      ['Vendor', 'Still due (INR)', 'Oldest due'],
      ...report.vendorDues.map((v) => [v.vendor, rupees(v.duePaise), v.since]),
      [],
      ['Vendor', 'Paid in period (INR)'],
      ...report.vendorPayments.map((v) => [v.vendor, rupees(v.paidPaise)]),
    ];
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="accounts-${query.from}-to-${query.to}.csv"` });
    return new StreamableFile(Buffer.from(lines.map((l) => l.map(csvCell).join(',')).join('\n') + '\n', 'utf8'));
  }
}
