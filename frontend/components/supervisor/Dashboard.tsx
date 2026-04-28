'use client';

import React, { useEffect, useState } from 'react';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { SkeletonDashboard } from '@/components/ui/Skeleton';
import { useApp } from '@/lib/AppContext';

interface TaskCounts {
  open: number;
  inProgress: number;
  completed: number;
  exceptions: number;
  byType: Record<string, { open: number; assigned: number; progress: number }>;
  byZone: Record<string, { taskCount: number }>;
  exceptionTasks: Array<{ id: string; task_type: string; zone: string; created_at: string }>;
}

interface InventoryItem {
  sku_id: string;
  sku_code?: string | null;
  location_id: string;
  bin_code?: string | null;
  available_qty: number;
  description?: string;
}

interface AuditEntry {
  id: string;
  txn_type: string;
  created_at: string;
}

function useLiveCounts(): { counts: TaskCounts; error: string | null; loading: boolean } {
  const [counts, setCounts] = useState<TaskCounts>({
    open: 0, inProgress: 0, completed: 0, exceptions: 0,
    byType: {}, byZone: {}, exceptionTasks: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    apiFetch<{ data: Array<{ id: string; status: string; task_type: string; zone: string; created_at: string }> }>('/tasks')
      .then(r => {
        const data = r.data;
        const byType: Record<string, { open: number; assigned: number; progress: number }> = {};
        const byZone: Record<string, { taskCount: number }> = {};
        for (const t of data) {
          // byType
          if (!byType[t.task_type]) byType[t.task_type] = { open: 0, assigned: 0, progress: 0 };
          if (t.status === 'created') byType[t.task_type].open++;
          else if (t.status === 'assigned') byType[t.task_type].assigned++;
          else if (t.status === 'in_progress') byType[t.task_type].progress++;
          // byZone
          if (t.zone) {
            if (!byZone[t.zone]) byZone[t.zone] = { taskCount: 0 };
            byZone[t.zone].taskCount++;
          }
        }
        setCounts({
          open: data.filter(t => t.status === 'created' || t.status === 'assigned').length,
          inProgress: data.filter(t => t.status === 'in_progress').length,
          completed: data.filter(t => t.status === 'completed').length,
          exceptions: data.filter(t => t.status === 'exception').length,
          byType,
          byZone,
          exceptionTasks: data.filter(t => t.status === 'exception'),
        });
      })
      .catch((err) => { console.error(err); setError('Failed to load data'); })
      .finally(() => setLoading(false));
  }, []);
  return { counts, error, loading };
}

function useInventoryAlerts() {
  const [alerts, setAlerts] = useState<InventoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    apiFetch<{ data: InventoryItem[] }>('/inventory')
      .then(r => {
        const items = r.data.filter(i => i.available_qty === 0 || i.available_qty < 10);
        setAlerts(items);
      })
      .catch((err) => { console.error(err); setError('Failed to load data'); });
  }, []);
  return { alerts, error };
}

function useAuditLog(isAdmin: boolean) {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [accessDenied, setAccessDenied] = useState(!isAdmin);
  useEffect(() => {
    if (!isAdmin) {
      setAccessDenied(true);
      return;
    }
    apiFetch<{ data: AuditEntry[] }>('/admin/audit-log?limit=10')
      .then(r => setEntries(r.data))
      .catch(() => {
        setAccessDenied(true);
      });
  }, [isAdmin]);
  return { entries, accessDenied };
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function formatTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  } catch {
    return '—';
  }
}

function timeAgo(isoString: string): string {
  try {
    const diff = Math.floor((Date.now() - new Date(isoString).getTime()) / 1000);
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    return `${Math.floor(diff / 3600)}h ago`;
  } catch {
    return '—';
  }
}

const DashMetric = ({ label, value, sub, trend, tone }: { label: string; value: string; sub: string; trend?: string; tone?: string }) => (
  <div className="m-card">
    <div className="m-label mono">{label}</div>
    <div className="m-value">{value}</div>
    <div className="m-sub">
      {trend && <span className={`m-trend t-${tone || 'g'}`}>{trend}</span>}
      <span className="muted">{sub}</span>
    </div>
  </div>
);

