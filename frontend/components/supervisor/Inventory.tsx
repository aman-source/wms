'use client';
import { useState, useEffect } from 'react';
import React from 'react';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { SkeletonTable } from '@/components/ui/Skeleton';

interface InvRow {
  id: string;
  sku_id: string;
  location_id: string;
  quantity: number;
  status: string;
  batch_no: string | null;
  serial_no: string | null;
}

interface SkuGroup {
  sku_id: string;
  avail: number;
  rsvd: number;
  picked: number;
  packed: number;
  damaged: number;
  bins: number;
}

interface LocGroup {
  location_id: string;
  sku_count: number;
  avail: number;
  rsvd: number;
}

function alertChip(a: string | null) {
  if (!a) return <span className="mono t-xs muted">—</span>;
  const map: Record<string, [string, string]> = { oos:['red','OOS'], low:['amber','LOW'], dead:['gray','DEAD'], expiry:['red','EXP'] };
  const [tone, label] = map[a as keyof typeof map] ?? ['gray', a ?? '—'];
  return <span className={`chip chip-${tone}`}><span className="dot"/>{label}</span>;
}

export default function InventoryScreen() {
  const [mode, setMode] = useState<'sku'|'loc'|'tracking'|'reservations'>('sku');
  const [rows, setRows] = useState<InvRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [skuMap, setSkuMap] = useState<Record<string, {sku_code: string; description: string | null; tracking?: string}>>({});
  const [error, setError] = useState<string | null>(null);
  const [zoneFilter, setZoneFilter] = useState<string>('');
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [sortBy, setSortBy] = useState<string>('sku');

  // Tracking tab state
  const [trackingQuery, setTrackingQuery] = useState('');
  const [trackingType, setTrackingType] = useState<'batch'|'serial'>('batch');
  const [trackingResults, setTrackingResults] = useState<any[]>([]);
  const [trackingHistory, setTrackingHistory] = useState<any[]>([]);
  const [selectedSku, setSelectedSku] = useState<string|null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);

  // Reservations tab state
  const [reservations, setReservations] = useState<any[]>([]);
  const [reservationsLoading, setReservationsLoading] = useState(false);

  const searchTracking = async () => {
    if (!trackingQuery.trim()) return;
    setTrackingLoading(true);
    try {
      const param = trackingType === 'batch' ? `batch_no=${encodeURIComponent(trackingQuery)}` : `serial_no=${encodeURIComponent(trackingQuery)}`;
      const r = await apiFetch<{data:any[]}>(`/inventory/search?${param}`);
      setTrackingResults(r.data);
      setTrackingHistory([]);
      setSelectedSku(null);
    } catch { setTrackingResults([]); }
    finally { setTrackingLoading(false); }
  };

  const loadHistory = async (skuId: string) => {
    setSelectedSku(skuId);
    try {
      const r = await apiFetch<{data:any[]}>(`/inventory/history/${skuId}`);
      setTrackingHistory(r.data);
    } catch { setTrackingHistory([]); }
  };

  useEffect(() => {
    if (mode === 'reservations') {
      setReservationsLoading(true);
      apiFetch<{data:any[]}>('/inventory/reservations')
        .then(r => setReservations(r.data))
        .catch(() => setReservations([]))
        .finally(() => setReservationsLoading(false));
    }
  }, [mode]);

  useEffect(() => {
    Promise.all([
      apiFetch<{ data: InvRow[] }>('/inventory'),
      apiFetch<{ data: Array<{id: string; sku_code: string; description: string | null; tracking?: string}> }>('/skus'),
    ])
      .then(([invRes, skuRes]) => {
        setRows(invRes.data);
        const map: Record<string, {sku_code: string; description: string | null; tracking?: string}> = {};
        for (const s of skuRes.data) {
          map[s.id] = { sku_code: s.sku_code, description: s.description, tracking: s.tracking };
        }
        setSkuMap(map);
      })
      .catch((err) => { console.error(err); setError('Failed to load data'); })
      .finally(() => setLoading(false));
  }, []);

  // Extract unique zones from location_ids (first character as zone code)
  const allZones = Array.from(new Set(rows.map(r => r.location_id.split('-')[0] ?? r.location_id.charAt(0)))).sort();

  // Group by sku_id
  const grouped = rows.reduce<Record<string, SkuGroup>>((acc, r) => {
    if (!acc[r.sku_id]) acc[r.sku_id] = { sku_id: r.sku_id, avail: 0, rsvd: 0, picked: 0, packed: 0, damaged: 0, bins: 0 };
    const g = acc[r.sku_id];
    g.bins++;
    if (r.status === 'available') g.avail += r.quantity;
    else if (r.status === 'reserved') g.rsvd += r.quantity;
    else if (r.status === 'picked') g.picked += r.quantity;
    else if (r.status === 'packed') g.packed += r.quantity;
    else if (r.status === 'damaged') g.damaged += r.quantity;
    return acc;
  }, {});

  const allSkuGroups = Object.values(grouped);

  // Filter skuGroups by search, zone, alerts, and sort
  const q = search.trim().toLowerCase();
  const skuGroups = allSkuGroups.filter(g => {
    const info = skuMap[g.sku_id];
    // text search
    if (q && !(
      g.sku_id.toLowerCase().includes(q) ||
      (info?.sku_code ?? '').toLowerCase().includes(q) ||
      (info?.description ?? '').toLowerCase().includes(q)
    )) return false;
    // zone filter: check if any inventory row for this SKU is in the selected zone
    if (zoneFilter) {
      const hasZone = rows.some(r => r.sku_id === g.sku_id && (r.location_id.split('-')[0] ?? r.location_id.charAt(0)) === zoneFilter);
      if (!hasZone) return false;
    }
    // alerts only
    if (alertsOnly) {
      const alert = g.avail === 0 && g.rsvd === 0 ? 'oos' : g.avail < 10 ? 'low' : null;
      if (!alert) return false;
    }
    return true;
  }).sort((a, b) => {
    const infoA = skuMap[a.sku_id];
    const infoB = skuMap[b.sku_id];
    if (sortBy === 'avail') return a.avail - b.avail;
    if (sortBy === 'zone') return a.sku_id.localeCompare(b.sku_id);
    // default: sku code
    return (infoA?.sku_code ?? a.sku_id).localeCompare(infoB?.sku_code ?? b.sku_id);
  });

  // Group by location_id
  const locGrouped = rows.reduce<Record<string, LocGroup>>((acc, r) => {
    if (!acc[r.location_id]) acc[r.location_id] = { location_id: r.location_id, sku_count: 0, avail: 0, rsvd: 0 };
    const g = acc[r.location_id];
    g.sku_count++;
    if (r.status === 'available') g.avail += r.quantity;
    else if (r.status === 'reserved') g.rsvd += r.quantity;
    return acc;
  }, {});
  const locGroups = Object.values(locGrouped);

  const totalAvail = allSkuGroups.reduce((s, g) => s + g.avail, 0);
  const totalRsvd  = allSkuGroups.reduce((s, g) => s + g.rsvd, 0);
  const totalPicked = allSkuGroups.reduce((s, g) => s + g.picked, 0);
  const totalPacked = allSkuGroups.reduce((s, g) => s + g.packed, 0);
  const totalDmg   = allSkuGroups.reduce((s, g) => s + g.damaged, 0);

  return (
    <SupervisorShell active="inventory" breadcrumbs={['Cedar Falls DC', 'Inventory']}>
      <style>{`
        .inv { padding: 20px 24px 60px; max-width: 1600px; }
        .inv-toggle { display: inline-flex; border: 1px solid var(--line-2); border-radius: var(--r-2); overflow: hidden; }
        .inv-toggle button { height: 30px; padding: 0 14px; background: var(--surface); border: 0; border-right: 1px solid var(--line-2); font-size: 12px; color: var(--ink-2); cursor: pointer; font-family: var(--font-sans); }
        .inv-toggle button:last-child { border-right: 0; }
        .inv-toggle button[data-active="1"] { background: var(--ink-0); color: #fff; }

        .inv-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; margin: 14px 0; }
        .inv-kpis .k {
          background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3);
          padding: 10px 12px; display: flex; flex-direction: column; gap: 4px;
        }
        .inv-kpis .k .l { font-size: 10px; color: var(--ink-3); letter-spacing: 0.08em; text-transform: uppercase; }
        .inv-kpis .k .v { font-family: var(--font-mono); font-size: 20px; color: var(--ink-0); }

        .inv-wrap { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3); overflow-x: auto; }
        .inv-tools {
          padding: 10px 12px; display: flex; align-items: center; gap: 8px;
          border-bottom: 1px solid var(--line); flex-wrap: wrap;
        }
        .inv-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
        .inv-tbl th { padding: 8px 12px; text-align: left; font-size: 10px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-3); border-bottom: 1px solid var(--line-2); background: var(--paper); white-space: nowrap; }
        .inv-tbl td { padding: 10px 12px; border-bottom: 1px solid var(--line); white-space: nowrap; }
        .inv-tbl tr:hover td { background: var(--paper-2); cursor: pointer; }
        .inv-tbl tr[data-exp="1"] td { background: #fff8ec; }
        .inv-tbl tr[data-exp="1"] td:first-child { box-shadow: inset 2px 0 0 var(--amber); }

        .inv-expand { background: var(--paper); padding: 0; }
        .inv-expand .inner { padding: 14px 16px 18px; display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
        .sub-tbl { font-size: 11px; }
        .sub-tbl th { background: transparent; color: var(--ink-3); padding: 6px 8px; font-size: 10px; }
        .sub-tbl td { padding: 6px 8px; border-bottom: 1px dashed var(--line); }

        .stat-bar { display: flex; height: 10px; border-radius: 2px; overflow: hidden; background: var(--paper-2); }
        .stat-bar i { display: block; height: 100%; }
        .stat-bar .avail { background: var(--green); }
        .stat-bar .rsvd  { background: var(--blue); }
        .stat-bar .pckd  { background: var(--amber); }
        .stat-bar .dmg   { background: var(--red); }
      `}</style>

      <div className="inv">
        {error && <div className="text-red-500 p-4">{error}</div>}
        <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:8}}>
          <h1 style={{margin:0,fontSize:22,letterSpacing:'-0.015em'}}>Inventory</h1>
          <span className="mono t-xs muted">{rows.length} ROWS · {allSkuGroups.length} SKUs</span>
          <div style={{marginLeft:'auto',display:'flex',gap:8,alignItems:'center'}}>
            <div className="inv-toggle">
              <button data-active={mode==='sku'?'1':'0'} onClick={()=>setMode('sku')}>BY SKU</button>
              <button data-active={mode==='loc'?'1':'0'} onClick={()=>setMode('loc')}>BY LOCATION</button>
              <button data-active={mode==='tracking'?'1':'0'} onClick={()=>setMode('tracking')}>TRACKING</button>
              <button data-active={mode==='reservations'?'1':'0'} onClick={()=>setMode('reservations')}>RESERVATIONS</button>
            </div>
            <button className="btn btn-sm" onClick={() => {
              const header = 'SKU Code,Description,Tracking,Bins,Available,Reserved,Picked,Damaged,Alert';
              const csvRows = skuGroups.map(g => {
                const info = skuMap[g.sku_id];
                const skuCode = info?.sku_code ?? g.sku_id.slice(0,8);
                const desc = info?.description ?? '';
                const tracking = info?.tracking ?? '';
                const alert = g.avail === 0 && g.rsvd === 0 ? 'OOS' : g.avail < 10 ? 'LOW' : '';
                return [skuCode, desc, tracking, g.bins, g.avail, g.rsvd, g.picked, g.damaged, alert]
                  .map(v => `"${String(v).replace(/"/g,'""')}"`).join(',');
              });
              const blob = new Blob([[header, ...csvRows].join('\n')], {type:'text/csv'});
              const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
              a.download = `inventory-${new Date().toISOString().slice(0,10)}.csv`; a.click();
            }}><Icon name="external" size={12}/> Export</button>
          </div>
        </div>

        <div className="inv-kpis">
          <div className="k"><span className="l">Available</span><span className="v">{totalAvail}</span></div>
          <div className="k"><span className="l">Reserved</span><span className="v">{totalRsvd}</span></div>
          <div className="k"><span className="l">Picked</span><span className="v">{totalPicked}</span></div>
          <div className="k"><span className="l">Packed</span><span className="v">{totalPacked}</span></div>
          <div className="k"><span className="l">Damaged</span><span className="v" style={{color:'var(--red-ink)'}}>{totalDmg}</span></div>
          <div className="k"><span className="l">SKU groups</span><span className="v">{skuGroups.length}</span></div>
        </div>

        <div className="inv-wrap">
          <div className="inv-tools">
            <div style={{display:'flex',alignItems:'center',gap:6,padding:'0 10px',height:30,border:'1px solid var(--line-2)',borderRadius:'var(--r-2)',background:'var(--paper)',width:'min(320px, 100%)',flexShrink:1}}>
              <Icon name="search" size={13} color="var(--ink-3)"/>
              <input className="input" style={{border:0,background:'transparent',width:'100%',padding:0,height:28}} placeholder="SKU code, barcode, description…" value={search} onChange={e => setSearch(e.target.value)}/>
            </div>
            <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
              <Icon name="filter" size={11}/>
              <select className="input" style={{height:28,fontSize:12,padding:'0 8px'}} value={zoneFilter}
                onChange={e => setZoneFilter(e.target.value)}>
                <option value="">All zones</option>
                {allZones.map(z => <option key={z} value={z}>{z}</option>)}
              </select>
              <button className={`btn btn-sm${alertsOnly ? ' btn-primary' : ''}`}
                onClick={() => setAlertsOnly(v => !v)}>
                Alerts only{alertsOnly ? ' ✓' : ''}
              </button>
            </div>
            <div style={{marginLeft:'auto',display:'flex',gap:6,alignItems:'center'}}>
              <span className="t-xs muted mono">SORT</span>
              <select className="input" style={{height:28,fontSize:12,padding:'0 8px'}} value={sortBy}
                onChange={e => setSortBy(e.target.value)}>
                <option value="sku">SKU code</option>
                <option value="avail">Available qty</option>
                <option value="zone">Zone</option>
              </select>
            </div>
          </div>

          {mode === 'sku' && (
            <table className="inv-tbl">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Description</th>
                  <th>Track</th>
                  <th style={{textAlign:'right'}}>Bins</th>
                  <th style={{textAlign:'right'}}>Available</th>
                  <th style={{textAlign:'right'}}>Reserved</th>
                  <th style={{textAlign:'right'}}>Picked</th>
                  <th style={{textAlign:'right'}}>Damaged</th>
                  <th style={{width:240}}>Distribution</th>
                  <th>Alert</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={10} style={{padding:0,border:0}}><SkeletonTable cols={6} rows={8} /></td></tr>}
                {!loading && skuGroups.length === 0 && <tr><td colSpan={10} style={{textAlign:'center',padding:24,color:'var(--ink-3)'}}>No inventory data</td></tr>}
                {skuGroups.map((g) => {
                  const total = g.avail + g.rsvd + g.picked + g.damaged || 1;
                  const alert = g.avail === 0 && g.rsvd === 0 ? 'oos' : g.avail < 10 ? 'low' : null;
                  const info = skuMap[g.sku_id];
                  const skuCode = info?.sku_code ?? g.sku_id.slice(0,8);
                  const desc = info?.description ?? info?.sku_code ?? g.sku_id.slice(0,8);
                  const tracking = info?.tracking ?? '—';
                  return (
                    <tr key={g.sku_id}>
                      <td className="mono"><strong>{skuCode}</strong></td>
                      <td className="mono muted">{desc}</td>
                      <td><span className="chip chip-gray">{tracking}</span></td>
                      <td className="mono" style={{textAlign:'right'}}>{g.bins}</td>
                      <td className="mono" style={{textAlign:'right', color:g.avail===0?'var(--red-ink)':'var(--ink-0)', fontWeight:500}}>{g.avail}</td>
                      <td className="mono" style={{textAlign:'right', color:'var(--blue-ink)'}}>{g.rsvd}</td>
                      <td className="mono" style={{textAlign:'right', color: g.picked?'var(--amber-ink)':'var(--ink-3)'}}>{g.picked || '—'}</td>
                      <td className="mono" style={{textAlign:'right', color: g.damaged?'var(--red-ink)':'var(--ink-3)'}}>{g.damaged || '—'}</td>
                      <td>
                        <div className="stat-bar">
                          <i className="avail" style={{width:`${(g.avail/total)*100}%`}}/>
                          <i className="rsvd"  style={{width:`${(g.rsvd/total)*100}%`}}/>
                          <i className="pckd"  style={{width:`${(g.picked/total)*100}%`}}/>
                          <i className="dmg"   style={{width:`${(g.damaged/total)*100}%`}}/>
                        </div>
                      </td>
                      <td>{alertChip(alert)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {mode === 'loc' && (
            <table className="inv-tbl">
              <thead>
                <tr>
                  <th>Location</th>
                  <th style={{textAlign:'right'}}>SKU Count</th>
                  <th style={{textAlign:'right'}}>Total Available</th>
                  <th style={{textAlign:'right'}}>Total Reserved</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={4} style={{padding:0,border:0}}><SkeletonTable cols={4} rows={8} /></td></tr>}
                {!loading && locGroups.length === 0 && <tr><td colSpan={4} style={{textAlign:'center',padding:24,color:'var(--ink-3)'}}>No inventory data</td></tr>}
                {locGroups.map((g) => (
                  <tr key={g.location_id}>
                    <td className="mono"><strong>{g.location_id}</strong></td>
                    <td className="mono" style={{textAlign:'right'}}>{g.sku_count}</td>
                    <td className="mono" style={{textAlign:'right', color:g.avail===0?'var(--red-ink)':'var(--ink-0)', fontWeight:500}}>{g.avail}</td>
                    <td className="mono" style={{textAlign:'right', color:'var(--blue-ink)'}}>{g.rsvd}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {mode === 'tracking' && (
            <div style={{padding:16}}>
              <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:14}}>
                <div className="inv-toggle">
                  <button data-active={trackingType==='batch'?'1':'0'} onClick={()=>setTrackingType('batch')}>Batch</button>
                  <button data-active={trackingType==='serial'?'1':'0'} onClick={()=>setTrackingType('serial')}>Serial</button>
                </div>
                <div style={{display:'flex',alignItems:'center',gap:6,padding:'0 10px',height:30,border:'1px solid var(--line-2)',borderRadius:'var(--r-2)',background:'var(--paper)',width:'min(320px, 100%)',flexShrink:1}}>
                  <Icon name="search" size={13} color="var(--ink-3)"/>
                  <input className="input" style={{border:0,background:'transparent',width:'100%',padding:0,height:28}}
                    placeholder={trackingType === 'batch' ? 'Enter batch number…' : 'Enter serial number…'}
                    value={trackingQuery}
                    onChange={e => setTrackingQuery(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && searchTracking()}
                  />
                </div>
                <button className="btn btn-sm btn-primary" onClick={searchTracking}>Search</button>
              </div>

              {trackingLoading && <SkeletonTable cols={5} rows={4} />}

              {!trackingLoading && trackingResults.length > 0 && (
                <table className="inv-tbl">
                  <thead>
                    <tr>
                      <th>SKU</th>
                      <th>Location</th>
                      <th>{trackingType === 'batch' ? 'Batch' : 'Serial'}</th>
                      <th style={{textAlign:'right'}}>Qty</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trackingResults.map((r, idx) => (
                      <tr key={idx} onClick={() => loadHistory(r.sku_id)}
                        style={{background: selectedSku === r.sku_id ? 'var(--paper-2)' : undefined}}>
                        <td className="mono"><strong>{r.sku_code ?? r.sku_id.slice(0,8)}</strong></td>
                        <td className="mono">{r.bin_code ?? r.location_id.slice(0,8)}</td>
                        <td className="mono">{r.batch_no || r.serial_no || '—'}</td>
                        <td className="mono" style={{textAlign:'right'}}>{r.quantity}</td>
                        <td><span className={`chip chip-${r.status === 'available' ? 'green' : r.status === 'reserved' ? 'blue' : 'gray'}`}>{r.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {!trackingLoading && trackingResults.length === 0 && trackingQuery && (
                <div style={{textAlign:'center',padding:24,color:'var(--ink-3)',fontSize:13}}>No results found</div>
              )}

              {selectedSku && trackingHistory.length > 0 && (
                <div style={{marginTop:16}}>
                  <h3 style={{fontSize:13,fontWeight:600,marginBottom:8,color:'var(--ink-1)'}}>Movement History</h3>
                  <table className="inv-tbl sub-tbl">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th style={{textAlign:'right'}}>Qty</th>
                        <th>From</th>
                        <th>To</th>
                        <th>Reference</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trackingHistory.map((t, idx) => (
                        <tr key={idx}>
                          <td className="mono" style={{fontSize:11}}>{t.created_at ? new Date(t.created_at).toLocaleString() : '—'}</td>
                          <td><span className="chip chip-gray">{t.txn_type}</span></td>
                          <td className="mono" style={{textAlign:'right'}}>{t.quantity}</td>
                          <td className="mono">{t.from_location ?? '—'}</td>
                          <td className="mono">{t.to_location ?? '—'}</td>
                          <td className="mono muted" style={{fontSize:11}}>{t.reference_id ? t.reference_id.slice(0,8) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {mode === 'reservations' && (
            <div>
              {reservationsLoading && <div style={{padding:16}}><SkeletonTable cols={4} rows={6} /></div>}
              {!reservationsLoading && reservations.length === 0 && (
                <div style={{textAlign:'center',padding:24,color:'var(--ink-3)',fontSize:13}}>No active reservations</div>
              )}
              {!reservationsLoading && reservations.length > 0 && (
                <table className="inv-tbl">
                  <thead>
                    <tr>
                      <th>SKU Code</th>
                      <th>Bin</th>
                      <th style={{textAlign:'right'}}>Qty Reserved</th>
                      <th>Order #</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reservations.map((r, idx) => (
                      <tr key={idx}>
                        <td className="mono"><strong>{r.sku_code ?? '—'}</strong></td>
                        <td className="mono">{r.bin_code ?? '—'}</td>
                        <td className="mono" style={{textAlign:'right',color:'var(--blue-ink)'}}>{r.quantity}</td>
                        <td>
                          {r.order_number ? (
                            <a href={`/outbound/orders/${r.order_id}`} style={{color:'var(--blue-ink)',textDecoration:'underline',cursor:'pointer',fontFamily:'var(--font-mono)',fontSize:12}}>
                              {r.order_number}
                            </a>
                          ) : '—'}
                        </td>
                        <td><span className="chip chip-blue">{r.status ?? 'reserved'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </SupervisorShell>
  );
}
