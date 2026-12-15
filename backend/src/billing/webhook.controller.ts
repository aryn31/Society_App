import { Controller, Headers, HttpCode, Param, ParseUUIDPipe, Post, type RawBodyRequest, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/index.js';
import { PaymentsService } from './payments.service.js';

/** Public: Razorpay calls it. Anything without a valid signature is refused. */
@ApiExcludeController()
@Controller('webhooks')
export class WebhookController {
  constructor(private readonly payments: PaymentsService) {}

  @Public() @Post('razorpay/:societyId') @HttpCode(200)
  async razorpay(
    @Param('societyId', ParseUUIDPipe) societyId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature?: string,
  ) {
    await this.payments.webhook(societyId, req.rawBody, signature);
    return { ok: true };
  }
}
