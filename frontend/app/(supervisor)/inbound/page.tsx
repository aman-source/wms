'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SupervisorShell from '@/components/supervisor/Shell';
import { apiFetch } from '@/lib/api';

interface AsnRow {
  id: string;
  asn_number: string;
  supplier_code: string;
  po_id: string | null;
  po_number: string | null;
  status: string;
  eta: string | null;
  created_at: string;
}

function chipClass(status: string) {
  switch (status?.toLowerCase()) {
    case 'received': return 'chip-green';
    case 'partially_received': return 'chip-amber';
    case 'in_transit': return 'chip-blue';
    case 'cancelled': return 'chip-red';
    default: return 'chip-gray';
  }
}

export default function InboundListPage() {
  const [asns, setAsns] = useState<AsnRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    apiFetch<{ data: AsnRow[] }>('/asns')
      .then(r => setAsns(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = asns.filter(a =>
    !filter ||
    a.asn_number.toLowerCase().includes(filter.toLowerCase()) ||
    a.supplier_code.toLowerCase().includes(filter.toLowerCase())
  );

  const statusGroups = { expected: 0, in_transit: 0, receiving: 0, received: 0, cancelled: 0 } as Record<string, number>;
  asns.forEach(a => { statusGroups[a.status] = (statusGroups[a.status] ?? 0) + 1; });

  return (
    <SupervisorShell active="inbound" breadcrumbs={['Cedar Falls DC', 'Inbound', 'ASNs']}>
      <style>{`
        .inbound-page { padding: 20px 24px 60px; }
        .inbound-stats { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
        .inbound-stat { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-2); padding: 10px 14px; min-width: 100px; }
        .inbound-stat .stat-val { font-size: 22px; font-weight: 600; letter-spacing: -0.02em; font-family: var(--font-mono); }
        .inbound-stat .stat-lbl { font-size: 11px; color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.06em; margin-top: 2px; }
        .inbound-toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
        .inbound-toolbar input { height: 30px; padding: 0 10px; border: 1px solid var(--line-2); border-radius: var(--r-2); font-size: 12px; background: var(--surface); outline: none; width: 240px; }
        .inbound-toolbar input:focus { border-color: var(--ink-2); }
        .asn-card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3); margin-bottom: 6px; display: grid; grid-template-columns: 1fr auto; align-items: center; padding: 10px 14px; gap: 12px; transition: box-shadow 100ms; cursor: pointer; text-decoration: none; }
        .asn-card:hover { box-shadow: var(--shadow-1); border-color: var(--line-2); }
        .asn-card .asn-main { display: flex; align-items: center; gap: 16px; min-width: 0; }
        .asn-card .asn-num { font-family: var(--font-mono); font-size: 13px; font-weight: 600; color: var(--ink-0); white-space: nowrap; }
        .asn-card .asn-sup { font-size: 12px; color: var(--ink-1); }
        .asn-card .asn-po { font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); }
        .asn-card .asn-meta { display: flex; align-items: center; gap: 12px; }
        .asn-card .asn-eta { font-family: var(--font-mono); font-size: 11px; color: var(--ink-2); white-space: nowrap; }
        .asn-empty { padding: 48px 0; text-align: center; color: var(--ink-3); font-size: 13px; }
      `}</style>
      <div className="inbound-page">
        {/* Stats strip */}
        <div className="inbound-stats">
          <div className="inbound-stat">
            <div className="stat-val">{asns.length}</div>
            <div className="stat-lbl">Total ASNs</div>
          </div>
          <div className="inbound-stat">
            <div className="stat-val">{statusGroups['in_transit'] ?? 0}</div>
            <div className="stat-lbl">In Transit</div>
          </div>
          <div className="inbound-stat">
            <div className="stat-val">{statusGroups['expected'] ?? 0}</div>
            <div className="stat-lbl">Expected</div>
          </div>
          <div className="inbound-stat">
            <div className="stat-val">{statusGroups['received'] ?? 0}</div>
            <div className="stat-lbl">Received</div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="inbound-toolbar">
          <h2 style={{margin:0, fontSize:14, fontWeight:600}}>ASNs</h2>
          <input
            placeholder="Search ASN or supplier…"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            style={{marginLeft:'auto'}}
          />
        </div>

        {loading && (
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {[0,1,2,3,4].map(i => (
              <div key={i} className="asn-card" style={{cursor:'default',pointerEvents:'none'}}>
                <div className="asn-main">
                  <div style={{width:120,height:14,borderRadius:3,background:'var(--line-2)'}}/>
                  <div style={{width:100,height:12,borderRadius:3,background:'var(--line)'}}/>
                </div>
                <div className="asn-meta">
                  <div style={{width:60,height:18,borderRadius:10,background:'var(--line-2)'}}/>
                </div>
              </div>
            ))}
          </div>
        )}
        {!loading && (
          <>
            {filtered.map(a => (
              <Link key={a.id} href={`/inbound/${a.id}`} className="asn-card">
                <div className="asn-main">
                  <span className="asn-num">{a.asn_number}</span>
                  <span className="asn-sup">{a.supplier_code}</span>
                  {a.po_number && <span className="asn-po">PO: {a.po_number}</span>}
                </div>
                <div className="asn-meta">
                  {a.eta && <span className="asn-eta">ETA {new Date(a.eta).toLocaleDateString('en-GB', {day:'2-digit',month:'short'})}</span>}
                  <span className={`chip ${chipClass(a.status)}`}><span className="dot"/>{a.status.toUpperCase().replace('_',' ')}</span>
                </div>
              </Link>
            ))}
            {filtered.length === 0 && (
              <div className="asn-empty">No ASNs match your search.</div>
            )}
          </>
        )}
      </div>
    </SupervisorShell>
  );
}
