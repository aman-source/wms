'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { SkeletonDetail } from '@/components/ui/Skeleton';

interface OrderOut {
  id: string;
  order_number: string;
  customer_code: string;
  customer_name?: string;
  status: string;
  priority: number;
  required_date: string | null;
  created_at: string;
}

interface LineOut {
  id: string;
  sku_id: string;
  sku_code?: string | null;
  ordered_qty: number;
  allocated_qty: number;
  picked_qty: number;
  shipped_qty: number;
}

function lineState(l: LineOut): 'picked' | 'reserved' | 'exception' {
  if (l.picked_qty >= l.ordered_qty) return 'picked';
  if (l.picked_qty > 0 && l.picked_qty < l.ordered_qty) return 'exception';
  return 'reserved';
}

function statusChipClass(status: string) {
  switch (status?.toLowerCase()) {
    case 'picking': return 'chip-amber';
    case 'shipped': return 'chip-green';
    case 'allocated': return 'chip-blue';
    case 'cancelled': return 'chip-red';
    default: return 'chip-gray';
  }
}

export default function OrderDetailScreen() {
  const params = useParams();
  const id = params?.orderId as string | undefined;
  const [order, setOrder] = useState<OrderOut | null>(null);
  const [lines, setLines] = useState<LineOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shipment, setShipment] = useState<any>(null);
  const [showDispatch, setShowDispatch] = useState(false);
  const [carrier, setCarrier] = useState('');
  const [trackingNum, setTrackingNum] = useState('');
  const [showManualAlloc, setShowManualAlloc] = useState(false);
  const [availableBins, setAvailableBins] = useState<any[]>([]);

  function fetchData() {
    if (!id) return;
    setLoading(true);
    Promise.all([
      apiFetch<OrderOut>(`/orders/${id}`),
      apiFetch<{ data: LineOut[] }>(`/orders/${id}/lines`),
    ])
      .then(([ord, lns]) => {
        setOrder(ord); setLines(lns.data);
        apiFetch<{data:any[]}>('/shipments').then(r => {
          const s = r.data.find((s: any) => s.order_id === id);
          if (s) setShipment(s);
        }).catch(() => {});
      })
      .catch((err) => { console.error(err); setError('Failed to load order.'); })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const shortId = order?.order_number ?? id?.slice(0, 8) ?? '…';
  const totalUnits = lines.reduce((s, l) => s + l.ordered_qty, 0);

  return (
    <SupervisorShell active="outbound" breadcrumbs={['Cedar Falls DC','Outbound','Orders', shortId]}>
      <style>{`
        .od { padding:20px 24px 60px; max-width:1400px; display:grid; grid-template-columns:1.4fr 1fr; gap:16px; }
        @media (max-width: 1024px) { .od { grid-template-columns: 1fr; } }
        .od .panel { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); overflow:hidden; }
        .od .panel-hd { padding:12px 16px; border-bottom:1px solid var(--line); display:flex; align-items:center; gap:8px; }
        .od .panel-hd h3 { margin:0; font-size:13px; font-weight:600; }
        .od .hdr { grid-column: 1/-1; background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); padding:18px 20px; display:grid; grid-template-columns:auto 1fr auto; gap:20px; align-items:center;}
        .od .id { font-family:var(--font-mono); font-size:28px; font-weight:700; letter-spacing:-0.02em; color:var(--ink-0);}
        .od .facts { display:flex; gap:28px; flex-wrap:wrap; }
        .od .facts .f { display:flex; flex-direction:column; gap:2px;}
        .od .facts .k { font-size:10px; letter-spacing:0.08em; text-transform:uppercase; color:var(--ink-3);}
        .od .facts .v { font-family:var(--font-mono); font-size:13px; color:var(--ink-0); font-weight:500;}

        .pl { display:grid; grid-template-columns: repeat(6, 1fr); gap:0; padding:18px 20px; position:relative;}
        .pl .step { text-align:center; position:relative; }
        .pl .step .node {
          width:36px; height:36px; border-radius:50%; background:var(--paper-2); border:2px solid var(--line-2);
          display:grid; place-items:center; margin:0 auto; color:var(--ink-3); position:relative; z-index:2;
        }
        .pl .step[data-s="done"] .node { background:var(--ink-0); border-color:var(--ink-0); color:#fff; }
        .pl .step[data-s="active"] .node { background:var(--amber); border-color:var(--amber); color:#fff; box-shadow:0 0 0 4px var(--amber-bg);}
        .pl .step[data-s="pending"] .node { background:var(--paper-2); }
        .pl .step .label { margin-top:8px; font-family:var(--font-mono); font-size:11px; text-transform:uppercase; letter-spacing:0.06em; color:var(--ink-2);}
        .pl .step .meta { font-family:var(--font-mono); font-size:10px; color:var(--ink-3); margin-top:2px;}
        .pl .step::after { content:""; position:absolute; top:18px; left:50%; right:-50%; height:2px; background:var(--line-2); z-index:1;}
        .pl .step[data-s="done"]::after { background:var(--ink-0); }
        .pl .step:last-child::after { display:none; }

        .ln { display:grid; grid-template-columns: 48px 1fr 1fr auto; gap:14px; padding:12px 16px; border-top:1px solid var(--line); align-items:center;}
        .ln:first-child { border-top:0;}
        .ln .sn { font-family:var(--font-mono); font-weight:700; color:var(--ink-3);}
        .ln .pb { height:6px; border-radius:3px; background:var(--paper-2); overflow:hidden; display:flex;}
        .ln .pb i { height:100%; }
      `}</style>
      {message && <div style={{padding:'8px 24px',background:'var(--green-bg)',color:'var(--green-ink)',fontSize:13,borderBottom:'1px solid var(--line)'}}>{message}</div>}
      {error && <div style={{padding:'8px 24px',background:'var(--red-bg)',color:'var(--red-ink)',fontSize:13,borderBottom:'1px solid var(--line)'}}>{error}</div>}
      {loading && <SkeletonDetail />}
      {!loading && order && (
        <div className="od">
          <div className="hdr">
            <div>
              <div className="mono t-xs muted">ORDER</div>
              <div className="id">{order.order_number}</div>
              <div style={{display:'flex',gap:6,marginTop:6}}>
                <span className={`chip ${statusChipClass(order.status)}`}><span className="dot"/>{order.status.toUpperCase()}</span>
                {order.priority >= 2 && <span className="chip chip-red" style={{background:'transparent',border:'1px solid var(--red)'}}>URGENT</span>}
              </div>
            </div>
            <div className="facts">
              <div className="f"><span className="k">Customer</span><span className="v">{order.customer_name ?? order.customer_code}</span></div>
              <div className="f"><span className="k">Required by</span><span className="v">{order.required_date ? new Date(order.required_date).toLocaleDateString() : '—'}</span></div>
              <div className="f"><span className="k">Lines</span><span className="v">{lines.length} · {totalUnits} units</span></div>
              <div className="f"><span className="k">Customer code</span><span className="v">{order.customer_code}</span></div>
              <div className="f"><span className="k">Created</span><span className="v">{new Date(order.created_at).toLocaleDateString()}</span></div>
            </div>
            <div style={{display:'flex',gap:8}}>
              <button className="btn" onClick={async () => {
                try {
                  await apiFetch(`/orders/${id}/deallocate`, { method: 'POST' });
                  setMessage('Deallocated successfully');
                  fetchData();
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Deallocation failed');
                }
              }}>Deallocate</button>
              <button className="btn" onClick={async () => {
                if (!confirm('Cancel this order? This cannot be undone.')) return;
                try {
                  await apiFetch(`/orders/${id}/cancel`, { method: 'POST' });
                  setMessage('Order cancelled');
                  fetchData();
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Cancel failed');
                }
              }}>Cancel order</button>
              <button className="btn btn-primary" onClick={async () => {
                try {
                  const res = await apiFetch<{tasks_created: number}>(`/orders/${id}/release-wave`, { method: 'POST' });
                  setMessage(`Created ${res.tasks_created} pick tasks`);
                  fetchData();
                } catch(err) {
                  console.error(err);
                  setError('Release wave failed. Please try again.');
                }
              }}>Release wave</button>
            </div>
          </div>

          <section className="panel" style={{gridColumn:'1 / -1'}}>
            <div className="panel-hd"><h3>Fulfillment pipeline</h3></div>
            <div className="pl">
              {(['new','allocated','picking','packed','shipped','erp_confirm'] as const).map((step, i) => {
                const statusOrder = ['new','allocated','picking','packed','shipped','erp_confirm'];
                const cur = statusOrder.indexOf(order.status.toLowerCase());
                const s = i < cur ? 'done' : i === cur ? 'active' : 'pending';
                const labels = ['New','Allocated','Picking','Packed','Shipped','ERP confirm'];
                return (
                  <div className="step" key={step} data-s={s}>
                    <div className="node">{s==='done'?<Icon name="check" size={16}/>:s==='active'?<Icon name="zap" size={16}/>:i+1}</div>
                    <div className="label">{labels[i]}</div>
                    <div className="meta">{s==='pending'?'pending':''}</div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="panel-hd"><h3>Lines</h3><span className="t-xs muted" style={{marginLeft:'auto'}}>{lines.length} lines</span></div>
            <div>
              {lines.map((l, idx) => {
                const state = lineState(l);
                const pct_picked = l.ordered_qty > 0 ? (l.picked_qty / l.ordered_qty) * 100 : 0;
                const pct_reserved = l.ordered_qty > 0 ? ((l.allocated_qty - l.picked_qty) / l.ordered_qty) * 100 : 0;
                return (
                  <div className="ln" key={l.id}>
                    <div className="sn mono">L{String(idx+1).padStart(2,'0')}</div>
                    <div>
                      <div className="mono t-sm strong">{l.sku_code ?? l.sku_id.slice(0,8).toUpperCase()}</div>
                      <div className="t-xs muted">{l.sku_id}</div>
                    </div>
                    <div>
                      <div className="pb">
                        <i style={{width:`${pct_picked}%`, background: state==='exception'?'var(--red)':'var(--green)'}}/>
                        <i style={{width:`${Math.max(0,pct_reserved)}%`, background:'var(--blue)'}}/>
                        <i style={{flex:1, background:'var(--paper-2)'}}/>
                      </div>
                      <div className="mono t-xs muted" style={{marginTop:4}}>
                        <span style={{color:'var(--green-ink)'}}>{l.picked_qty} picked</span>
                        {' · '}
                        <span style={{color:'var(--blue-ink)'}}>{Math.max(0,l.allocated_qty-l.picked_qty)} reserved</span>
                        {' / '}
                        <span>{l.ordered_qty} ordered</span>
                      </div>
                    </div>
                    <div style={{textAlign:'right'}}>
                      {state==='exception' ? <span className="chip chip-red"><span className="dot"/>SHORT PICK</span> :
                       state==='picked' ? <span className="chip chip-green"><span className="dot"/>PICKED</span> :
                       <span className="chip chip-blue"><span className="dot"/>RESERVED</span>}
                    </div>
                  </div>
                );
              })}
              {lines.length === 0 && <div style={{padding:16, color:'var(--ink-3)', fontSize:13}}>No lines</div>}
            </div>
          </section>

          <div style={{display:'flex',flexDirection:'column',gap:16}}>
            <section className="panel">
              <div className="panel-hd">
                <h3>Allocations</h3>
                <div style={{marginLeft:'auto',display:'flex',gap:6}}>
                  <button className="btn btn-sm" onClick={async () => {
                    try {
                      await apiFetch(`/orders/${id}/allocate`, { method: 'POST' });
                      setMessage('Allocated successfully');
                      fetchData();
                    } catch (err: unknown) {
                      setError(err instanceof Error ? err.message : 'Allocation failed');
                    }
                  }}>Allocate</button>
                  <button className="btn btn-sm" onClick={async () => {
                    try {
                      const inv = await apiFetch<{data:any[]}>('/inventory');
                      setAvailableBins(inv.data.filter((i: any) => i.quantity > 0 && i.status === 'available'));
                    } catch {
                      setAvailableBins([]);
                    }
                    setShowManualAlloc(true);
                  }}>Manual allocate</button>
                </div>
              </div>
              {lines.some(l => l.allocated_qty > 0) ? (
                <table className="tbl">
                  <thead><tr><th>Line</th><th>SKU</th><th style={{textAlign:'right'}}>Qty reserved</th><th>Batch / Serial</th><th>State</th></tr></thead>
                  <tbody>
                    {lines.filter(l => l.allocated_qty > 0).map((l, idx) => (
                      <tr key={l.id}>
                        <td className="mono">L{String(idx+1).padStart(2,'0')}</td>
                        <td className="mono">{l.sku_code ?? l.sku_id.slice(0,8).toUpperCase()}</td>
                        <td className="mono" style={{textAlign:'right'}}>{l.allocated_qty}</td>
                        <td className="mono muted">—</td>
                        <td>{lineState(l)==='picked'?<span className="chip chip-green"><span className="dot"/>PICKED</span>:lineState(l)==='exception'?<span className="chip chip-amber"><span className="dot"/>PART. PICKED</span>:<span className="chip chip-blue"><span className="dot"/>RESERVED</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div style={{padding:16, color:'var(--ink-3)', fontSize:13}}>
                  No allocations yet &mdash; use <strong>Allocate</strong> or <strong>Manual allocate</strong>
                </div>
              )}
            </section>
            <section className="panel">
              <div className="panel-hd"><h3>Shipment</h3></div>
              <div style={{padding:14}}>
                {shipment ? (
                  <div style={{display:'flex',flexDirection:'column',gap:8}}>
                    <div style={{display:'flex',justifyContent:'space-between'}}>
                      <span className="t-xs muted">Carrier</span>
                      <span className="mono t-sm strong">{shipment.carrier || '—'}</span>
                    </div>
                    <div style={{display:'flex',justifyContent:'space-between'}}>
                      <span className="t-xs muted">Tracking #</span>
                      <span className="mono t-sm strong">{shipment.tracking_number || '—'}</span>
                    </div>
                    <div style={{display:'flex',justifyContent:'space-between'}}>
                      <span className="t-xs muted">Status</span>
                      <span className="chip chip-green"><span className="dot"/>{(shipment.status || '').toUpperCase()}</span>
                    </div>
                    <div style={{display:'flex',justifyContent:'space-between'}}>
                      <span className="t-xs muted">Dispatched</span>
                      <span className="mono t-xs">{shipment.shipped_at ? new Date(shipment.shipped_at).toLocaleString() : '—'}</span>
                    </div>
                  </div>
                ) : (
                  <>
                    <button className="btn btn-primary" style={{width:'100%'}} onClick={() => setShowDispatch(true)}>Dispatch order</button>
                    <div className="t-xs muted" style={{marginTop:8}}>Select a carrier and enter tracking info to dispatch.</div>
                    {showDispatch && (
                      <div style={{marginTop:12,display:'flex',flexDirection:'column',gap:10,padding:12,border:'1px solid var(--line)',borderRadius:'var(--r-2)',background:'var(--paper)'}}>
                        <label className="t-xs strong">Carrier</label>
                        <select className="input" value={carrier} onChange={e => setCarrier(e.target.value)} style={{height:32,fontSize:13}}>
                          <option value="">— Select carrier —</option>
                          <option value="FedEx">FedEx</option>
                          <option value="UPS">UPS</option>
                          <option value="DHL">DHL</option>
                          <option value="USPS">USPS</option>
                          <option value="Other">Other</option>
                        </select>
                        <label className="t-xs strong">Tracking number</label>
                        <input className="input" placeholder="Enter tracking number" value={trackingNum} onChange={e => setTrackingNum(e.target.value)} style={{height:32,fontSize:13}}/>
                        <div style={{display:'flex',gap:8,marginTop:4}}>
                          <button className="btn" onClick={() => { setShowDispatch(false); setCarrier(''); setTrackingNum(''); }}>Cancel</button>
                          <button className="btn btn-primary" onClick={async () => {
                            try {
                              await apiFetch(`/orders/${id}/dispatch`, {
                                method: 'POST',
                                headers: {'Content-Type': 'application/json'},
                                body: JSON.stringify({ order_id: id, carrier: carrier || null, tracking_number: trackingNum || null }),
                              });
                              setMessage('Order dispatched successfully');
                              setShowDispatch(false);
                              setCarrier('');
                              setTrackingNum('');
                              fetchData();
                            } catch (err: unknown) {
                              setError(err instanceof Error ? err.message : 'Dispatch failed');
                            }
                          }}>Confirm dispatch</button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
      {!loading && !order && (
        <div style={{padding:40, color:'var(--ink-3)', fontFamily:'var(--font-mono)', fontSize:13}}>Order not found.</div>
      )}
      {showManualAlloc && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.4)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={() => setShowManualAlloc(false)}>
          <div style={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'var(--r-3)',padding:24,minWidth:400,maxWidth:560,maxHeight:'80vh',overflow:'auto'}}
            onClick={e => e.stopPropagation()}>
            <h3 style={{margin:'0 0 16px',fontSize:15}}>Manual allocation</h3>
            <p style={{fontSize:12,color:'var(--ink-3)',marginBottom:12}}>Select inventory to reserve for this order</p>

            {availableBins.length > 0 ? (
              <table style={{width:'100%',fontSize:12,borderCollapse:'collapse'}}>
                <thead>
                  <tr>
                    <th style={{textAlign:'left',padding:6}}>SKU</th>
                    <th style={{textAlign:'left',padding:6}}>Bin</th>
                    <th style={{textAlign:'right',padding:6}}>Available</th>
                    <th style={{textAlign:'left',padding:6}}>Batch</th>
                    <th style={{textAlign:'right',padding:6}}>Select</th>
                  </tr>
                </thead>
                <tbody>
                  {availableBins.map((bin, i) => (
                    <tr key={i} style={{borderTop:'1px solid var(--line)'}}>
                      <td style={{padding:6}} className="mono">{String(bin.sku_id).slice(0,8).toUpperCase()}</td>
                      <td style={{padding:6}} className="mono">{String(bin.location_id).slice(0,8).toUpperCase()}</td>
                      <td className="mono" style={{textAlign:'right',padding:6}}>{bin.quantity}</td>
                      <td style={{padding:6}} className="mono muted">{bin.batch_no || bin.serial_no || '—'}</td>
                      <td style={{padding:6}}><input type="number" min={0} max={bin.quantity} style={{width:60,textAlign:'right'}} placeholder="0" className="input"/></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div style={{padding:16, color:'var(--ink-3)', fontSize:12}}>No available inventory found.</div>
            )}

            <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:16}}>
              <button className="btn btn-sm" onClick={() => setShowManualAlloc(false)}>Cancel</button>
              <button className="btn btn-sm btn-primary" onClick={async () => {
                try {
                  await apiFetch(`/orders/${id}/allocate`, { method: 'POST' });
                  setShowManualAlloc(false);
                  fetchData();
                  setMessage('Allocated successfully');
                } catch (err: unknown) {
                  setError(err instanceof Error ? err.message : 'Allocation failed');
                }
              }}>Allocate selected</button>
            </div>
          </div>
        </div>
      )}
    </SupervisorShell>
  );
}
