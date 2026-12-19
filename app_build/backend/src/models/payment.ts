import { Schema, model } from 'mongoose';

/**
 * Paid reading without reader accounts. A "reader" is only an access code (stored hashed); no name, email or phone.
 * Purchases are money records: they are kept even if the work is later deleted.
 */
const ts = { timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' } } as const;

const readerSchema = new Schema({ code_hash: { type: String, required: true, unique: true } }, ts);
export const Reader = model('Reader', readerSchema, 'readers');

export const PURCHASE_STATUSES = ['created', 'paid', 'refunded'] as const;

const purchaseSchema = new Schema(
  {
    reader_id: { type: Schema.Types.ObjectId, ref: 'Reader', required: true },
    content_id: { type: Schema.Types.ObjectId, ref: 'Content', required: true },
    title: { type: String, required: true }, // kept so the record stays readable if the work is deleted
    amount_paise: { type: Number, required: true },
    currency: { type: String, required: true, default: 'INR' },
    order_id: { type: String, required: true, unique: true },
    payment_id: { type: String },
    status: { type: String, required: true, enum: PURCHASE_STATUSES, default: 'created' },
    paid_at: Date,
  },
  ts,
);
purchaseSchema.index({ reader_id: 1, content_id: 1, status: 1 });
purchaseSchema.index({ payment_id: 1 }, { sparse: true });
purchaseSchema.index({ status: 1, paid_at: -1 });
export const Purchase = model('Purchase', purchaseSchema, 'purchases');
