'use client';

import { useState } from 'react';
import { LoadState, PageTitle, ask, errorText, formatDateTime, useLoad } from '@/components/admin/ui';
import { useAdmin } from '@/components/admin/session';

interface Sale { id: string; title: string; amount_inr: number; status: 'paid' | 'refunded'; payment_id: string | null; paid_at: string | null }
interface Sales { items: Sale[]; page: number; page_size: number; total: number; total_paid_inr: number; gateway: 'off' | 'mock' | 'test' | 'live' }

const GATEWAY: Record<Sales['gateway'], string> = {
  off: 'Payments are OFF: no Razorpay keys are set on the server. Paid pieces stay locked and nobody can buy them.',
  mock: 'Local test mode: no real money and no Razorpay account involved.',
  test: 'Razorpay TEST keys: no real money is collected.',
  live: 'Live payments are on.',
};

/** Sales of paid pieces. Refunds are made in the Razorpay dashboard. */
export default function PaymentsPage() {
  const { request } = useAdmin();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [banner, setBanner] = useState('');
  const [issued, setIssued] = useState<{ id: string; code: string } | null>(null);
  const list = useLoad(() => request<Sales>(`/payments?page=${page}${query ? `&payment_id=${encodeURIComponent(query)}` : ''}`), [page, query]);

  const newCode = async (s: Sale) => {
    if (!ask(`Issue a new access code for this buyer? Their old code and already unlocked browsers will stop working.`)) return;
    setBanner(''); setIssued(null);
    try {
      const r = await request<{ access_code: string }>(`/payments/${s.id}/new-code`, { method: 'POST' });
      setIssued({ id: s.id, code: r.access_code });
    } catch (e) { setBanner(errorText(e)); }
  };

  return (
    <>
      <PageTitle>Payments</PageTitle>
      {banner && <p className="banner" role="alert">{banner}</p>}
      {list.data && <p className="banner">{GATEWAY[list.data.gateway]}</p>}
      {list.data && <p><strong>Total received: ₹{list.data.total_paid_inr}</strong></p>}
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <div className="field inline">
          <label htmlFor="p-id">Payment ID</label>
          <input id="p-id" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="pay_…" />
        </div>
        <button type="submit" className="btn">Find</button>
      </form>
      <LoadState error={list.error} loading={list.loading} retry={list.reload} />
      {list.data && list.data.items.length === 0 && <p className="state">No payments.</p>}
      {list.data && list.data.items.length > 0 && (
        <ul className="messages">
          {list.data.items.map((s) => (
            <li key={s.id} className="panel">
              <h2>{s.title}</h2>
              <p className="muted">₹{s.amount_inr} · {s.status === 'paid' ? 'Paid' : 'Refunded'} · {formatDateTime(s.paid_at)} · {s.payment_id}</p>
              {issued?.id === s.id && <p className="banner" role="status">New code (shown only once, send it to the buyer): <strong>{issued.code}</strong></p>}
              {s.status === 'paid' && <button type="button" className="btn" onClick={() => void newCode(s)}>Issue new access code</button>}
            </li>
          ))}
        </ul>
      )}
      {list.data && list.data.total > list.data.page_size && (
        <div className="actions">
          <button type="button" className="btn" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="muted">Page {page} of {Math.ceil(list.data.total / list.data.page_size)}</span>
          <button type="button" className="btn" disabled={page * list.data.page_size >= list.data.total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </>
  );
}
