'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

interface Order { order_id: string; amount: number; currency: string; key_id: string; title: string; mock: boolean }
interface Proof { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
type Checkout = new (opts: Record<string, unknown>) => { open: () => void };

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

class PayError extends Error {
  constructor(message: string, public code = '') { super(message); }
}

async function send<T>(path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new PayError('इंटरनेट जाँचें और दोबारा प्रयास करें।');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: string; message_hi?: string } };
  if (!res.ok) throw new PayError(data.error?.message_hi ?? 'कुछ गड़बड़ हुई, कृपया दोबारा प्रयास करें।', data.error?.code);
  return data as T;
}

/** Razorpay's window is loaded only when a reader decides to pay. */
function loadCheckout(): Promise<Checkout> {
  const w = window as unknown as { Razorpay?: Checkout };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = CHECKOUT_SRC;
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new PayError('भुगतान खिड़की नहीं खुल सकी।')));
    s.onerror = () => { s.remove(); reject(new PayError('भुगतान खिड़की नहीं खुल सकी।')); };
    document.body.appendChild(s);
  });
}

/** Shown under the free opening of a paid work. The full text is not on this page; the server sends it after payment. */
export function Paywall({ slug, price }: { slug: string; price: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [test, setTest] = useState<Order | null>(null);
  const [code, setCode] = useState('');

  const fail = (e: unknown) => {
    if (e instanceof PayError && e.code === 'already_owned') { router.refresh(); return; }
    setError(e instanceof Error ? e.message : 'कुछ गड़बड़ हुई।');
    setBusy(false);
  };

  const confirm = async (proof: Proof) => {
    try {
      await send('/payments/verify', proof);
      router.refresh(); // the server now renders the whole piece and the access code
    } catch (e) { fail(e); }
  };

  const buy = async () => {
    setBusy(true); setError('');
    try {
      const order = await send<Order>('/payments/orders', { slug });
      if (order.mock) { setTest(order); setBusy(false); return; }
      const Razorpay = await loadCheckout();
      new Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: 'शब्दलोक',
        description: order.title,
        handler: (proof: Proof) => void confirm(proof),
        modal: { ondismiss: () => setBusy(false) },
      }).open();
    } catch (e) { fail(e); }
  };

  const payTest = async () => {
    if (!test) return;
    setBusy(true); setError('');
    try {
      await confirm(await send<Proof>('/payments/mock-checkout', { order_id: test.order_id }));
    } catch (e) { fail(e); }
  };

  const restore = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await send('/payments/restore', { code });
      router.refresh();
      setBusy(false);
    } catch (err) { fail(err); }
  };

  return (
    <div className="pw" role="region" aria-label="सशुल्क रचना">
      <p className="pw-kick">सशुल्क रचना</p>
      <p className="pw-title">पूरी रचना पढ़ने के लिए ₹{price}</p>
      <p className="pw-note">एक बार भुगतान करें। इस रचना को दोबारा ख़रीदना नहीं पड़ेगा।</p>
      {test ? (
        <div className="pw-test" role="note">
          <p><strong>टेस्ट भुगतान:</strong> असली पैसा नहीं कटेगा। यह केवल इस कंप्यूटर पर जाँच के लिए है।</p>
          <button type="button" className="cta-btn cta-primary" disabled={busy} onClick={() => void payTest()}>₹{test.amount / 100} का टेस्ट भुगतान करें</button>
        </div>
      ) : (
        <button type="button" className="cta-btn cta-primary" disabled={busy} onClick={() => void buy()}>{busy ? 'रुकिए…' : `₹${price} देकर पढ़ें`}</button>
      )}
      {error && <p className="pw-err" role="alert">{error}</p>}
      <details className="pw-restore">
        <summary>पहले ख़रीद चुके हैं? एक्सेस कोड डालें</summary>
        <form onSubmit={(e) => void restore(e)}>
          <label htmlFor="pw-code">एक्सेस कोड</label>
          <input id="pw-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX-XXXX" maxLength={40} autoComplete="off" spellCheck={false} required />
          <button type="submit" className="pg-chip" disabled={busy}>खोलें</button>
        </form>
      </details>
    </div>
  );
}
