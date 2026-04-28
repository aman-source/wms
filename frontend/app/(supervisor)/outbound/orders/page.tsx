'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SupervisorShell from '@/components/supervisor/Shell';
import { apiFetch } from '@/lib/api';

interface OrderRow {
  id: string;
  order_number: string;
  customer_code: string;
  customer_name?: string;
  status: string;
  priority: number;
  required_date: string | null;
  created_at: string;
}

function chipClass(status: string) {
  switch (status?.toLowerCase()) {
    case 'picking': return 'chip-amber';
    case 'shipped': return 'chip-green';
    case 'allocated': return 'chip-blue';
    case 'cancelled': return 'chip-red';
    default: return 'chip-gray';
  }
}

export default function OutboundOrdersPage() {
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    apiFetch<{ data: OrderRow[] }>('/orders')
      .then(r => setOrders(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = orders.filter(o =>
    !filter ||
    o.order_number.toLowerCase().includes(filter.toLowerCase()) ||
    o.customer_code.toLowerCase().includes(filter.toLowerCase()) ||
    (o.customer_name ?? '').toLowerCase().includes(filter.toLowerCase())
  );

  const statusGroups = { new: 0, allocated: 0, picking: 0, packed: 0, shipped: 0, cancelled: 0 } as Record<string, number>;
  orders.forEach(o => { statusGroups[o.status] = (statusGroups[o.status] ?? 0) + 1; });

  function priorityLabel(p: number) {
    if (p <= 1) return <span className="chip chip-red">URGENT</span>;
    if (p <= 3) return <span className="chip chip-amber">HIGH</span>;
    return null;
  }

  return (
    <SupervisorShell active="outbound" breadcrumbs={['Cedar Falls DC', 'Outbound', 'Orders']}
      subnav={[
        { label: 'Orders', active: true },
        { label: 'Waves', active: false, href: '/outbound/waves' },
      ]}
    >
      <style>{`
        .outbound-page { padding: 20px 24px 60px; }
        .outbound-stats { display: flex; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
        .outbound-stat { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-2); padding: 10px 14px; min-width: 90px; }
        .outbound-stat .stat-val { font-size: 22px; font-weight: 600; letter-spacing: -0.02em; font-family: var(--font-mono); }
        .outbound-stat .stat-lbl { font-size: 11px; color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.06em; margin-top: 2px; }
        .outbound-toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
        .outbound-toolbar input { height: 30px; padding: 0 10px; border: 1px solid var(--line-2); border-radius: var(--r-2); font-size: 12px; background: var(--surface); outline: none; width: 240px; }
        .outbound-toolbar input:focus { border-color: var(--ink-2); }
        .order-card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3); margin-bottom: 6px; display: grid; grid-template-columns: 1fr auto; align-items: center; padding: 10px 14px; gap: 12px; transition: box-shadow 100ms; cursor: pointer; text-decoration: none; }
        .order-card:hover { box-shadow: var(--shadow-1); border-color: var(--line-2); }
        .order-card .order-main { display: flex; align-items: center; gap: 16px; min-width: 0; }
        .order-card .order-num { font-family: var(--font-mono); font-size: 13px; font-weight: 600; color: var(--ink-0); white-space: nowrap; }
        .order-card .order-cust { font-size: 12px; color: var(--ink-1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .order-card .order-meta { display: flex; align-items: center; gap: 10px; }
        .order-card .order-date { font-family: var(--font-mono); font-size: 11px; color: var(--ink-2); white-space: nowrap; }
        .order-empty { padding: 48px 0; text-align: center; color: var(--ink-3); font-size: 13px; }
      `}</style>
      <div className="outbound-page">
        {/* Stats strip */}
        <div className="outbound-stats">
          <div className="outbound-stat">
            <div className="stat-val">{orders.length}</div>
            <div className="stat-lbl">Total</div>
          </div>
          <div className="outbound-stat">
            <div className="stat-val">{statusGroups['new'] ?? 0}</div>
            <div className="stat-lbl">New</div>
          </div>
          <div className="outbound-stat">
            <div className="stat-val">{statusGroups['picking'] ?? 0}</div>
            <div className="stat-lbl">Picking</div>
          </div>
          <div className="outbound-stat">
            <div className="stat-val">{statusGroups['shipped'] ?? 0}</div>
            <div className="stat-lbl">Shipped</div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="outbound-toolbar">
          <h2 style={{margin:0, fontSize:14, fontWeight:600}}>Orders</h2>
          <input
            placeholder="Search order or customer…"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            style={{marginLeft:'auto'}}
          />
        </div>

        {loading && (
          <div style={{display:'flex',flexDirection:'column',gap:6}}>
            {[0,1,2,3,4].map(i => (
              <div key={i} className="order-card" style={{cursor:'default',pointerEvents:'none'}}>
                <div className="order-main">
                  <div style={{width:120,height:14,borderRadius:3,background:'var(--line-2)',animation:'none'}}/>
                  <div style={{width:160,height:12,borderRadius:3,background:'var(--line)'}}/>
                </div>
                <div className="order-meta">
                  <div style={{width:60,height:18,borderRadius:10,background:'var(--line-2)'}}/>
                </div>
              </div>
            ))}
          </div>
        )}
        {!loading && (
          <>
            {filtered.map(o => (
              <Link key={o.id} href={`/outbound/orders/${o.id}`} className="order-card">
                <div className="order-main">
                  <span className="order-num">{o.order_number}</span>
                  <span className="order-cust">{o.customer_name ?? o.customer_code}</span>
                  {priorityLabel(o.priority)}
                </div>
                <div className="order-meta">
                  {o.required_date && (
                    <span className="order-date">Due {new Date(o.required_date).toLocaleDateString('en-GB', {day:'2-digit',month:'short'})}</span>
                  )}
                  <span className={`chip ${chipClass(o.status)}`}><span className="dot"/>{o.status.toUpperCase()}</span>
                </div>
              </Link>
            ))}
            {filtered.length === 0 && (
              <div className="order-empty">No orders match your search.</div>
            )}
          </>
        )}
      </div>
    </SupervisorShell>
  );
}