const TaskTypeRow = ({ type, label, open, assigned, progress, max }: { type: string; label: string; open: number; assigned: number; progress: number; max: number }) => (
  <div className="tt-row">
    <div className={`tt tt-${type}`}>{label}</div>
    <div className="tt-bar">
      <div className="tt-seg tt-prog" style={{width: `${(progress/max)*100}%`}} />
      <div className="tt-seg tt-ass"  style={{width: `${(assigned/max)*100}%`}} />
      <div className="tt-seg tt-open" style={{width: `${(open/max)*100}%`}} />
    </div>
    <div className="tt-num mono">
      <span className="strong">{open + assigned + progress}</span>
      <span className="muted"> / {max}</span>
    </div>
  </div>
);

const ZoneCard = ({ code, name, fill, barPct, activity, workers, alerts }: { code: string; name: string; fill: number; barPct: number; activity: string; workers: number; alerts: number }) => (
  <div className="zone-card">
    <div className="zone-hd">
      <div>
        <div className="mono t-xs muted">ZONE</div>
        <div className="zone-code mono">{code}</div>
      </div>
      <div className="zone-name t-sm secondary">{name}</div>
    </div>
    <div className="zone-fill">
      <svg viewBox="0 0 100 40" width="100%" height="40">
        <defs>
          <pattern id={`hatch-${code}`} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="4" stroke="currentColor" strokeWidth="1.2" opacity="0.3"/>
          </pattern>
        </defs>
        <rect x="0" y="0" width="100" height="40" fill="var(--paper-2)" />
        <rect x="0" y="0" width={barPct} height="40" fill={`url(#hatch-${code})`} color={barPct > 85 ? 'var(--red)' : barPct > 70 ? 'var(--amber)' : 'var(--ink-2)'} />
        <rect x="0" y="0" width={barPct} height="40" fill={barPct > 85 ? 'var(--red)' : barPct > 70 ? 'var(--amber)' : 'var(--ink-2)'} opacity="0.08"/>
        <line x1={barPct} y1="0" x2={barPct} y2="40" stroke={barPct > 85 ? 'var(--red)' : barPct > 70 ? 'var(--amber)' : 'var(--ink-1)'} strokeWidth="1.5"/>
      </svg>
      <div className="zone-fill-label mono">
        <span className="strong">{fill}</span>
        <span className="muted"> tasks</span>
      </div>
    </div>
    <div className="zone-meta">
      <div><span className="muted mono t-xs">ACTV</span> <span className="mono strong">{activity}</span></div>
      <div><span className="muted mono t-xs">WRKR</span> <span className="mono strong">{workers}</span></div>
      <div><span className="muted mono t-xs">ALRT</span> <span className={`mono strong ${alerts > 0 ? 'alert-n' : ''}`}>{alerts}</span></div>
    </div>
  </div>
);

const AlertRow = ({ kind, sku, desc, loc, value, threshold }: { kind: string; sku: string; desc: string; loc: string; value: string; threshold: string }) => {
  const tone = kind === 'low' ? 'amber' : kind === 'dead' ? 'gray' : kind === 'expiry' ? 'red' : 'violet';
  const label = kind === 'low' ? 'LOW STOCK' : kind === 'dead' ? 'DEAD STOCK' : kind === 'expiry' ? 'NEAR EXPIRY' : 'OUT OF STOCK';
  return (
    <div className="alert-row">
      <span className={`chip chip-${tone}`}><span className="dot"/>{label}</span>
      <div className="a-sku">
        <div className="mono t-sm strong">{sku}</div>
        <div className="t-xs muted">{desc}</div>
      </div>
      <div className="a-loc mono t-xs muted">{loc}</div>
      <div className="a-val">
        <div className="mono t-sm strong">{value}</div>
        <div className="mono t-xs muted">vs {threshold}</div>
      </div>
      <button className="btn btn-sm" onClick={() => { window.location.href = '/inventory'; }}>Resolve</button>
    </div>
  );
};

