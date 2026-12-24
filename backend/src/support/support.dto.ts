import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { PageQuery } from '../common/page.dto.js';
import { Trim } from '../common/transforms.js';

export class TicketDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 160)
  subject: string;

  @ApiProperty() @Trim() @IsString() @Length(1, 4000)
  body: string;
}

export class ReplyDto {
  @ApiProperty() @Trim() @IsString() @Length(1, 4000)
  body: string;
}

export class TicketQuery extends PageQuery {
  @ApiPropertyOptional({ enum: ['open', 'closed'] }) @IsOptional() @IsIn(['open', 'closed'])
  status?: 'open' | 'closed';
}
