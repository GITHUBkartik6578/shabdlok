import { randomBytes } from 'node:crypto';
import express, { Router, type Request, type RequestHandler, type Response } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import { parseWith } from '../lib/admin.js';
import { AppError, notFound, validationFailed } from '../lib/errors.js';
import { publishedFilter } from '../lib/queries.js';
import { createOrder, gatewayFrom, signPayment, verifyPaymentSignature, verifyWebhookSignature, type Gateway } from '../lib/razorpay.js';
import { cookieCode, hashCode, newAccessCode, normalizeCode, readerFor, setReaderCookie } from '../lib/reader.js';
import { limits } from '../middleware/security.js';
import { Content, Purchase, Reader } from '../models/index.js';

/**
 * Public payment endpoints. A purchase becomes `paid` only after a signature made with a gateway secret is checked:
 * from the browser after checkout (/verify) or from the gateway itself (/webhook).
 */

const h = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => async (req, res, next) => {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await fn(req, res));
  } catch (err) {
    next(err);
  }
};

const slugP = z.string().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const gwId = z.string().min(1).max(100).regex(/^[A-Za-z0-9_]+$/);

/** Idempotent: the browser and the webhook may both report the same payment. */
async function markPaid(orderId: string, paymentId: string) {
  await Purchase.updateOne({ order_id: orderId, status: 'created' }, { $set: { status: 'paid', payment_id: paymentId, paid_at: new Date() } });
  return (await Purchase.findOne({ order_id: orderId }).lean()) as unknown as { reader_id: Types.ObjectId; status: string } | null;
}

export function createPaymentsRouter(env: Env): Router {
  const r = Router();
  const gateway = gatewayFrom(env);
  const need = (): Gateway => {
    if (!gateway) throw new AppError(503, 'payments_unavailable', 'Payments are not set up', 'ऑनलाइन भुगतान अभी उपलब्ध नहीं है');
    return gateway;
  };

  /** The reader behind this browser, creating a new access code when there is none. */
  async function ensureReader(req: Request, res: Response): Promise<Types.ObjectId> {
    const existing = await readerFor(cookieCode(req));
    if (existing) return existing;
    const code = newAccessCode();
    const reader = await Reader.create({ code_hash: hashCode(code) });
    setReaderCookie(res, env, code);
    return reader._id as Types.ObjectId;
  }

  r.post('/payments/orders', limits.paymentOrders(env.RATE_LIMIT_SCALE), h(async (req, res) => {
    const gw = need();
    const { slug } = parseWith(z.object({ slug: slugP }), req.body);
    const doc = (await Content.findOne({ slug, ...publishedFilter() }).select('title is_paid price_inr').lean()) as unknown as
      { _id: Types.ObjectId; title: string; is_paid?: boolean; price_inr?: number } | null;
    if (!doc) throw notFound();
    if (!doc.is_paid || !doc.price_inr) throw validationFailed([{ field: 'slug', code: 'not_paid', message_hi: 'यह रचना निःशुल्क है' }]);
    const reader_id = await ensureReader(req, res);
    if (await Purchase.exists({ reader_id, content_id: doc._id, status: 'paid' })) {
      throw new AppError(409, 'already_owned', 'Already bought', 'यह रचना आप पहले ही ले चुके हैं');
    }
    const amount_paise = doc.price_inr * 100; // the price comes from the database, never from the browser
    const order_id = await createOrder(gw, amount_paise, `sl_${randomBytes(12).toString('hex')}`);
    await Purchase.create({ reader_id, content_id: doc._id, title: doc.title, amount_paise, order_id });
    return { order_id, amount: amount_paise, currency: 'INR', key_id: gw.keyId, title: doc.title, mock: gw.mock };
  }));

  r.post('/payments/verify', limits.paymentVerify(env.RATE_LIMIT_SCALE), h(async (req, res) => {
    const gw = need();
    const b = parseWith(
      z.object({ razorpay_order_id: gwId, razorpay_payment_id: gwId, razorpay_signature: z.string().min(1).max(200) }),
      req.body,
    );
    if (!verifyPaymentSignature(b.razorpay_order_id, b.razorpay_payment_id, b.razorpay_signature, gw.keySecret)) {
      throw new AppError(400, 'bad_signature', 'Payment could not be verified', 'भुगतान की पुष्टि नहीं हो सकी');
    }
    const purchase = await markPaid(b.razorpay_order_id, b.razorpay_payment_id);
    if (!purchase || purchase.status !== 'paid') throw notFound();
    // Only a hash of the code is stored. If the cookie was lost during checkout, a new code replaces the old one.
    let code = cookieCode(req);
    if (!code || String(await readerFor(code)) !== String(purchase.reader_id)) {
      code = newAccessCode();
      await Reader.updateOne({ _id: purchase.reader_id }, { $set: { code_hash: hashCode(code) } });
    }
    setReaderCookie(res, env, code);
    return { ok: true, access_code: code };
  }));

  r.post('/payments/restore', limits.accessCode(env.RATE_LIMIT_SCALE), h(async (req, res) => {
    const code = normalizeCode(parseWith(z.object({ code: z.string().max(40) }), req.body).code);
    const reader = await readerFor(code);
    const count = reader ? await Purchase.countDocuments({ reader_id: reader, status: 'paid' }) : 0;
    if (!code || !reader || count === 0) throw new AppError(404, 'unknown_code', 'Unknown access code', 'यह एक्सेस कोड सही नहीं है');
    // A browser that already owns something keeps it: those purchases move under the restored code.
    const current = await readerFor(cookieCode(req));
    if (current && String(current) !== String(reader)) {
      await Purchase.updateMany({ reader_id: current, status: 'paid' }, { $set: { reader_id: reader } });
    }
    setReaderCookie(res, env, code);
    return { ok: true };
  }));

  // Local stand-in for the checkout window. Exists only in mock mode, which config/env.ts allows on localhost only.
  if (gateway?.mock) {
    r.post('/payments/mock-checkout', h(async (req) => {
      const { order_id } = parseWith(z.object({ order_id: gwId }), req.body);
      if (!(await Purchase.exists({ order_id }))) throw notFound();
      const payment_id = `pay_mock_${randomBytes(9).toString('hex')}`;
      return { razorpay_order_id: order_id, razorpay_payment_id: payment_id, razorpay_signature: signPayment(order_id, payment_id, gateway.keySecret) };
    }));
  }

  return r;
}