const ApprovalRow = ({ type, task, worker, detail, time, taskId }: { type: string; task: string; worker: string; detail: string; time: string; taskId?: string }) => (
  <div className="appr-row">
    <div className="appr-icon">
      <Icon name={type === 'short_pick' ? 'alert' : type === 'damaged' ? 'x' : 'scan'} size={14} color="var(--red-ink)"/>
    </div>
    <div style={{flex:1, minWidth:0}}>
      <div className="t-sm">
        <span className="strong">{type === 'short_pick' ? 'Short pick' : type === 'damaged' ? 'Damaged goods' : 'Wrong item'}</span>
        <span className="muted"> · {worker}</span>
      </div>
      <div className="t-xs muted">{detail}</div>
    </div>
    <div className="mono t-xs muted" style={{whiteSpace:'nowrap'}}>{time}</div>
    <div style={{display:'flex',gap:6}}>
      <button className="btn btn-sm" onClick={() => { if (taskId) window.location.href = `/tasks/${taskId}`; }}>Review</button>
      <button className="btn btn-sm btn-primary" onClick={async () => {
        if (taskId) {
          await apiFetch(`/tasks/${taskId}/resolve-exception`, { method: 'POST' });
          window.location.reload();
        }
      }}>Approve</button>
    </div>
  </div>
);

const ActivityLine = ({ time, actor, tone, title, target }: { time: string; actor: string; icon?: string; tone: string; title: string; target: string }) => (
  <div className="act-line">
    <div className="act-time mono t-xs muted">{time}</div>
    <div className={`act-dot t-${tone}`}></div>
    <div className="act-body t-sm">
      <span className="muted">{actor}</span>
      <span className="strong"> {title} </span>
      <span className="mono">{target}</span>
    </div>
  </div>
);

interface OrderPipelineCounts {
  new: number;
  allocated: number;
  picking: number;
  packed: number;
  shipped: number;
}

function useOrderPipeline() {
  const [pipeline, setPipeline] = useState<OrderPipelineCounts>({ new: 0, allocated: 0, picking: 0, packed: 0, shipped: 0 });
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([
      apiFetch<{data:any[]}>('/orders').catch(() => ({ data: [] })),
      apiFetch<{data:any[]}>('/shipments').catch(() => ({ data: [] })),
    ]).then(([ordRes, shipRes]) => {
      const counts: OrderPipelineCounts = { new: 0, allocated: 0, picking: 0, packed: 0, shipped: 0 };
      for (const o of ordRes.data) {
        const s = (o.status || '').toLowerCase();
        if (s in counts) counts[s as keyof OrderPipelineCounts]++;
      }
      // If shipments > order shipped count, use shipment count
      if (shipRes.data.length > counts.shipped) counts.shipped = shipRes.data.length;
      setPipeline(counts);
    }).finally(() => setLoading(false));
  }, []);
  return { pipeline, loading };
}

