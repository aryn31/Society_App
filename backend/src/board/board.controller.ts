import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { can, MembershipsService, RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { DocumentDto, DocumentQuery, ListingDto, ListingQuery, RemoveListingDto } from './board.dto.js';
import { BoardService } from './board.service.js';

const Id = (name: string) => Param(name, ParseUUIDPipe);

@ApiTags('documents and listings')
@ApiBearerAuth()
@UseGuards(SocietyGuard)
@Controller('societies/:societyId')
export class BoardController {
  constructor(
    private readonly board: BoardService,
    private readonly memberships: MembershipsService,
  ) {}

  @Get('documents') @RequirePermission('society.read')
  async documents(@Param('societyId') societyId: string, @Query() query: DocumentQuery, @CurrentUser() user: Principal) {
    const manager = can(await this.memberships.rolesOf(societyId, user.userId), 'documents.manage');
    return this.board.listDocuments(societyId, query, manager);
  }

  @Post('documents') @RequirePermission('documents.manage')
  addDocument(@Param('societyId') societyId: string, @Body() body: DocumentDto, @CurrentUser() user: Principal) { return this.board.addDocument(societyId, body, user.userId); }

  @Post('documents/:documentId/archive') @HttpCode(204) @RequirePermission('documents.manage')
  async archive(@Param('societyId') societyId: string, @Id('documentId') id: string, @CurrentUser() user: Principal) { await this.board.archiveDocument(societyId, id, user.userId); }

  @Get('listings') @RequirePermission('society.read')
  listings(@Param('societyId') societyId: string, @Query() query: ListingQuery, @CurrentUser() user: Principal) { return this.board.listListings(societyId, query, user); }

  @Post('listings') @RequirePermission('society.read')
  post(@Param('societyId') societyId: string, @Body() body: ListingDto, @CurrentUser() user: Principal) { return this.board.postListing(societyId, body, user); }

  @Post('listings/:listingId/close') @HttpCode(204) @RequirePermission('society.read')
  async close(@Param('societyId') societyId: string, @Id('listingId') id: string, @CurrentUser() user: Principal) { await this.board.closeListing(societyId, id, user); }

  @Post('listings/:listingId/remove') @HttpCode(204) @RequirePermission('listings.moderate')
  async remove(@Param('societyId') societyId: string, @Id('listingId') id: string, @Body() body: RemoveListingDto, @CurrentUser() user: Principal) {
    await this.board.removeListing(societyId, id, body.reason, user.userId);
  }
}
