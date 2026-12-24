import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { can, MembershipsService, RequirePermission, SocietyGuard } from '../access/index.js';
import { CurrentUser, type Principal } from '../auth/index.js';
import { DocumentDto, DocumentQuery, ListingDto, ListingQuery, LostFoundDto, LostFoundQuery, RemoveListingDto, ResolveDto } from './board.dto.js';
import { LostFoundService } from './lostfound.service.js';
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
    private readonly lostFound: LostFoundService,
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

  @Get('lost-found') @RequirePermission('society.read')
  lostFoundList(@Param('societyId') societyId: string, @Query() query: LostFoundQuery, @CurrentUser() user: Principal) { return this.lostFound.list(societyId, query, user); }

  @Post('lost-found') @RequirePermission('society.read')
  lostFoundReport(@Param('societyId') societyId: string, @Body() body: LostFoundDto, @CurrentUser() user: Principal) { return this.lostFound.report(societyId, body, user); }

  @Post('lost-found/:itemId/resolve') @HttpCode(204) @RequirePermission('society.read')
  async lostFoundResolve(@Param('societyId') societyId: string, @Id('itemId') id: string, @Body() body: ResolveDto, @CurrentUser() user: Principal) { await this.lostFound.resolve(societyId, id, body.note, user); }

  @Post('lost-found/:itemId/remove') @HttpCode(204) @RequirePermission('listings.moderate')
  async lostFoundRemove(@Param('societyId') societyId: string, @Id('itemId') id: string, @Body() body: RemoveListingDto, @CurrentUser() user: Principal) { await this.lostFound.remove(societyId, id, body.reason, user.userId); }
}
