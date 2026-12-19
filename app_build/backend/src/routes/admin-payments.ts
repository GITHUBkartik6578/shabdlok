import { Router } from 'express';
import { z } from 'zod';
import type { Env } from '../config/env.js';
import { ah, OBJECT_ID, parseWith } from '../lib/admin.js';
import { notFound } from '../lib/errors.js';
import { inList } from '../lib/queries.js';
import { gatewayFrom } from '../lib/razorpay.js';
import { hashCode, newAccessCode } from '../lib/reader.js';
import { ROLES } from '../lib/workflow.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireCsrf } from '../middleware/security.js';
import { Purchase, Reader } from '../models/index.js';
import { writeAudit } from '../services/audit.js';

/** Sales list and "the reader lost the code". Money records: site_admin only. */
export function createAdminPaymentsRouter(env: Env): Router {
  const r = Router();
  r.use(requireAuth, requireRole(env, ...ROLES), requireCsrf);
  const adminOnly = requireRole(env, 'site_admin');

  r.get('/payments', adminOnly, ah(async (req) => {
    const q = parseWith(
      z.object({ page: z.coerce.number().int().min(1).max(10000).default(1), payment_id: z.string().trim().max(100).optional() }),
      req.query,
    );
    const filter: Record<string, unknown> = { status: inList(['paid', 'refunded']) };
    if (q.payment_id) filter.payment_id = q.payment_id;
    const [rows, total, sum] = await Promise.all([
      Purchase.find(filter).sort({ paid_at: -1, _id: -1 }).skip((q.page - 1) * 20).limit(20).lean(),
      Purchase.countDocuments(filter),
      Purchase.aggregate<{ n: number }>([{ $match: { status: 'paid' } }, { $group: { _id: null, n: { $sum: '$amount_paise' } } }]),
    ]);
    const gw = gatewayFrom(env);
    return {
      items: (rows as unknown as Array<{ _id: unknown; title: string; amount_paise: number; status: string; payment_id?: string; paid_at?: Date }>).map((p) => ({
        id: String(p._id), title: p.title, amount_inr: p.amount_paise / 100, status: p.status, payment_id: p.payment_id ?? null, paid_at: p.paid_at ?? null,
      })),
      page: q.page, page_size: 20, total,
      total_paid_inr: (sum[0]?.n ?? 0) / 100,
      gateway: !gw ? 'off' : gw.mock ? 'mock' : gw.keyId.startsWith('rzp_test_') ? 'test' : 'live',
    };
  }));

  // Replaces the reader's access code. The old one stops working, so a shared or lost code can be cut off.
  r.post('/payments/:id/new-code', adminOnly, ah(async (req) => {
    const id = String(req.params.id);
    if (!OBJECT_ID.test(id)) throw notFound();
    const p = (await Purchase.findOne({ _id: id, status: 'paid' }).select('reader_id').lean()) as unknown as { reader_id: string } | null;
    if (!p) throw notFound();
    const code = newAccessCode();
    await Reader.updateOne({ _id: p.reader_id }, { $set: { code_hash: hashCode(code) } });
    await writeAudit({ actor_id: req.admin!.id, action: 'payment.new_code', entity: 'purchase', entity_id: id, request_id: (req as { id?: string }).id });
    return { access_code: code };
  }));

  return r;
}
