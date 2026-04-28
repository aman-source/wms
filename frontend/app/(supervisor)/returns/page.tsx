'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SupervisorShell from '@/components/supervisor/Shell';
import { apiFetch } from '@/lib/api';

interface RmaRow {
  id: string;
  rma_number: string;
  customer_code: string;
  original_order_id: string | null;
  reason: string | null;
  status: string;
  created_at: string;
}

function chipClass(s: string) {
  switch (s) {
    case 'received':   return 'chip-blue';
    case 'inspecting': return 'chip-amber';
    case 'closed':     return 'chip-green';
    case 'rejected':   return 'chip-red';
    default:           return 'chip-gray';
  }
}

export default function ReturnsPage() {
  const [rmas, setRmas] = useState<RmaRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    apiFetch<{ data: RmaRow[] }>('/rmas')
      .then(r => setRmas(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = rmas.filter(r =>
    !filter ||
    r.rma_number.toLowerCase().includes(filter.toLowerCase()) ||
    r.customer_code.toLowerCase().includes(filter.toLowerCase())
  );

  const counts = {
    opened: rmas.filter(r => r.status === 'opened').length,
    received: rmas.filter(r => r.status === 'received').length,
    inspecting: rmas.filter(r => r.status === 'inspecting').length,
  };

  return (
    <SupervisorShell active="returns" breadcrumbs={['Cedar Falls DC', 'Returns']}>
      <style>{`
        .ret-page { padding: 20px 24px 60px; }
        .ret-stats { display: flex; gap: 8px; margin-bottom: 16px; }
        .ret-stat { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-2); padding: 10px 14px; min-width: 90px; }
        .ret-stat .sv { font-size: 22px; font-weight: 600; font-family: var(--font-mono); letter-spacing: -0.02em; }
        .ret-stat .sl { font-size: 11px; color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.06em; margin-top: 2px; }
        .ret-toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
        .ret-toolbar input { height: 30px; padding: 0 10px; border: 1px solid var(--line-2); border-radius: var(--r-2); font-size: 12px; background: var(--surface); outline: none; width: 240px; }
        .ret-toolbar input:focus { border-color: var(--ink-2); }
        .rma-card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3); margin-bottom: 6px; display: grid; grid-template-columns: 1fr auto; align-items: center; padding: 10px 14px; gap: 12px; text-decoration: none; transition: box-shadow 100ms; }
        .rma-card:hover { box-shadow: var(--shadow-1); border-color: var(--line-2); }
        .rma-card .rm { display: flex; align-items: center; gap: 16px; }
        .rma-card .rn { font-family: var(--font-mono); font-size: 13px; font-weight: 600; color: var(--ink-0); }
        .rma-card .rc { font-size: 12px; color: var(--ink-1); }
        .rma-card .rr { font-size: 11px; color: var(--ink-3); font-style: italic; }
        .rma-card .meta { display: flex; align-items: center; gap: 10px; }
        .rma-card .rd { font-family: var(--font-mono); font-size: 11px; color: var(--ink-2); }
        .ret-empty { padding: 48px 0; text-align: center; color: var(--ink-3); font-size: 13px; }
      `}</style>
      <div className="ret-page">
        <div className="ret-stats">
          <div className="ret-stat"><div className="sv">{rmas.length}</div><div className="sl">Total</div></div>
          <div className="ret-stat"><div className="sv">{counts.opened}</div><div className="sl">Opened</div></div>
          <div className="ret-stat"><div className="sv">{counts.received}</div><div className="sl">Received</div></div>
          <div className="ret-stat"><div className="sv">{counts.inspecting}</div><div className="sl">Inspecting</div></div>
        </div>
        <div className="ret-toolbar">
          <h2 style={{margin:0, fontSize:14, fontWeight:600}}>RMAs</h2>
          <input
            placeholder="Search RMA or customer…"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            style={{marginLeft:'auto'}}
          />
        </div>
        {loading && (
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {[0,1,2,3,4].map(i => (
              <div key={i} className="rma-card" style={{cursor:'default',pointerEvents:'none'}}>
                <div className="rm">
                  <div style={{width:100,height:14,borderRadius:3,background:'var(--line-2)'}}/>
                  <div style={{width:80,height:12,borderRadius:3,background:'var(--line)'}}/>
                </div>
                <div className="meta">
                  <div style={{width:60,height:18,borderRadius:10,background:'var(--line-2)'}}/>
                </div>
              </div>
            ))}
          </div>
        )}
        {!loading && (
          <>
            {filtered.map(r => (
              <div key={r.id} className="rma-card">
                <div className="rm">
                  <span className="rn">{r.rma_number}</span>
                  <span className="rc">{r.customer_code}</span>
                  {r.reason && <span className="rr">{r.reason.replace(/_/g, ' ')}</span>}
                </div>
                <div className="meta">
                  <span className="rd">{new Date(r.created_at).toLocaleDateString('en-GB', {day:'2-digit',month:'short'})}</span>
                  <span className={`chip ${chipClass(r.status)}`}><span className="dot"/>{r.status.toUpperCase()}</span>
                </div>
              </div>
            ))}
            {filtered.length === 0 && <div className="ret-empty">No RMAs found.</div>}
          </>
        )}
      </div>
    </SupervisorShell>
  );
}
