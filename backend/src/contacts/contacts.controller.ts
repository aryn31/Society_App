import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { ContactDto, ContactUpdateDto } from './contacts.dto.js';
import { ContactsService } from './contacts.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('emergency contacts')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId/emergency-contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get() @RequirePermission('society.read')
  list(@Param('societyId') societyId: string) { return this.contacts.list(societyId); }

  @Post() @RequirePermission('contacts.manage')
  add(@Param('societyId') societyId: string, @Body() body: ContactDto, @CurrentUser() user: Principal) { return this.contacts.create(societyId, body, user.userId); }

  @Post('standard') @RequirePermission('contacts.manage')
  standard(@Param('societyId') societyId: string, @CurrentUser() user: Principal) { return this.contacts.addStandard(societyId, user.userId); }

  @Patch(':contactId') @HttpCode(204) @RequirePermission('contacts.manage')
  async update(@Param('societyId') societyId: string, @Id('contactId') id: string, @Body() body: ContactUpdateDto, @CurrentUser() user: Principal) {
    await this.contacts.update(societyId, id, body, user.userId);
  }

  @Delete(':contactId') @HttpCode(204) @RequirePermission('contacts.manage')
  async remove(@Param('societyId') societyId: string, @Id('contactId') id: string, @CurrentUser() user: Principal) {
    await this.contacts.remove(societyId, id, user.userId);
  }
}
