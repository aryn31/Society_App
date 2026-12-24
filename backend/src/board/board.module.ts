import { Module } from '@nestjs/common';
import { AccessModule } from '../access/index.js';
import { AuditModule } from '../audit/index.js';
import { AuthModule } from '../auth/index.js';
import { NotificationsModule } from '../notifications/index.js';
import { BoardController } from './board.controller.js';
import { LostFoundService } from './lostfound.service.js';
import { BoardService } from './board.service.js';

@Module({
  imports: [AccessModule, AuditModule, AuthModule, NotificationsModule],
  controllers: [BoardController],
  providers: [BoardService, LostFoundService],
})
export class BoardModule {}