export default function SupervisorDashboard() {
  const { user } = useApp();
  const isAdmin = user?.role === 'admin';
  const { counts, error: countsError, loading: countsLoading } = useLiveCounts();
  const { alerts: inventoryAlerts, error: inventoryError } = useInventoryAlerts();
  const { entries: auditEntries, accessDenied: auditDenied } = useAuditLog(isAdmin || user?.role === 'supervisor');
  const { pipeline } = useOrderPipeline();
  const now = useClock();
  const dashLoading = countsLoading;
  const [dashZoneFilter, setDashZoneFilter] = useState<string>('');

  const todayLabel = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const dayName = now.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  const timeLabel = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
  const monthDay = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase().replace(' ', ' ');
  const headerDatetime = `${dayName} · ${monthDay} · ${timeLabel} · SHIFT —`;

  // Task type rows: merge real data with display labels
  const taskTypeConfig: Array<{ key: string; type: string; label: string }> = [
    { key: 'pick',    type: 'pick',    label: 'PICK' },
    { key: 'putaway', type: 'putaway', label: 'PUTAWAY' },
    { key: 'pack',    type: 'pack',    label: 'PACK' },
    { key: 'ship',    type: 'ship',    label: 'SHIP' },
    { key: 'count',   type: 'count',   label: 'COUNT' },
    { key: 'adjust',  type: 'adjust',  label: 'ADJUST' },
    { key: 'move',    type: 'move',    label: 'MOVE' },
    { key: 'inspect', type: 'inspect', label: 'RMA·INSP' },
  ];

  // Zone rows derived from task data
  const zoneEntries = Object.entries(counts.byZone).sort(([a], [b]) => a.localeCompare(b));
  const filteredZoneEntries = dashZoneFilter ? zoneEntries.filter(([z]) => z === dashZoneFilter) : zoneEntries;

  return (
    <SupervisorShell
      active="dashboard"
      breadcrumbs={['Cedar Falls DC', 'Dashboard']}
      headerRight={<>
        <button className="btn btn-sm"><Icon name="clock" size={12}/> Today · {todayLabel}</button>
      </>}
    >
      <style>{`
        .dash { padding: 20px 24px 60px; display: grid; gap: 16px; max-width: 1440px; }
        .dash .kpi-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
        .dash .m-card {
          padding: 14px 16px; background: var(--surface);
          border: 1px solid var(--line); border-radius: var(--r-3);
          display: flex; flex-direction: column; gap: 6px;
        }
        .dash .m-label { font-size: 11px; color: var(--ink-3); letter-spacing: 0.1em; text-transform: uppercase; }
        .dash .m-value { font-family: var(--font-mono); font-size: 28px; letter-spacing: -0.02em; color: var(--ink-0); line-height: 1; margin-top: 4px; }
        .dash .m-sub { display: flex; gap: 8px; align-items: center; font-size: 11px; flex-wrap: wrap; }
        .dash .m-trend { font-family: var(--font-mono); font-weight: 500; }
        .dash .m-trend.t-g { color: var(--green-ink); }
        .dash .m-trend.t-r { color: var(--red-ink); }
        .dash .m-trend.t-a { color: var(--amber-ink); }

        .dash .grid-2 { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; }
        @media (max-width: 1100px) { .dash .grid-2 { grid-template-columns: 1fr; } }
        .dash .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
        .dash .panel {
          background: var(--surface);
          border: 1px solid var(--line);
          border-radius: var(--r-3);
          overflow: hidden;
        }
        .dash .panel-hd {
          padding: 12px 14px 10px;
          display: flex; align-items: center; gap: 8px;
          border-bottom: 1px solid var(--line);
        }
        .dash .panel-hd h3 { margin: 0; font-size: 13px; font-weight: 600; letter-spacing: -0.005em; }
        .dash .panel-hd .hint { margin-left: auto; font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); }
        .dash .panel-body { padding: 12px 14px; }

        /* Task-type table */
        .tt-row {
          display: grid; grid-template-columns: 110px 1fr 90px;
          align-items: center; gap: 14px;
          padding: 8px 0;
          border-top: 1px solid var(--line);
        }
        .tt-row:first-child { border-top: 0; }
        .tt-bar { height: 8px; background: var(--paper-2); border-radius: 2px; display: flex; overflow: hidden; }
        .tt-bar .tt-seg { height: 100%; }
        .tt-bar .tt-prog { background: var(--ink-1); }
        .tt-bar .tt-ass  { background: var(--ink-3); }
        .tt-bar .tt-open { background: var(--amber); opacity: 0.9; }
        .tt-num { font-size: 12px; text-align: right; }

        /* Zones */
        .dash .zones { display: grid; grid-template-columns: repeat(auto-fill, minmax(155px, 1fr)); gap: 12px; padding: 14px; }
        .zone-card {
          border: 1px solid var(--line); border-radius: var(--r-2);
          padding: 10px 12px; background: var(--paper);
        }
        .zone-hd { display: flex; justify-content: space-between; align-items: baseline; }
        .zone-code { font-size: 18px; font-weight: 700; color: var(--ink-0); letter-spacing: -0.01em; }
        .zone-name { font-size: 11px; }
        .zone-fill { margin: 8px 0 6px; position: relative; }
        .zone-fill-label { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 11px; color: var(--ink-0); gap: 2px; }
        .zone-meta { display: flex; justify-content: space-between; padding-top: 8px; border-top: 1px dashed var(--line-2); gap: 8px; }
        .zone-meta > div { display: flex; flex-direction: column; gap: 2px; align-items: center; font-size: 10px; }
        .alert-n { color: var(--red-ink); }

        /* Alerts */
        .alert-row {
          display: grid;
          grid-template-columns: 110px 1fr 90px 80px 84px;
          align-items: center;
          gap: 12px;
          padding: 10px 14px;
          border-top: 1px solid var(--line);
          min-width: 0;
        }
        .alert-row:first-child { border-top: 0; }
        .alert-row .a-val { text-align: right; }
        .alert-row > * { min-width: 0; }

        /* Approvals */
        .appr-row {
          display: flex; gap: 12px; align-items: center;
          padding: 10px 14px;
          border-top: 1px solid var(--line);
        }
        .appr-row:first-child { border-top: 0; }
        .appr-icon {
          width: 28px; height: 28px; border-radius: 4px;
          background: var(--red-bg); display: grid; place-items: center;
          flex-shrink: 0;
        }

        /* Activity */
        .act-stream { padding: 4px 0; }
        .act-line { display: grid; grid-template-columns: 56px 12px 1fr; gap: 8px; padding: 6px 14px; align-items: center; }
        .act-time { text-align: right; }
        .act-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ink-3); margin: 0 auto; }
        .act-dot.t-g { background: var(--green); }
        .act-dot.t-a { background: var(--amber); }
        .act-dot.t-r { background: var(--red); }
        .act-dot.t-b { background: var(--blue); }
        .act-body { font-size: 12px; }

        /* Shipment strip */
        .ship-strip { display: grid; grid-template-columns: repeat(24, 1fr); gap: 2px; padding: 12px 14px; }
        .ship-strip i {
          display: block; height: 40px;
          background: var(--paper-2); border-radius: 2px;
          position: relative;
        }
        .ship-strip i[data-v="h"] { background: var(--ink-1); }
        .ship-strip i[data-v="m"] { background: var(--ink-3); }
        .ship-strip i[data-v="l"] { background: var(--line-2); }
        .ship-strip i[data-v="now"] { background: var(--amber); }

        .ship-labels { display: flex; justify-content: space-between; padding: 0 14px 10px; font-family: var(--font-mono); font-size: 10px; color: var(--ink-3); letter-spacing: 0.04em; }
      `}</style>

      {countsError && <div className="text-red-500 p-4">{countsError}</div>}
      {inventoryError && <div className="text-red-500 p-4">{inventoryError}</div>}
      {dashLoading && !countsError && <SkeletonDashboard />}
      {!dashLoading && <div className="dash">
        <div style={{display:'flex',alignItems:'baseline',gap:12}}>
          <h1 style={{margin:0,fontSize:22,letterSpacing:'-0.015em'}}>Shift overview</h1>
          <div className="mono t-xs muted">{headerDatetime}</div>
          <div style={{marginLeft:'auto',display:'flex',gap:8}}>
            <select className="input" style={{height:28,fontSize:12,padding:'0 8px'}} value={dashZoneFilter}
              onChange={e => setDashZoneFilter(e.target.value)}>
              <option value="">All zones</option>
              {zoneEntries.map(([z]) => <option key={z} value={z}>{z}</option>)}
            </select>
            <button className="btn btn-sm" onClick={() => {
              const header = 'Metric,Value';
              const csvRows = [
                ['Open tasks', counts.open],
                ['In progress', counts.inProgress],
                ['Completed', counts.completed],
                ['Exceptions', counts.exceptions],
                ...Object.entries(counts.byType).map(([type, d]) => [`${type} (open/assigned/progress)`, `${d.open}/${d.assigned}/${d.progress}`]),
                ...zoneEntries.map(([zone, d]) => [`Zone ${zone} tasks`, d.taskCount]),
              ].map(([k, v]) => `"${String(k).replace(/"/g,'""')}","${String(v).replace(/"/g,'""')}"`);
              const blob = new Blob([[header, ...csvRows].join('\n')], {type:'text/csv'});
              const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
              a.download = `shift-export-${new Date().toISOString().slice(0,16)}.csv`; a.click();
            }}><Icon name="external" size={12}/> Export shift</button>
          </div>
        </div>

        <div className="kpi-row">
          <DashMetric label="Open tasks"      value={String(counts.open)}       sub="created + assigned"   trend={counts.open > 0 ? `+${counts.open}` : '0'} tone="a"/>
          <DashMetric label="Tasks completed" value={String(counts.completed)}   sub="this session"         trend="" tone="g"/>
          <DashMetric label="In progress"     value={String(counts.inProgress)}  sub="being worked"         trend="" tone="g"/>
          <DashMetric label="Receipts recorded" value="—" sub="" trend="" tone="g"/>
          <DashMetric label="Exceptions open" value={String(counts.exceptions)}  sub="awaiting approval" trend={counts.exceptions > 0 ? 'needs action' : 'clear'} tone={counts.exceptions > 0 ? 'r' : 'g'}/>
        </div>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-hd">
              <h3>Open tasks</h3>
              <span className="t-xs muted">queued + assigned + in progress</span>
              <span className="hint">live</span>
            </div>
            <div className="panel-body" style={{paddingTop:4}}>
              <div style={{display:'flex',gap:14,padding:'4px 0 10px',fontSize:11,color:'var(--ink-3)'}}>
                <span><span style={{display:'inline-block',width:8,height:8,background:'var(--amber)',borderRadius:1,marginRight:4,verticalAlign:'middle'}}/>Open</span>
                <span><span style={{display:'inline-block',width:8,height:8,background:'var(--ink-3)',borderRadius:1,marginRight:4,verticalAlign:'middle'}}/>Assigned</span>
                <span><span style={{display:'inline-block',width:8,height:8,background:'var(--ink-1)',borderRadius:1,marginRight:4,verticalAlign:'middle'}}/>In progress</span>
              </div>
              {taskTypeConfig.map(({ key, type, label }) => {
                const d = counts.byType[key] || { open: 0, assigned: 0, progress: 0 };
                const total = d.open + d.assigned + d.progress;
                const max = Math.max(total, 1);
                return (
                  <TaskTypeRow key={key} type={type} label={label}
                    open={d.open} assigned={d.assigned} progress={d.progress} max={max}/>
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="panel-hd">
              <h3>Zone utilization</h3>
              <span className="hint">{zoneEntries.length} of {zoneEntries.length} zones</span>
            </div>
            <div className="zones">
              {filteredZoneEntries.length > 0 ? filteredZoneEntries.map(([zone, data]) => {
                const maxTasks = Math.max(...zoneEntries.map(([, d]) => d.taskCount), 1);
                const fill = data.taskCount;
                const barPct = Math.min(Math.round((fill / maxTasks) * 100), 100);
                const activity = fill > 10 ? 'HIGH' : fill > 4 ? 'MED' : 'LOW';
                return (
                  <ZoneCard key={zone} code={zone} name={`Zone ${zone}`}
                    fill={fill} barPct={barPct} activity={activity} workers={0} alerts={0}/>
                );
              }) : (
                <div style={{gridColumn:'1/-1',padding:'12px 0',textAlign:'center',fontSize:12,color:'var(--ink-3)'}}>No zone data</div>
              )}
            </div>
            <div className="panel-hd" style={{borderTop:'1px solid var(--line)',borderBottom:0}}>
              <h3 style={{fontSize:12}}>Order pipeline</h3>
              <span className="hint">{pipeline.new + pipeline.allocated + pipeline.picking + pipeline.packed + pipeline.shipped} total</span>
            </div>
            <div style={{padding:'12px 14px 10px'}}>
              {(() => {
                const stages = [
                  { key: 'new', label: 'New', count: pipeline.new, color: 'var(--ink-3)' },
                  { key: 'allocated', label: 'Allocated', count: pipeline.allocated, color: 'var(--blue)' },
                  { key: 'picking', label: 'Picking', count: pipeline.picking, color: 'var(--amber)' },
                  { key: 'packed', label: 'Packed', count: pipeline.packed, color: 'var(--ink-1)' },
                  { key: 'shipped', label: 'Shipped', count: pipeline.shipped, color: 'var(--green)' },
                ];
                const total = stages.reduce((s, st) => s + st.count, 0) || 1;
                return (
                  <div>
                    <div style={{display:'flex',height:24,borderRadius:4,overflow:'hidden',background:'var(--paper-2)',marginBottom:10}}>
                      {stages.map(st => st.count > 0 ? (
                        <div key={st.key} style={{width:`${(st.count/total)*100}%`,background:st.color,minWidth:2}} title={`${st.label}: ${st.count}`}/>
                      ) : null)}
                    </div>
                    <div style={{display:'flex',justifyContent:'space-between',gap:4}}>
                      {stages.map(st => (
                        <div key={st.key} style={{textAlign:'center',flex:1}}>
                          <div className="mono" style={{fontSize:16,fontWeight:700,color:'var(--ink-0)'}}>{st.count}</div>
                          <div className="mono" style={{fontSize:9,letterSpacing:'0.06em',color:'var(--ink-3)',textTransform:'uppercase'}}>{st.label}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </section>
        </div>

        <div className="grid-2">
          <section className="panel">
            <div className="panel-hd">
              <h3>Inventory alerts</h3>
              <span className="t-xs muted">{inventoryAlerts.length} items · grouped by severity</span>
              <a href="/inventory" style={{marginLeft:'auto',fontSize:12,color:'var(--ink-2)'}}>View all →</a>
            </div>
            <div>
              {inventoryAlerts.length === 0 ? (
                <div style={{padding:'12px 14px',fontSize:12,color:'var(--ink-3)'}}>No inventory alerts</div>
              ) : inventoryAlerts.map(item => {
                const kind = item.available_qty === 0 ? 'oos' : 'low';
                return (
                  <AlertRow
                    key={`${item.sku_id}-${item.location_id}`}
                    kind={kind}
                    sku={item.sku_code ?? item.sku_id.slice(0, 12)}
                    desc={item.description || '—'}
                    loc={item.bin_code ?? item.location_id.slice(0, 8)}
                    value={String(item.available_qty)}
                    threshold="10"
                  />
                );
              })}
            </div>
          </section>

          <section className="panel">
            <div className="panel-hd">
              <h3>Pending approvals</h3>
              <span className="chip chip-red" style={{marginLeft:8}}><span className="dot"/>{counts.exceptions}</span>
              <a href="/exceptions" style={{marginLeft:'auto',fontSize:12,color:'var(--ink-2)'}}>Exception queue →</a>
            </div>
            <div>
              {counts.exceptionTasks.length === 0 ? (
                <div style={{padding:'12px 14px',fontSize:12,color:'var(--ink-3)'}}>No pending approvals</div>
              ) : counts.exceptionTasks.map(task => (
                <ApprovalRow
                  key={task.id}
                  type={task.task_type}
                  task={task.id.slice(0, 8)}
                  worker="—"
                  detail={`${task.task_type} · Zone ${task.zone}`}
                  time={timeAgo(task.created_at)}
                  taskId={task.id}
                />
              ))}
            </div>
          </section>
        </div>

        <section className="panel">
          <div className="panel-hd">
            <h3>Live activity</h3>
            <span className="t-xs muted">Task + ledger events from all zones</span>
            <span className="hint">Newest first</span>
          </div>
          <div className="act-stream">
            {auditDenied ? (
              <div style={{padding:'12px 14px',fontSize:12,color:'var(--ink-3)'}}>Sign in as admin or supervisor to view activity</div>
            ) : auditEntries.length === 0 ? (
              <div style={{padding:'12px 14px',fontSize:12,color:'var(--ink-3)'}}>No recent activity</div>
            ) : auditEntries.map(entry => (
              <ActivityLine
                key={entry.id}
                time={formatTime(entry.created_at)}
                actor="system"
                tone="b"
                title={entry.txn_type}
                target={entry.id.slice(0, 8)}
              />
            ))}
          </div>
        </section>
      </div>}
    </SupervisorShell>
  );
}
