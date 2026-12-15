import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

export interface GatewayCredentials {
  keyId: string;
  keySecret: string;
}

export interface GatewayPayment {
  id: string;
  amountPaise: number;
  captured: boolean;
}

/** The part of the payment provider the app depends on. Tests replace it. */
export abstract class PaymentGateway {
  abstract createOrder(
    creds: GatewayCredentials,
    order: { amountPaise: number; receipt: string },
  ): Promise<{ orderId: string }>;

  abstract orderPayments(creds: GatewayCredentials, orderId: string): Promise<GatewayPayment[]>;
}

const sign = (secret: string, text: string | Buffer) => createHmac('sha256', secret).update(text).digest('hex');

export function signaturesMatch(expected: string, given: string | undefined): boolean {
  if (!given || given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

/** What the checkout returns after a payment: order id and payment id, signed with the key secret. */
export const checkoutSignature = (keySecret: string, orderId: string, paymentId: string) =>
  sign(keySecret, `${orderId}|${paymentId}`);

/** What a webhook carries: the raw request body, signed with the webhook secret. */
export const webhookSignature = (webhookSecret: string, body: Buffer) => sign(webhookSecret, body);

@Injectable()
export class RazorpayGateway extends PaymentGateway {
  private readonly logger = new Logger('Razorpay');

  private async call(creds: GatewayCredentials, path: string, init: RequestInit = {}): Promise<any> {
    try {
      const response = await fetch(`https://api.razorpay.com/v1${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString('base64')}`,
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        this.logger.warn(`Razorpay answered ${response.status} for ${init.method ?? 'GET'} ${path}`);
        throw new Error(`status ${response.status}`);
      }
      return await response.json();
    } catch {
      throw new BadGatewayException('The payment service could not be reached. Try again in a moment.');
    }
  }

  async createOrder(creds: GatewayCredentials, order: { amountPaise: number; receipt: string }) {
    const body = await this.call(creds, '/orders', {
      method: 'POST',
      body: JSON.stringify({ amount: order.amountPaise, currency: 'INR', receipt: order.receipt }),
    });
    return { orderId: String(body.id) };
  }

  async orderPayments(creds: GatewayCredentials, orderId: string) {
    const body = await this.call(creds, `/orders/${encodeURIComponent(orderId)}/payments`);
    return (body.items ?? []).map((p: any) => ({
      id: String(p.id),
      amountPaise: Number(p.amount),
      captured: p.status === 'captured',
    }));
  }
}
