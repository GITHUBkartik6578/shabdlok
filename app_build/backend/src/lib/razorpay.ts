import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Env } from '../config/env.js';
import { unavailable } from './errors.js';
import { deriveKey } from './hash.js';

/**
 * The only code that talks to Razorpay. Plain HTTPS and HMAC, as in their docs; no SDK.
 * `mock` is a local stand-in (no money, no network) so the flow can be tried before the owner has an account.
 */
export interface Gateway {
  mock: boolean;
  keyId: string;
  keySecret: string;
  webhookSecret: string | null;
}

export function gatewayFrom(env: Env): Gateway | null {
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET ?? null;
  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    return { mock: false, keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET, webhookSecret };
  }
  if (env.PAYMENTS_MOCK) {
    return { mock: true, keyId: 'rzp_mock', keySecret: deriveKey(env.SESSION_SECRET, 'mock-payments'), webhookSecret };
  }
  return null;
}

const hmacHex = (data: string | Buffer, secret: string) => createHmac('sha256', secret).update(data).digest('hex');

function same(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const signPayment = (orderId: string, paymentId: string, secret: string) => hmacHex(`${orderId}|${paymentId}`, secret);
export const verifyPaymentSignature = (orderId: string, paymentId: string, signature: string, secret: string) =>
  same(signature, signPayment(orderId, paymentId, secret));
export const verifyWebhookSignature = (raw: Buffer, signature: string, secret: string) => same(signature, hmacHex(raw, secret));

export async function createOrder(gw: Gateway, amountPaise: number, receipt: string): Promise<string> {
  if (gw.mock) return `order_mock_${randomBytes(9).toString('hex')}`;
  let res: Response;
  try {
    res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Basic ${Buffer.from(`${gw.keyId}:${gw.keySecret}`).toString('base64')}`,
      },
      body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw unavailable();
  }
  if (!res.ok) throw unavailable(); // wrong keys or a gateway fault; the response body is not logged
  const order = (await res.json()) as { id?: unknown };
  if (typeof order.id !== 'string') throw unavailable();
  return order.id;
}