/**
 * Razorpay's server-to-server notice. Mounted before the JSON parser (the signature covers the raw bytes) and before
 * the Origin check (a gateway sends none). It covers a reader who pays and closes the tab before /verify runs.
 */
export function createWebhookHandler(env: Env): RequestHandler[] {
  const secret = gatewayFrom(env)?.webhookSecret;
  const handle: RequestHandler = async (req, res, next) => {
    try {
      if (!secret) throw notFound();
      const raw = req.body as Buffer;
      if (!Buffer.isBuffer(raw) || !verifyWebhookSignature(raw, req.header('x-razorpay-signature') ?? '', secret)) {
        throw new AppError(400, 'bad_signature', 'Bad signature');
      }
      const event = JSON.parse(raw.toString('utf8')) as {
        event?: string;
        payload?: { payment?: { entity?: { id?: string; order_id?: string; amount?: number; amount_refunded?: number } } };
      };
      const p = event.payload?.payment?.entity;
      if (p?.order_id && p.id && (event.event === 'payment.captured' || event.event === 'order.paid')) {
        const known = (await Purchase.findOne({ order_id: String(p.order_id) }).select('amount_paise').lean()) as unknown as { amount_paise: number } | null;
        if (known && known.amount_paise === p.amount) await markPaid(String(p.order_id), String(p.id));
      }
      // A full refund takes the access back.
      if (p?.id && event.event === 'refund.processed' && p.amount_refunded !== undefined && p.amount_refunded >= (p.amount ?? Infinity)) {
        await Purchase.updateOne({ payment_id: String(p.id), status: 'paid' }, { $set: { status: 'refunded' } });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  };
  return [express.raw({ type: '*/*', limit: '200kb' }), handle];
}
