'use client';

import { useState, useEffect } from 'react';
import SupervisorShell from './Shell';
import { apiFetch } from '@/lib/api';
import { SkeletonTable } from '@/components/ui/Skeleton';

interface AuditEntry {
  id: string;
  tenant_id: string;
  txn_type: string;
  qty_delta: number;
  created_at: string;
}

interface TaskSummary {
  status: string;
  count: number;
}

interface OrderRow {
  id: string;
  status: string;
  required_date: string | null;
  created_at: string;
  shipped_at: string | null;
}

interface TaskRow {
  id: string;
  assigned_to: string | null;
  status: string;
  created_at: string;
  completed_at: string | null;
}

interface UserRow {
  id: string;
  name: string;
}

interface LocationRow {
  id: string;
  zone: string;
  label: string;
}

interface InventoryRow {
  id: string;
  location_id: string;
  available_qty: number;
  reserved_qty: number;
}

type Tab = 'audit' | 'tasks' | 'fulfillment' | 'productivity' | 'utilization';

const STATUS_COLOR: Record<string, string> = {
  created: 'gray', assigned: 'blue', in_progress: 'amber',
  completed: 'green', exception: 'red', cancelled: 'gray',
};

const TXN_COLOR: Record<string, string> = {
  receive: 'blue',
  pick: 'amber',
  putaway: 'green',
  adjust: 'gray',
  ship: 'green',
  move: 'gray',
};

function fmtDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function ReportsScreen() {
  const [tab, setTab] = useState<Tab>('audit');
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Fulfillment KPI state
  const [orders, setOrders] = useState<OrderRow[]>([]);
  // Productivity state
  const [allTasks, setAllTasks] = useState<TaskRow[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  // Utilization state
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);

  useEffect(() => {
    setLoading(true);
    if (tab === 'audit') {
      apiFetch<{ data: AuditEntry[] }>('/admin/audit-log?limit=100')
        .then(r => setAudit(r.data))
        .catch(() => {})
        .finally(() => setLoading(false));
    } else if (tab === 'tasks') {
      apiFetch<{ data: { status: string }[] }>('/tasks')
        .then(r => {
          const counts: Record<string, number> = {};
          for (const t of r.data) {
            counts[t.status] = (counts[t.status] ?? 0) + 1;
          }
          setTasks(Object.entries(counts).map(([status, count]) => ({ status, count })));
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    } else if (tab === 'fulfillment') {
      apiFetch<{ data: OrderRow[] }>('/orders')
        .then(r => setOrders(r.data))
        .catch(() => {})
        .finally(() => setLoading(false));
    } else if (tab === 'productivity') {
      Promise.all([
        apiFetch<{ data: TaskRow[] }>('/tasks'),
        apiFetch<{ data: UserRow[] }>('/users'),
      ])
        .then(([t, u]) => { setAllTasks(t.data); setUsers(u.data); })
        .catch(() => {})
        .finally(() => setLoading(false));
    } else if (tab === 'utilization') {
      Promise.all([
        apiFetch<{ data: LocationRow[] }>('/locations'),
        apiFetch<{ data: InventoryRow[] }>('/inventory'),
      ])
        .then(([l, i]) => { setLocations(l.data); setInventory(i.data); })
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [tab]);

  const totalIn = audit.filter(a => (a.qty_delta ?? 0) > 0).reduce((s, a) => s + a.qty_delta, 0);
  const totalOut = audit.filter(a => (a.qty_delta ?? 0) < 0).reduce((s, a) => s + Math.abs(a.qty_delta), 0);

  return (
    <SupervisorShell
      active="reports"
      breadcrumbs={['Cedar Falls DC', 'Reports']}
      subnav={[
        { label: 'Audit log', active: tab === 'audit', onClick: () => setTab('audit') },
        { label: 'Task summary', active: tab === 'tasks', onClick: () => setTab('tasks') },
        { label: 'Fulfillment KPIs', active: tab === 'fulfillment', onClick: () => setTab('fulfillment') },
        { label: 'Productivity', active: tab === 'productivity', onClick: () => setTab('productivity') },
        { label: 'Warehouse Utilization', active: tab === 'utilization', onClick: () => setTab('utilization') },
      ]}
    >
      <style>{`
        .rpt { padding:20px 24px 60px; max-width:1400px; }
        .rpt-wrap { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); overflow-x:auto; }
        .rpt-tab-bar { display:flex; gap:4px; margin-bottom:16px; border-bottom:1px solid var(--line); }
        .rpt-tab { padding:6px 14px; font-size:13px; color:var(--ink-2); cursor:pointer; border:none; background:none; border-bottom:2px solid transparent; margin-bottom:-1px; }
        .rpt-tab[data-active="1"] { color:var(--ink-0); font-weight:500; border-bottom-color:var(--amber); }
        .rpt-stats { display:flex; gap:12px; margin-bottom:16px; flex-wrap:wrap; }
        .rpt-stat { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); padding:14px 18px; flex:1; min-width:140px; }
        .rpt-stat .val { font-size:28px; font-weight:700; font-family:var(--font-mono); letter-spacing:-0.02em; }
        .rpt-stat .lbl { font-size:11px; color:var(--ink-3); text-transform:uppercase; letter-spacing:0.08em; margin-top:2px; }
      `}</style>
      <div className="rpt">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 16 }}>
          <h1 style={{ margin: 0, fontSize: 22, letterSpacing: '-0.015em' }}>Reports</h1>
          <span className="mono t-xs muted">{audit.length} entries</span>
        </div>

        <div className="rpt-tab-bar">
          <button className="rpt-tab" data-active={tab === 'audit' ? '1' : '0'} onClick={() => setTab('audit')}>Audit log</button>
          <button className="rpt-tab" data-active={tab === 'tasks' ? '1' : '0'} onClick={() => setTab('tasks')}>Task summary</button>
          <button className="rpt-tab" data-active={tab === 'fulfillment' ? '1' : '0'} onClick={() => setTab('fulfillment')}>Fulfillment KPIs</button>
          <button className="rpt-tab" data-active={tab === 'productivity' ? '1' : '0'} onClick={() => setTab('productivity')}>Productivity</button>
          <button className="rpt-tab" data-active={tab === 'utilization' ? '1' : '0'} onClick={() => setTab('utilization')}>Utilization</button>
        </div>

        {tab === 'audit' && !loading && (
          <div className="rpt-stats">
            <div className="rpt-stat">
              <div className="val">{audit.length}</div>
              <div className="lbl">Total transactions</div>
            </div>
            <div className="rpt-stat">
              <div className="val" style={{ color: 'var(--green-ink)' }}>+{totalIn}</div>
              <div className="lbl">Units in</div>
            </div>
            <div className="rpt-stat">
              <div className="val" style={{ color: 'var(--red-ink, #c0392b)' }}>−{totalOut}</div>
              <div className="lbl">Units out</div>
            </div>
          </div>
        )}

        {/* ── Audit tab ── */}
        {tab === 'audit' && (
          <div className="rpt-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Transaction type</th>
                  <th>Qty delta</th>
                  <th>Entry ID</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={4} style={{padding:0,border:0}}><SkeletonTable cols={4} rows={8} /></td></tr>}
                {!loading && audit.length === 0 && <tr><td colSpan={4} style={{ textAlign: 'center', padding: 24, color: 'var(--ink-3)' }}>No transactions found</td></tr>}
                {audit.map(a => (
                  <tr key={a.id}>
                    <td className="mono muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(a.created_at)}</td>
                    <td><span className={`chip chip-${TXN_COLOR[a.txn_type] ?? 'gray'}`}>{a.txn_type.toUpperCase()}</span></td>
                    <td className="mono" style={{ color: a.qty_delta >= 0 ? 'var(--green-ink)' : 'var(--red-ink, #c0392b)' }}>
                      {a.qty_delta >= 0 ? '+' : ''}{a.qty_delta}
                    </td>
                    <td className="mono muted" style={{ fontSize: 11 }}>{a.id.slice(0, 8)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Tasks tab ── */}
        {tab === 'tasks' && (
          <div className="rpt-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Count</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={3} style={{padding:0,border:0}}><SkeletonTable cols={3} rows={6} /></td></tr>}
                {!loading && tasks.length === 0 && <tr><td colSpan={3} style={{ textAlign: 'center', padding: 24, color: 'var(--ink-3)' }}>No tasks found</td></tr>}
                {tasks.map(t => {
                  const total = tasks.reduce((s, x) => s + x.count, 0);
                  const pct = total ? Math.round((t.count / total) * 100) : 0;
                  return (
                    <tr key={t.status}>
                      <td><span className={`chip chip-${STATUS_COLOR[t.status] ?? 'gray'}`}>{t.status.toUpperCase()}</span></td>
                      <td className="mono"><strong>{t.count}</strong></td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ width: 100, height: 4, background: 'var(--line)', borderRadius: 2, overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: 'var(--amber)', borderRadius: 2 }} />
                          </div>
                          <span className="mono muted" style={{ fontSize: 11 }}>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ── Fulfillment KPIs tab ── */}
        {tab === 'fulfillment' && !loading && (() => {
          const total = orders.length;
          const shipped = orders.filter(o => o.status === 'shipped').length;
          const fillRate = total ? Math.round((shipped / total) * 100) : 0;
          const shippedOrders = orders.filter(o => o.status === 'shipped' && o.shipped_at);
          const onTime = shippedOrders.filter(o =>
            o.required_date && o.shipped_at && new Date(o.shipped_at) <= new Date(o.required_date)
          ).length;
          const onTimeRate = shippedOrders.length ? Math.round((onTime / shippedOrders.length) * 100) : 0;
          const cycleTimes = shippedOrders
            .filter(o => o.shipped_at)
            .map(o => (new Date(o.shipped_at!).getTime() - new Date(o.created_at).getTime()) / (1000 * 60 * 60 * 24));
          const avgCycle = cycleTimes.length ? (cycleTimes.reduce((a, b) => a + b, 0) / cycleTimes.length).toFixed(1) : '\u2014';
          return (
            <div className="rpt-stats" style={{marginBottom:0}}>
              <div className="rpt-stat" style={{flex:'1 1 260px'}}>
                <div className="val" style={{color:'var(--green-ink)'}}>{fillRate}%</div>
                <div className="lbl">Order fill rate</div>
                <div style={{fontSize:11,color:'var(--ink-3)',marginTop:4}}>{shipped} shipped of {total} orders</div>
              </div>
              <div className="rpt-stat" style={{flex:'1 1 260px'}}>
                <div className="val" style={{color: onTimeRate >= 90 ? 'var(--green-ink)' : 'var(--amber)'}}>{onTimeRate}%</div>
                <div className="lbl">On-time shipment rate</div>
                <div style={{fontSize:11,color:'var(--ink-3)',marginTop:4}}>{onTime} on-time of {shippedOrders.length} shipped</div>
              </div>
              <div className="rpt-stat" style={{flex:'1 1 260px'}}>
                <div className="val">{avgCycle}</div>
                <div className="lbl">Avg cycle time (days)</div>
                <div style={{fontSize:11,color:'var(--ink-3)',marginTop:4}}>Order creation to shipment</div>
              </div>
            </div>
          );
        })()}
        {tab === 'fulfillment' && loading && (
          <div className="rpt-wrap" style={{padding:24}}><SkeletonTable cols={3} rows={1} /></div>
        )}

        {/* ── Productivity tab ── */}
        {tab === 'productivity' && !loading && (() => {
          const userMap = new Map(users.map(u => [u.id, u.name]));
          const byUser = new Map<string, { completed: number; exceptions: number; totalHours: number; pickCount: number }>();
          for (const t of allTasks) {
            const uid = t.assigned_to ?? 'unassigned';
            if (!byUser.has(uid)) byUser.set(uid, { completed: 0, exceptions: 0, totalHours: 0, pickCount: 0 });
            const entry = byUser.get(uid)!;
            if (t.status === 'completed') {
              entry.completed++;
              if (t.completed_at && t.created_at) {
                const hrs = (new Date(t.completed_at).getTime() - new Date(t.created_at).getTime()) / (1000 * 60 * 60);
                if (hrs > 0) { entry.totalHours += hrs; entry.pickCount++; }
              }
            }
            if (t.status === 'exception') entry.exceptions++;
          }
          const rows = Array.from(byUser.entries()).map(([uid, d]) => ({
            name: userMap.get(uid) ?? uid.slice(0, 8),
            completed: d.completed,
            picksPerHr: d.pickCount > 0 ? (d.pickCount / d.totalHours).toFixed(1) : '\u2014',
            exceptions: d.exceptions,
            rate: (d.completed + d.exceptions) > 0 ? Math.round((d.completed / (d.completed + d.exceptions)) * 100) : 100,
          }));
          const totCompleted = rows.reduce((s, r) => s + r.completed, 0);
          const totExceptions = rows.reduce((s, r) => s + r.exceptions, 0);
          return (
            <div className="rpt-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Tasks completed</th>
                    <th>Picks / hr</th>
                    <th>Exceptions</th>
                    <th>Completion rate</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={5} style={{textAlign:'center',padding:24,color:'var(--ink-3)'}}>No task data</td></tr>}
                  {rows.map(r => (
                    <tr key={r.name}>
                      <td style={{fontWeight:500}}>{r.name}</td>
                      <td className="mono">{r.completed}</td>
                      <td className="mono">{r.picksPerHr}</td>
                      <td className="mono" style={{color: r.exceptions > 0 ? 'var(--red-ink, #c0392b)' : undefined}}>{r.exceptions}</td>
                      <td>
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <div style={{width:80,height:4,background:'var(--line)',borderRadius:2,overflow:'hidden'}}>
                            <div style={{width:`${r.rate}%`,height:'100%',background: r.rate >= 90 ? 'var(--green,#27ae60)' : 'var(--amber)',borderRadius:2}}/>
                          </div>
                          <span className="mono muted" style={{fontSize:11}}>{r.rate}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {rows.length > 0 && (
                    <tr style={{fontWeight:600,borderTop:'2px solid var(--line)'}}>
                      <td>Totals</td>
                      <td className="mono">{totCompleted}</td>
                      <td className="mono">{'\u2014'}</td>
                      <td className="mono" style={{color: totExceptions > 0 ? 'var(--red-ink, #c0392b)' : undefined}}>{totExceptions}</td>
                      <td className="mono">{(totCompleted + totExceptions) > 0 ? Math.round((totCompleted / (totCompleted + totExceptions)) * 100) : 100}%</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          );
        })()}
        {tab === 'productivity' && loading && (
          <div className="rpt-wrap" style={{padding:0}}><SkeletonTable cols={5} rows={6} /></div>
        )}

        {/* ── Warehouse Utilization tab ── */}
        {tab === 'utilization' && !loading && (() => {
          const locByZone = new Map<string, LocationRow[]>();
          for (const loc of locations) {
            const z = loc.zone || 'DEFAULT';
            if (!locByZone.has(z)) locByZone.set(z, []);
            locByZone.get(z)!.push(loc);
          }
          const invByLoc = new Map<string, InventoryRow[]>();
          for (const inv of inventory) {
            if (!invByLoc.has(inv.location_id)) invByLoc.set(inv.location_id, []);
            invByLoc.get(inv.location_id)!.push(inv);
          }
          const zones = Array.from(locByZone.entries()).map(([zone, locs]) => {
            const totalBins = locs.length;
            let occupiedBins = 0, availQty = 0, reservedQty = 0;
            for (const loc of locs) {
              const items = invByLoc.get(loc.id) ?? [];
              const locAvail = items.reduce((s, i) => s + (i.available_qty ?? 0), 0);
              const locRes = items.reduce((s, i) => s + (i.reserved_qty ?? 0), 0);
              if (locAvail + locRes > 0) occupiedBins++;
              availQty += locAvail;
              reservedQty += locRes;
            }
            const occupancy = totalBins ? Math.round((occupiedBins / totalBins) * 100) : 0;
            return { zone, totalBins, occupiedBins, occupancy, availQty, reservedQty };
          });
          return (
            <div className="rpt-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Zone</th>
                    <th>Total bins</th>
                    <th>Occupied</th>
                    <th>Occupancy</th>
                    <th>Available qty</th>
                    <th>Reserved qty</th>
                  </tr>
                </thead>
                <tbody>
                  {zones.length === 0 && <tr><td colSpan={6} style={{textAlign:'center',padding:24,color:'var(--ink-3)'}}>No location data</td></tr>}
                  {zones.map(z => (
                    <tr key={z.zone} style={z.occupancy > 80 ? {background: z.occupancy > 95 ? 'rgba(192,57,43,0.08)' : 'rgba(243,156,18,0.08)'} : undefined}>
                      <td style={{fontWeight:500}}>{z.zone}</td>
                      <td className="mono">{z.totalBins}</td>
                      <td className="mono">{z.occupiedBins}</td>
                      <td>
                        <div style={{display:'flex',alignItems:'center',gap:8}}>
                          <div style={{width:100,height:6,background:'var(--line)',borderRadius:3,overflow:'hidden'}}>
                            <div style={{
                              width:`${z.occupancy}%`,height:'100%',borderRadius:3,
                              background: z.occupancy > 95 ? 'var(--red-ink, #c0392b)' : z.occupancy > 80 ? 'var(--amber)' : 'var(--green, #27ae60)',
                            }}/>
                          </div>
                          <span className="mono" style={{fontSize:11,fontWeight:600,
                            color: z.occupancy > 95 ? 'var(--red-ink, #c0392b)' : z.occupancy > 80 ? 'var(--amber)' : 'var(--ink-2)'}}>
                            {z.occupancy}%
                          </span>
                        </div>
                      </td>
                      <td className="mono">{z.availQty.toLocaleString()}</td>
                      <td className="mono">{z.reservedQty.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })()}
        {tab === 'utilization' && loading && (
          <div className="rpt-wrap" style={{padding:0}}><SkeletonTable cols={6} rows={5} /></div>
        )}
      </div>
    </SupervisorShell>
  );
}
