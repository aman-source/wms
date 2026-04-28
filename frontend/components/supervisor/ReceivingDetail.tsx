'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { SkeletonDetail } from '@/components/ui/Skeleton';

interface AsnOut {
  id: string;
  asn_number: string;
  supplier_code: string;
  po_id: string | null;
  status: string;
  eta: string | null;
  created_at: string;
}

interface ReceivingRow {
  id: string;
  sku_id: string;
  received_qty: number;
  discrepancy_qty: number;
  discrepancy_reason: string | null;
  dock_id: string | null;
  received_at: string | null;
}

function rowState(r: ReceivingRow): 'ok' | 'short' | 'damaged' | 'partial' {
  if (r.discrepancy_qty === 0) return 'ok';
  if (r.discrepancy_reason?.toLowerCase().includes('damage')) return 'damaged';
  if (r.discrepancy_qty < 0) return 'short';
  return 'partial';
}

function statusChipClass(status: string) {
  switch (status?.toLowerCase()) {
    case 'received': return 'chip-green';
    case 'partially_received': return 'chip-amber';
    case 'in_transit': return 'chip-blue';
    case 'cancelled': return 'chip-red';
    default: return 'chip-gray';
  }
}

export default function ReceivingDetailScreen() {
  const params = useParams();
  const id = params?.asnId as string | undefined;
  const [asn, setAsn] = useState<AsnOut | null>(null);
  const [rows, setRows] = useState<ReceivingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [poLines, setPoLines] = useState<any[]>([]);

  function fetchData() {
    if (!id) return;
    setLoading(true);
    Promise.all([
      apiFetch<AsnOut>(`/asns/${id}`),
      apiFetch<{ data: ReceivingRow[] }>(`/asns/${id}/receiving`),
    ])
      .then(([a, r]) => {
        setAsn(a); setRows(r.data);
        if (a.po_id) {
          apiFetch<{lines: any[]}>(`/purchase-orders/${a.po_id}`)
            .then(po => setPoLines(po.lines ?? []))
            .catch(() => setPoLines([]));
        }
      })
      .catch((err) => { console.error(err); setError('Failed to load ASN.'); })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const shortId = asn?.asn_number ?? id?.slice(0, 8) ?? '…';
  const totalReceived = rows.reduce((s, r) => s + r.received_qty, 0);
  const discrepancies = rows.filter(r => r.discrepancy_qty !== 0).length;

  return (
    <SupervisorShell active="inbound" breadcrumbs={['Cedar Falls DC','Inbound', shortId]}>
      <style>{`
        .rc { padding:20px 24px 60px; max-width:1400px; display:grid; grid-template-columns:1.3fr 1fr; gap:16px;}
        @media (max-width: 1024px) { .rc { grid-template-columns: 1fr; } }
        .rc .panel { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); overflow:hidden;}
        .rc .panel-hd { padding:12px 16px; border-bottom:1px solid var(--line); display:flex; align-items:center; gap:8px;}
        .rc .panel-hd h3 { margin:0; font-size:13px; font-weight:600;}
        .rc .hdr { grid-column:1/-1; background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); padding:18px 20px; display:grid; grid-template-columns:auto 1fr auto; gap:20px; align-items:center;}
        .rc .id { font-family:var(--font-mono); font-size:28px; font-weight:700; letter-spacing:-0.02em;}
        .rc .facts { display:flex; gap:28px; flex-wrap:wrap;}
        .rc .facts .f { display:flex; flex-direction:column; gap:2px;}
        .rc .facts .k { font-size:10px; letter-spacing:0.08em; text-transform:uppercase; color:var(--ink-3);}
        .rc .facts .v { font-family:var(--font-mono); font-size:13px; color:var(--ink-0); font-weight:500;}

        .dock { padding:16px 20px; display:grid; grid-template-columns: auto 1fr; gap:16px; align-items:center;}
        .dock .bay {
          width:100px; height:84px; border:2px dashed var(--line-3); border-radius:var(--r-3);
          display:flex; flex-direction:column; align-items:center; justify-content:center;
          background: repeating-linear-gradient(45deg, var(--paper-2) 0 6px, var(--paper) 6px 12px);
        }
        .dock .bay .code { font-family:var(--font-mono); font-size:20px; font-weight:700; color:var(--ink-0);}
        .dock .bay .label { font-family:var(--font-mono); font-size:10px; color:var(--ink-3); letter-spacing:0.06em; text-transform:uppercase;}
      `}</style>
      {message && <div style={{padding:'8px 24px',background:'var(--green-bg)',color:'var(--green-ink)',fontSize:13,borderBottom:'1px solid var(--line)'}}>{message}</div>}
      {error && <div style={{padding:'8px 24px',background:'var(--red-bg)',color:'var(--red-ink)',fontSize:13,borderBottom:'1px solid var(--line)'}}>{error}</div>}
      {loading && <SkeletonDetail />}
      {!loading && asn && (
        <div className="rc">
          <div className="hdr">
            <div>
              <div className="mono t-xs muted">ASN</div>
              <div className="id">{asn.asn_number}</div>
              <div style={{display:'flex',gap:6,marginTop:6}}>
                <span className={`chip ${statusChipClass(asn.status)}`}><span className="dot"/>{asn.status.toUpperCase().replace('_',' ')}</span>
                {asn?.status === 'received' && rows.length > 0 && <span className="chip chip-amber"><span className="dot"/>PUTAWAY PENDING</span>}
              </div>
            </div>
            <div className="facts">
              <div className="f"><span className="k">PO</span><span className="v">{asn.po_id ? asn.po_id.slice(0,8).toUpperCase() : '—'}</span></div>
              <div className="f"><span className="k">Supplier</span><span className="v">{asn.supplier_code}</span></div>
              <div className="f"><span className="k">ETA</span><span className="v">{asn.eta ? new Date(asn.eta).toLocaleDateString() : '—'}</span></div>
              <div className="f"><span className="k">Units received</span><span className="v">{totalReceived}</span></div>
              <div className="f"><span className="k">Discrepancies</span><span className="v">{discrepancies}</span></div>
            </div>
            <div style={{display:'flex',gap:8}}>
              <button className="btn" onClick={() => {
                const w = window.open('', '_blank');
                if (!w) return;
                w.document.write(`
                  <html><head><title>GRN — ${asn.asn_number}</title>
                  <style>body{font-family:sans-serif;padding:24px} table{width:100%;border-collapse:collapse} th,td{border:1px solid #ccc;padding:8px;text-align:left} th{background:#f5f5f5}</style>
                  </head><body>
                  <h1>Goods Receiving Note</h1>
                  <p><strong>ASN:</strong> ${asn.asn_number} | <strong>Supplier:</strong> ${asn.supplier_code} | <strong>PO:</strong> ${asn.po_id ? asn.po_id.slice(0,8).toUpperCase() : '\u2014'}</p>
                  <table><thead><tr><th>SKU</th><th>Received</th><th>Discrepancy</th><th>Note</th></tr></thead>
                  <tbody>${rows.map(l => `<tr><td>${l.sku_id.slice(0,8).toUpperCase()}</td><td>${l.received_qty}</td><td>${l.discrepancy_qty}</td><td>${l.discrepancy_reason ?? '\u2014'}</td></tr>`).join('')}</tbody>
                  </table>
                  <p style="margin-top:24px;color:#888">Printed ${new Date().toLocaleString()}</p>
                  </body></html>
                `);
                w.document.close();
                w.print();
              }}><Icon name="external" size={12}/> Print GRN</button>
              <button className="btn btn-primary" onClick={async () => {
                try {
                  const res = await apiFetch<{tasks_created: number}>(`/asns/${id}/generate-putaway`, { method: 'POST' });
                  setMessage(`Created ${res.tasks_created} putaway tasks`);
                  fetchData();
                } catch(err) {
                  console.error(err);
                  setError('Generate putaway failed. Please try again.');
                }
              }}>Generate putaway tasks</button>
            </div>
          </div>

          <section className="panel">
            <div className="panel-hd">
              <h3>Lines</h3>
              <span className="t-xs muted" style={{marginLeft:'auto'}}>{rows.length} SKUs · {discrepancies} discrepanc{discrepancies===1?'y':'ies'}</span>
            </div>
            <table className="tbl">
              <thead><tr><th>SKU</th><th style={{textAlign:'right'}}>Received</th><th style={{textAlign:'right'}}>Discrepancy</th><th>Note</th><th>State</th></tr></thead>
              <tbody>
                {rows.map(r => {
                  const state = rowState(r);
                  return (
                    <tr key={r.id}>
                      <td className="mono">{r.sku_id.slice(0,8).toUpperCase()}</td>
                      <td className="mono" style={{textAlign:'right',fontWeight:500}}>{r.received_qty}</td>
                      <td className="mono" style={{textAlign:'right',color:r.discrepancy_qty<0?(state==='damaged'?'var(--red-ink)':'var(--amber-ink)'):'inherit'}}>
                        {r.discrepancy_qty === 0 ? '0' : r.discrepancy_qty}
                      </td>
                      <td className={!r.discrepancy_reason?'muted':'t-xs'}>{r.discrepancy_reason ?? '—'}</td>
                      <td>
                        {state==='ok'?<span className="chip chip-green"><span className="dot"/>OK</span>:
                         state==='short'?<span className="chip chip-amber"><span className="dot"/>SHORT</span>:
                         state==='damaged'?<span className="chip chip-red"><span className="dot"/>DAMAGED</span>:
                         <span className="chip chip-amber"><span className="dot"/>PARTIAL</span>}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={5} style={{padding:16, color:'var(--ink-3)'}}>No receiving records</td></tr>}
              </tbody>
            </table>
          </section>

          {asn.po_id && (() => {
            // Build match rows by joining PO lines with receiving lines by sku_id
            const matchRows = poLines.map(pl => {
              const recvTotal = rows
                .filter(r => r.sku_id === String(pl.sku_id))
                .reduce((s, r) => s + r.received_qty, 0);
              return {
                sku_code: String(pl.sku_id).slice(0, 8).toUpperCase(),
                po_qty: pl.ordered_qty,
                received_qty: recvTotal,
                variance: recvTotal - pl.ordered_qty,
              };
            });
            // Also include receiving SKUs not in PO
            const poSkuIds = new Set(poLines.map(pl => String(pl.sku_id)));
            const extraRows = rows
              .filter(r => !poSkuIds.has(r.sku_id))
              .reduce<Record<string, {sku_code:string; po_qty:number; received_qty:number; variance:number}>>((acc, r) => {
                if (!acc[r.sku_id]) acc[r.sku_id] = { sku_code: r.sku_id.slice(0,8).toUpperCase(), po_qty: 0, received_qty: 0, variance: 0 };
                acc[r.sku_id].received_qty += r.received_qty;
                acc[r.sku_id].variance = acc[r.sku_id].received_qty;
                return acc;
              }, {});
            const allRows = [...matchRows, ...Object.values(extraRows)];
            const allMatch = allRows.every(r => r.variance === 0);
            const hasOver = allRows.some(r => r.variance > 0);
            const hasShort = allRows.some(r => r.variance < 0);
            const matchStatus = allMatch ? 'All lines match' : hasOver && hasShort ? 'Mixed variances' : hasOver ? 'Over-received' : 'Short-received';

            return (
              <section className="panel" style={{gridColumn:'1 / -1', marginTop:0}}>
                <div className="panel-hd">
                  <h3>PO Matching</h3>
                  <span className="hint" style={{marginLeft:'auto', fontSize:11}}>{matchStatus}</span>
                </div>
                <div>
                  <table className="tbl" style={{width:'100%'}}>
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th style={{textAlign:'right'}}>PO Qty</th>
                        <th style={{textAlign:'right'}}>Received</th>
                        <th style={{textAlign:'right'}}>Variance</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allRows.map((row, i) => (
                        <tr key={i} style={{background: row.variance !== 0 ? 'var(--red-bg)' : undefined}}>
                          <td className="mono">{row.sku_code}</td>
                          <td className="mono" style={{textAlign:'right'}}>{row.po_qty}</td>
                          <td className="mono" style={{textAlign:'right'}}>{row.received_qty}</td>
                          <td className="mono" style={{textAlign:'right'}}>{row.variance}</td>
                          <td>{row.variance === 0 ? <span className="chip chip-green"><span className="dot"/>MATCH</span> :
                               row.variance > 0 ? <span className="chip chip-amber"><span className="dot"/>OVER</span> :
                               <span className="chip chip-red"><span className="dot"/>SHORT</span>}</td>
                        </tr>
                      ))}
                      {allRows.length === 0 && <tr><td colSpan={5} style={{padding:16, color:'var(--ink-3)'}}>No PO lines found</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}

          <div style={{display:'flex',flexDirection:'column',gap:16}}>
            <section className="panel">
              <div className="panel-hd"><h3>Dock assignment</h3></div>
              <div className="dock">
                <div className="bay">
                  <div className="label">DOCK</div>
                  <div className="code">{rows[0]?.dock_id ?? '—'}</div>
                </div>
                <div>
                  <div className="t-sm"><span className="strong">Supplier: {asn.supplier_code}</span></div>
                  <div className="t-xs muted mono">
                    {asn.eta ? `ETA ${new Date(asn.eta).toLocaleString()}` : 'No ETA recorded'}
                  </div>
                  <div className="t-xs muted mono">
                    {rows[0]?.received_at ? `First receive: ${new Date(rows[0].received_at).toLocaleString()}` : 'Not yet received'}
                  </div>
                </div>
              </div>
            </section>

            {discrepancies > 0 && (
              <section className="panel">
                <div className="panel-hd"><h3>Discrepancy actions</h3></div>
                <div style={{padding:14, display:'flex', flexDirection:'column', gap:10}}>
                  {rows.filter(r => r.discrepancy_qty !== 0).map(r => {
                    const state = rowState(r);
                    return (
                      <div key={r.id} style={{padding:10, background: state==='damaged'?'var(--red-bg)':'var(--amber-bg)', borderRadius:'var(--r-2)', fontSize:12}}>
                        <strong>{r.sku_id.slice(0,8).toUpperCase()} · {Math.abs(r.discrepancy_qty)} {state}.</strong> {r.discrepancy_reason ?? 'Review required.'}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
      {!loading && !asn && (
        <div style={{padding:40, color:'var(--ink-3)', fontFamily:'var(--font-mono)', fontSize:13}}>ASN not found.</div>
      )}
    </SupervisorShell>
  );
}
