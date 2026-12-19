import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { parseEnv } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { Content, Purchase } from '../src/models/index.js';
import { seedDevData } from '../src/seed/dev.js';
import { loginAgent, makeAdmin, ORIGIN, startHarness, testEnv, type Harness } from './helpers.js';

const SECRET = 'test_key_secret_value';
const HOOK = 'test_webhook_secret_value';
// The last line is the one that must never reach an unpaid reader.
const BODY = ['पहली पंक्ति खुली', 'दूसरी', 'तीसरी', 'चौथी', 'पाँचवीं', 'छठी', 'सातवीं', 'अंतिमगोपनीयशब्द'].join('\n');
const HIDDEN = 'अंतिमगोपनीयशब्द';

let h: Harness;
let admin: Awaited<ReturnType<typeof loginAgent>>;
let id: string;
let slug: string;
let orders = 0;

const post = (agent: ReturnType<typeof request.agent>, path: string, body: object) => agent.post(`/api/v1${path}`).set('Origin', ORIGIN).send(body);
const sign = (data: string, secret = SECRET) => createHmac('sha256', secret).update(data).digest('hex');

beforeAll(async () => {
  // Stands in for Razorpay's order API; nothing leaves this computer.
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ id: `order_test${++orders}` }), { status: 200 })));
  h = await startHarness({ RATE_LIMIT_SCALE: '100', RAZORPAY_KEY_ID: 'rzp_test_abc', RAZORPAY_KEY_SECRET: SECRET, RAZORPAY_WEBHOOK_SECRET: HOOK });
  await seedDevData();
  const a = await makeAdmin();
  admin = await loginAgent(h.app, a.email);
  const first = (await request(h.app).get('/api/v1/contents')).body.items[0].slug as string; // a seed item dated in the future is not public
  const doc = (await Content.findOne({ slug: first }).lean())!;
  id = String(doc._id);
  slug = doc.slug;
  const res = await admin.agent.patch(`/api/v1/admin/contents/${id}`).set('Origin', ORIGIN).set('x-csrf-token', admin.csrf!)
    .set('If-Match', String(doc.revision_no)).send({ body: BODY, body_format: 'verse', excerpt: BODY.replace(/\n/g, ' '), is_paid: true });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ is_paid: true, price_inr: 29 });
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await h.close();
});

describe('paid works: an unpaid visitor never gets the full text', () => {
  it('reading, lists, home and search carry only the opening', async () => {
    const page = await request(h.app).get(`/api/v1/contents/${slug}`);
    expect(page.body).toMatchObject({ paid: true, locked: true, price_inr: 29 });
    expect(page.body.body).toContain('पहली पंक्ति');
    expect(page.headers['cache-control']).toContain('no-store');
    for (const path of [`/contents/${slug}`, '/contents?page_size=50', '/home', `/search?q=${encodeURIComponent('पहली')}`, '/sitemap-data']) {
      const res = await request(h.app).get(`/api/v1${path}`);
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(HIDDEN);
    }
  });

  it('search cannot be used to probe the hidden text', async () => {
    const res = await request(h.app).get(`/api/v1/search?q=${encodeURIComponent(HIDDEN)}`);
    expect(res.body.total).toBe(0);
  });
});

describe('payment', () => {
  it('unlocks only after a correct signature, for that browser, and the code restores it elsewhere', async () => {
    const reader = request.agent(h.app);
    const order = await post(reader, '/payments/orders', { slug, amount: 1 });
    expect(order.body).toMatchObject({ amount: 2900, currency: 'INR', key_id: 'rzp_test_abc', mock: false });
    expect(JSON.stringify(order.body)).not.toContain(SECRET);

    const bad = await post(reader, '/payments/verify', { razorpay_order_id: order.body.order_id, razorpay_payment_id: 'pay_1', razorpay_signature: sign('other') });
    expect(bad.status).toBe(400);
    expect((await reader.get(`/api/v1/contents/${slug}`)).body.locked).toBe(true);

    const ok = await post(reader, '/payments/verify', {
      razorpay_order_id: order.body.order_id, razorpay_payment_id: 'pay_1', razorpay_signature: sign(`${order.body.order_id}|pay_1`),
    });
    expect(ok.status).toBe(200);
    const full = await reader.get(`/api/v1/contents/${slug}`);
    expect(full.body.locked).toBe(false);
    expect(full.body.body).toContain(HIDDEN);
    expect((await post(reader, '/payments/orders', { slug })).status).toBe(409);

    const other = request.agent(h.app);
    expect((await post(other, '/payments/restore', { code: 'AAAA-BBBB-CCCC-DDDD' })).status).toBe(404);
    expect((await post(other, '/payments/restore', { code: ok.body.access_code.toLowerCase() })).status).toBe(200);
    expect((await other.get(`/api/v1/contents/${slug}`)).body.locked).toBe(false);

    // Lost code: the admin issues a new one and the old one stops working.
    const list = await admin.agent.get('/api/v1/admin/payments?payment_id=pay_1');
    expect(list.body).toMatchObject({ total: 1, total_paid_inr: 29, gateway: 'test' });
    const fresh = await admin.agent.post(`/api/v1/admin/payments/${list.body.items[0].id}/new-code`).set('Origin', ORIGIN).set('x-csrf-token', admin.csrf!);
    expect(fresh.body.access_code).not.toBe(ok.body.access_code);
    expect((await other.get(`/api/v1/contents/${slug}`)).body.locked).toBe(true);
  });

  it('webhook: needs a valid signature and the right amount; a full refund takes access back', async () => {
    const reader = request.agent(h.app);
    const order = await post(reader, '/payments/orders', { slug });
    const send = (payload: object, secret = HOOK) => {
      const raw = JSON.stringify(payload);
      return request(h.app).post('/api/v1/payments/webhook').set('content-type', 'application/json').set('x-razorpay-signature', sign(raw, secret)).send(raw);
    };
    const captured = (amount: number) => ({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: order.body.order_id, amount } } } });

    expect((await send(captured(2900), 'wrong')).status).toBe(400);
    expect((await send(captured(100))).status).toBe(200);
    expect((await reader.get(`/api/v1/contents/${slug}`)).body.locked).toBe(true);
    expect((await send(captured(2900))).status).toBe(200);
    expect((await reader.get(`/api/v1/contents/${slug}`)).body.locked).toBe(false);

    await send({ event: 'refund.processed', payload: { payment: { entity: { id: 'pay_2', amount: 2900, amount_refunded: 2900 } } } });
    expect((await reader.get(`/api/v1/contents/${slug}`)).body.locked).toBe(true);
    expect((await Purchase.findOne({ payment_id: 'pay_2' }).lean())!.status).toBe('refunded');
  });

  it('is off without keys, and the local stand-in is refused away from localhost', async () => {
    const off = createApp(testEnv());
    expect((await request(off).post('/api/v1/payments/orders').set('Origin', ORIGIN).send({ slug })).status).toBe(503);
    const base = { MONGODB_URI: 'mongodb://x', SESSION_SECRET: 'x'.repeat(40), IP_HASH_SALT: 'y'.repeat(20), PAYMENTS_MOCK: '1' };
    expect(() => parseEnv({ ...base, PUBLIC_BASE_URL: 'https://example.org' })).toThrow(/PAYMENTS_MOCK/);
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', PUBLIC_BASE_URL: 'https://localhost' })).toThrow(/PAYMENTS_MOCK/);
  });
});
