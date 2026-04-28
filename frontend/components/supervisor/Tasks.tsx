'use client';

import { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { SkeletonTable } from '@/components/ui/Skeleton';
import { useApp } from '@/lib/AppContext';

interface TaskRow {
  id: string;
  task_type: string;
  status: string;
  zone: string | null;
  sku_id: string | null;
  sku_code?: string | null;
  from_location_id: string | null;
  from_bin_code?: string | null;
  to_location_id: string | null;
  to_bin_code?: string | null;
  quantity: number | null;
  priority: number;
  assigned_to?: string | null;
  created_at?: string | null;
}

function priLabel(p: number): string {
  if (p >= 4) return 'URG';
  if (p >= 3) return 'HIGH';
  if (p >= 2) return 'MED';
  return 'LOW';
}

function short(id: string | null): string {
  return id ? id.slice(0, 8) + '…' : '—';
}

function statusChip(s: string) {
  const map: Record<string, [string, string]> = {
    created:     ['gray',   'CREATED'],
    assigned:    ['blue',   'ASSIGNED'],
    in_progress: ['amber',  'IN PROGRESS'],
    completed:   ['green',  'COMPLETED'],
    exception:   ['red',    'EXCEPTION'],
  };
  const [tone, label] = map[s] ?? ['gray', s];
  return <span className={`chip chip-${tone}`}><span className="dot"/>{label}</span>;
}

function priChip(p: string) {
  const map: Record<string, [string, string]> = { URG:['red','URG'], HIGH:['amber','HIGH'], MED:['gray','MED'], LOW:['gray','LOW'] };
  const [tone, label] = map[p] ?? ['gray', p];
  return <span className={`chip chip-${tone}`} style={{background:'transparent',border:`1px solid var(--${tone==='red'?'red':tone==='amber'?'amber':'line-2'})`}}>{label}</span>;
}

function formatAge(created_at: string | null | undefined): string {
  if (!created_at) return '—';
  const ms = Date.now() - new Date(created_at).getTime();
  if (ms < 0) return '—';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function toggleSet<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value); else next.add(value);
  return next;
}

const PAGE_SIZE = 15;

export default function TaskListScreen() {
  const { user } = useApp();
  const isSupervisor = user?.role === 'admin' || user?.role === 'supervisor';
  const searchParams = useSearchParams();
  const initialQ = searchParams?.get('q') ?? '';

  const [rows, setRows]       = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQ, setSearchQ] = useState(initialQ);

  // --- filter state (4.1 / 4.2 / 4.8) ---
  const [typeFilter,     setTypeFilter]     = useState<Set<string>>(new Set());
  const [statusFilter,   setStatusFilter]   = useState<Set<string>>(new Set());
  const [zoneFilter,     setZoneFilter]     = useState<Set<string>>(new Set());
  const [priorityFilter, setPriorityFilter] = useState<Set<string>>(new Set());

  // --- selection state (4.3 / 4.4) ---
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // --- pagination state (4.6) ---
  const [page, setPage] = useState(1);

  const [error, setError] = useState<string | null>(null);

  // Bulk action modal state
  const [showBulkReassign, setShowBulkReassign] = useState(false);
  const [showBulkPriority, setShowBulkPriority] = useState(false);
  const [bulkUsers, setBulkUsers] = useState<{id:string;name:string;role:string}[]>([]);
  const [bulkReassignTo, setBulkReassignTo] = useState('');
  const [bulkPriorityVal, setBulkPriorityVal] = useState('3');

  // Create task modal state
  const [refresh, setRefresh] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [formTaskType, setFormTaskType] = useState('pick');
  const [formPriority, setFormPriority] = useState('5');
  const [formZone, setFormZone] = useState('');
  const [formQty, setFormQty] = useState('');

  useEffect(() => {
    setLoading(true);
    apiFetch<{ data: TaskRow[] }>('/tasks')
      .then(r => setRows(r.data))
      .catch((err) => { console.error(err); setError('Failed to load data'); })
      .finally(() => setLoading(false));
  }, [refresh]);

  // Reset to page 1 whenever filters change
  useEffect(() => { setPage(1); }, [typeFilter, statusFilter, zoneFilter, priorityFilter]);

  // --- facet counts (4.1) ---
  const typeCounts     = rows.reduce((acc, r) => { acc[r.task_type] = (acc[r.task_type] ?? 0) + 1; return acc; }, {} as Record<string,number>);
  const statusCounts   = rows.reduce((acc, r) => { acc[r.status]    = (acc[r.status]    ?? 0) + 1; return acc; }, {} as Record<string,number>);
  const zoneCounts     = rows.reduce((acc, r) => { const z = r.zone ?? '—'; acc[z] = (acc[z] ?? 0) + 1; return acc; }, {} as Record<string,number>);
  const priorityCounts = rows.reduce((acc, r) => { const p = priLabel(r.priority); acc[p] = (acc[p] ?? 0) + 1; return acc; }, {} as Record<string,number>);

  // All distinct values present in data
  const allTypes      = Object.keys(typeCounts).sort();
  const allStatuses   = ['created','assigned','in_progress','completed','exception','cancelled'].filter(s => statusCounts[s] != null || statusFilter.has(s));
  const allZones      = Object.keys(zoneCounts).sort();
  const allPriorities = ['URG','HIGH','MED','LOW'];

  // --- filter application (4.2) ---
  const qLower = searchQ.toLowerCase().trim();
  const filtered = rows.filter(r =>
    (typeFilter.size     === 0 || typeFilter.has(r.task_type)) &&
    (statusFilter.size   === 0 || statusFilter.has(r.status)) &&
    (zoneFilter.size     === 0 || zoneFilter.has(r.zone ?? '—')) &&
    (priorityFilter.size === 0 || priorityFilter.has(priLabel(r.priority))) &&
    (!qLower || (r.sku_code ?? '').toLowerCase().includes(qLower) || (r.from_bin_code ?? '').toLowerCase().includes(qLower) || (r.to_bin_code ?? '').toLowerCase().includes(qLower) || r.task_type.includes(qLower) || r.id.includes(qLower))
  );

  // --- pagination (4.6) ---
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage   = Math.min(page, totalPages);
  const paged      = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const rangeEnd   = Math.min(safePage * PAGE_SIZE, filtered.length);

  // --- selection helpers ---
  const toggleRow = useCallback((id: string) => {
    setSelectedIds(prev => toggleSet(prev, id));
  }, []);

  const toggleAll = useCallback(() => {
    setSelectedIds(prev => {
      const pagedIds = paged.map(r => r.id);
      const allSelected = pagedIds.every(id => prev.has(id));
      const next = new Set(prev);
      if (allSelected) { pagedIds.forEach(id => next.delete(id)); }
      else             { pagedIds.forEach(id => next.add(id)); }
      return next;
    });
  }, [paged]);

  const clearSelection = () => setSelectedIds(new Set());

  // --- filter pills (4.5) ---
  type FilterKey = 'type' | 'status' | 'zone' | 'priority';
  const activePills: { key: FilterKey; label: string; value: string }[] = [];
  typeFilter.forEach(v     => activePills.push({ key:'type',     label:'Type',     value: v }));
  statusFilter.forEach(v   => activePills.push({ key:'status',   label:'Status',   value: v }));
  zoneFilter.forEach(v     => activePills.push({ key:'zone',     label:'Zone',     value: v }));
  priorityFilter.forEach(v => activePills.push({ key:'priority', label:'Priority', value: v }));

  function clearPill(key: FilterKey, value: string) {
    if (key === 'type')     setTypeFilter(prev => toggleSet(prev, value));
    if (key === 'status')   setStatusFilter(prev => toggleSet(prev, value));
    if (key === 'zone')     setZoneFilter(prev => toggleSet(prev, value));
    if (key === 'priority') setPriorityFilter(prev => toggleSet(prev, value));
  }

  function clearAllFilters() {
    setTypeFilter(new Set());
    setStatusFilter(new Set());
    setZoneFilter(new Set());
    setPriorityFilter(new Set());
  }

  // --- subnav tab click helpers (4.8) ---
  function setSubnavStatus(s: string | null) {
    setStatusFilter(s ? new Set([s]) : new Set());
  }

  const subnavStatus = statusFilter.size === 1 ? [...statusFilter][0] : null;

  const counts = {
    all:         rows.length,
    unassigned:  rows.filter(r => r.status === 'created').length,
    in_progress: rows.filter(r => r.status === 'in_progress').length,
    exceptions:  rows.filter(r => r.status === 'exception').length,
    closed:      rows.filter(r => r.status === 'completed').length,
  };

  // Page number chips for pagination
  function pageChips() {
    const chips: (number | '…')[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) chips.push(i);
    } else {
      chips.push(1);
      if (safePage > 3) chips.push('…');
      for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) chips.push(i);
      if (safePage < totalPages - 2) chips.push('…');
      chips.push(totalPages);
    }
    return chips;
  }

  return (
    <SupervisorShell
      active="tasks"
      breadcrumbs={['Cedar Falls DC', 'Tasks']}
      subnav={[
        { label:`All tasks (${counts.all})`,        active: subnavStatus === null,          onClick: () => setSubnavStatus(null) },
        { label:`Unassigned (${counts.unassigned})`, active: subnavStatus === 'created',    onClick: () => setSubnavStatus('created') },
        { label:`In progress (${counts.in_progress})`, active: subnavStatus === 'in_progress', onClick: () => setSubnavStatus('in_progress') },
        { label:`Exceptions (${counts.exceptions})`, active: subnavStatus === 'exception',  onClick: () => setSubnavStatus('exception') },
        { label:`Closed today (${counts.closed})`,   active: subnavStatus === 'completed',  onClick: () => setSubnavStatus('completed') },
      ]}
    >
      <style>{`
        .tl { padding: 16px 24px 60px; max-width: 1600px; }
        .tl-tools {
          display: flex; align-items: center; gap: 8px;
          padding: 10px 12px;
          background: var(--surface);
          border: 1px solid var(--line);
          border-bottom: 0;
          border-radius: var(--r-3) var(--r-3) 0 0;
          flex-wrap: wrap;
        }
        .tl-tools .pill {
          height: 28px; padding: 0 10px; display: inline-flex; align-items: center; gap: 6px;
          border: 1px solid var(--line-2); border-radius: var(--r-2);
          background: var(--paper); font-size: 12px; color: var(--ink-2);
          cursor: default;
        }
        .tl-tools .pill .mono { color: var(--ink-0); }
        .tl-tools .pill .x { margin-left: 2px; color: var(--ink-3); cursor: pointer; }
        .tl-tools .pill .x:hover { color: var(--ink-0); }

        .tl-wrap { border: 1px solid var(--line); background: var(--surface); border-radius: 0 0 var(--r-3) var(--r-3); overflow-x: auto; }
        .tl-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
        .tl-tbl th, .tl-tbl td { padding: 8px 12px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--line); }
        .tl-tbl th { font-size: 10px; font-weight: 500; color: var(--ink-3); letter-spacing: 0.08em; text-transform: uppercase; background: var(--paper); position: sticky; top: 0; }
        .tl-tbl td.mono { font-family: var(--font-mono); letter-spacing: 0; }
        .tl-tbl tr:hover td { background: var(--paper-2); }
        .tl-tbl tr[data-sel="1"] td { background: #fff8ec; }
        .tl-tbl tr[data-sel="1"] td:first-child { box-shadow: inset 2px 0 0 var(--amber); }

        .selbar {
          display: flex; align-items: center; gap: 12px;
          padding: 10px 14px;
          background: var(--ink-0); color: #fff;
          border-radius: var(--r-3); margin-bottom: 10px;
        }
        .selbar .mono { color: #fff; }
        .selbar .btn { background: rgba(255,255,255,0.1); color:#fff; border-color: rgba(255,255,255,0.2); }
        .selbar .btn:hover { background: rgba(255,255,255,0.16); }
        .selbar .btn-primary { background: var(--amber); border-color: var(--amber); }
        .selbar .btn:disabled { opacity: 0.45; cursor: not-allowed; }

        .facet-rail { display: grid; grid-template-columns: 220px 1fr; gap: 16px; }
        @media (max-width: 1100px) { .facet-rail { grid-template-columns: 1fr; } .facet-rail aside { display: none; } }
        .facet-rail aside { display: flex; flex-direction: column; gap: 16px; }
        .facet {
          background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3);
        }
        .facet h4 {
          margin: 0; padding: 10px 12px;
          font-size: 10px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase;
          color: var(--ink-3); border-bottom: 1px solid var(--line);
        }
        .facet ul { list-style: none; margin: 0; padding: 4px 4px 6px; display: flex; flex-direction: column; gap: 0; }
        .facet li {
          display: flex; align-items: center; gap: 8px;
          padding: 5px 8px; border-radius: var(--r-2);
          font-size: 12px; color: var(--ink-1); cursor: pointer;
        }
        .facet li:hover { background: var(--paper-2); }
        .facet li .c { margin-left: auto; font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); }
        .facet li[data-active="1"] { background: var(--paper-2); font-weight: 500; }
      `}</style>

      <div className="tl">
        {error && <div className="text-red-500 p-4">{error}</div>}
        <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:14,flexWrap:'wrap'}}>
          <h1 style={{margin:0,fontSize:22,letterSpacing:'-0.015em'}}>Tasks</h1>
          <span className="mono t-xs muted">{counts.all} TOTAL · {counts.in_progress} IN PROGRESS · {counts.exceptions} EXCEPTIONS</span>
          <div style={{marginLeft:'auto',display:'flex',gap:8,alignItems:'center'}}>
            <input
              className="input"
              placeholder="Search SKU, bin, task ID…"
              value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
              style={{width:200, height:28, fontSize:12}}
            />
            <button className="btn btn-sm" onClick={() => {
              const header = 'ID,Type,Status,SKU,Qty,From,To,Priority,Zone,Age';
              const csvRows = rows.map(r => [
                r.id, r.task_type, r.status,
                r.sku_code ?? r.sku_id ?? '',
                r.quantity ?? '',
                r.from_bin_code ?? r.from_location_id ?? '',
                r.to_bin_code ?? r.to_location_id ?? '',
                r.priority, r.zone ?? '', formatAge(r.created_at ?? null)
              ].map(v => `"${String(v).replace(/"/g,'""')}"`).join(','));
              const blob = new Blob([[header, ...csvRows].join('\n')], {type:'text/csv'});
              const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
              a.download = `tasks-${new Date().toISOString().slice(0,10)}.csv`; a.click();
            }}><Icon name="external" size={12}/> Export CSV</button>
            {isSupervisor && <button className="btn btn-sm btn-primary" onClick={() => { setCreateError(null); setShowCreate(true); }}><Icon name="plus" size={12}/> Create task</button>}
          </div>
        </div>

        {/* 4.3 / 4.4 — Selection bar, only when rows selected */}
        {selectedIds.size > 0 && (
          <div className="selbar">
            <span className="mono t-sm"><strong>{selectedIds.size}</strong> {selectedIds.size === 1 ? 'task' : 'tasks'} selected</span>
            <div style={{flex:1}} />
            <button className="btn btn-sm" onClick={() => {
              apiFetch<{data:any[]}>('/users').then(r => setBulkUsers(r.data));
              setBulkReassignTo('');
              setShowBulkReassign(true);
            }}>Reassign</button>
            <button className="btn btn-sm" onClick={() => {
              setBulkPriorityVal('3');
              setShowBulkPriority(true);
            }}>Change priority</button>
            <button className="btn btn-sm" onClick={async () => {
              try {
                await apiFetch('/tasks/bulk/cancel', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ task_ids: [...selectedIds] }) });
                setSelectedIds(new Set());
                setRefresh(r => r + 1);
              } catch { setError('Bulk cancel failed. Try again.'); }
            }}>Cancel selected</button>
            <button className="btn btn-sm btn-ghost" style={{color:'#fff'}} onClick={clearSelection} title="Clear selection"><Icon name="x" size={12}/></button>
          </div>
        )}

        <div className="facet-rail">
          <aside>
            {/* 4.1 / 4.2 — Type facet */}
            <div className="facet">
              <h4>Task type</h4>
              <ul>
                <li
                  data-active={typeFilter.size === 0 ? '1' : '0'}
                  onClick={() => setTypeFilter(new Set())}
                >
                  <input type="checkbox" className="cbx" readOnly checked={typeFilter.size === 0} onChange={() => setTypeFilter(new Set())}/>
                  All types
                  <span className="c">{rows.length}</span>
                </li>
                {allTypes.map(t => (
                  <li
                    key={t}
                    data-active={typeFilter.has(t) ? '1' : '0'}
                    onClick={() => setTypeFilter(prev => toggleSet(prev, t))}
                  >
                    <input type="checkbox" className="cbx" readOnly checked={typeFilter.has(t)} onChange={() => setTypeFilter(prev => toggleSet(prev, t))}/>
                    <span className={`tt tt-${t}`}>{t.toUpperCase()}</span>
                    <span className="c">{typeCounts[t] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 4.1 / 4.2 — Status facet */}
            <div className="facet">
              <h4>Status</h4>
              <ul>
                {allStatuses.map(s => (
                  <li
                    key={s}
                    data-active={statusFilter.has(s) ? '1' : '0'}
                    onClick={() => setStatusFilter(prev => toggleSet(prev, s))}
                  >
                    <input type="checkbox" className="cbx" readOnly checked={statusFilter.has(s)} onChange={() => setStatusFilter(prev => toggleSet(prev, s))}/>
                    {s.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}
                    <span className="c">{statusCounts[s] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 4.1 / 4.2 — Zone facet */}
            <div className="facet">
              <h4>Zone</h4>
              <ul>
                {allZones.map(z => (
                  <li
                    key={z}
                    data-active={zoneFilter.has(z) ? '1' : '0'}
                    onClick={() => setZoneFilter(prev => toggleSet(prev, z))}
                  >
                    <input type="checkbox" className="cbx" readOnly checked={zoneFilter.has(z)} onChange={() => setZoneFilter(prev => toggleSet(prev, z))}/>
                    {z}
                    <span className="c">{zoneCounts[z] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 4.1 / 4.2 — Priority facet */}
            <div className="facet">
              <h4>Priority</h4>
              <ul>
                {allPriorities.map(p => (
                  <li
                    key={p}
                    data-active={priorityFilter.has(p) ? '1' : '0'}
                    onClick={() => setPriorityFilter(prev => toggleSet(prev, p))}
                  >
                    <input type="checkbox" className="cbx" readOnly checked={priorityFilter.has(p)} onChange={() => setPriorityFilter(prev => toggleSet(prev, p))}/>
                    {p === 'URG' ? 'Urgent' : p === 'HIGH' ? 'High' : p === 'MED' ? 'Medium' : 'Low'}
                    <span className="c">{priorityCounts[p] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <div>
            {/* 4.5 — Filter pills */}
            <div className="tl-tools">
              <div className="pill">
                <Icon name="filter" size={12}/> Filters:&nbsp;<span className="mono strong">{activePills.length}</span>
              </div>
              {activePills.map((pill, i) => (
                <div className="pill" key={i}>
                  {pill.label} <span className="mono">{pill.value}</span>
                  <span className="x" onClick={() => clearPill(pill.key, pill.value)}>×</span>
                </div>
              ))}
              {activePills.length > 0 && (
                <button className="btn btn-sm btn-ghost" style={{marginLeft:4}} onClick={clearAllFilters}>Clear all</button>
              )}
              <div style={{marginLeft:'auto', display:'flex',gap:8, alignItems:'center'}}>
                <span className="t-xs muted mono">SORT</span>
                <div className="pill"><span className="mono strong">priority ↓, age ↓</span> <Icon name="chev-d" size={10}/></div>
              </div>
            </div>

            <div className="tl-wrap">
              <table className="tl-tbl">
                <thead>
                  <tr>
                    <th style={{width:30}}>
                      <input
                        type="checkbox"
                        className="cbx"
                        checked={paged.length > 0 && paged.every(r => selectedIds.has(r.id))}
                        onChange={toggleAll}
                      />
                    </th>
                    <th>Status</th>
                    <th>Type</th>
                    <th>SKU</th>
                    <th style={{textAlign:'right'}}>Qty</th>
                    <th>Route</th>
                    <th>Pri</th>
                    <th style={{textAlign:'right'}}>Age</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr><td colSpan={8} style={{padding:0,border:0}}><SkeletonTable cols={8} rows={10} /></td></tr>
                  )}
                  {!loading && filtered.length === 0 && (
                    <tr><td colSpan={8} style={{textAlign:'center',padding:24,color:'var(--ink-3)'}}>No tasks found</td></tr>
                  )}
                  {paged.map(r => (
                    <tr key={r.id} data-sel={selectedIds.has(r.id) ? '1' : '0'} style={{cursor:'pointer'}} onClick={() => window.location.href=`/tasks/${r.id}`}>
                      <td onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="cbx"
                          checked={selectedIds.has(r.id)}
                          onChange={() => toggleRow(r.id)}
                        />
                      </td>
                      <td>{statusChip(r.status)}</td>
                      <td>
                        <div style={{display:'flex',flexDirection:'column',gap:2}}>
                          <span className={`tt tt-${r.task_type}`}>{r.task_type.toUpperCase()}</span>
                          {r.zone && <span className="mono t-xs muted">{r.zone}</span>}
                        </div>
                      </td>
                      <td className="mono">
                        <div style={{display:'flex',flexDirection:'column',gap:1}}>
                          <strong>{r.sku_code ?? r.sku_id?.slice(0,8) ?? '—'}</strong>
                          <span className="t-xs muted">{r.id.slice(0,8)}</span>
                        </div>
                      </td>
                      <td className="mono" style={{textAlign:'right'}}>{r.quantity ?? '—'}</td>
                      <td className="mono" style={{fontSize:11}}>
                        {(r.from_bin_code ?? r.from_location_id?.slice(0,8)) ?? '—'}
                        {' '}<span style={{color:'var(--ink-3)'}}>→</span>{' '}
                        {(r.to_bin_code ?? r.to_location_id?.slice(0,8)) ?? '—'}
                      </td>
                      <td>{priChip(priLabel(r.priority))}</td>
                      <td className="mono muted" style={{textAlign:'right'}}>{formatAge(r.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 4.6 — real pagination */}
            <div style={{display:'flex',alignItems:'center',gap:12,padding:'10px 0',fontSize:12,color:'var(--ink-3)'}}>
              <span className="mono">{filtered.length === 0 ? '0' : `${rangeStart}–${rangeEnd}`} of {filtered.length}</span>
              <div style={{marginLeft:'auto',display:'flex',gap:6}}>
                <button
                  className="btn btn-sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                >
                  <Icon name="chev-l" size={12}/>
                </button>
                {pageChips().map((chip, i) =>
                  chip === '…'
                    ? <span key={`e${i}`} className="mono" style={{display:'flex',alignItems:'center',padding:'0 4px'}}>…</span>
                    : <button
                        key={chip}
                        className={`btn btn-sm${chip === safePage ? ' btn-primary' : ''}`}
                        onClick={() => setPage(chip as number)}
                      >
                        {chip}
                      </button>
                )}
                <button
                  className="btn btn-sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                >
                  <Icon name="chev-r" size={12}/>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      {showCreate && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.45)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={() => setShowCreate(false)}>
          <div style={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'var(--r-3)',padding:24,minWidth:360,maxWidth:480,width:'100%'}}
            onClick={e => e.stopPropagation()}>
            <h2 style={{margin:'0 0 16px',fontSize:16,letterSpacing:'-0.01em'}}>Create task</h2>
            <div style={{display:'flex',flexDirection:'column',gap:12}}>
              <label style={{fontSize:12,color:'var(--ink-2)'}}>Task type
                <select className="input" value={formTaskType} onChange={e => setFormTaskType(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4}}>
                  {['pick','putaway','pack','ship','move','cycle_count','adjust','rma_inspect'].map(t =>
                    <option key={t} value={t}>{t.toUpperCase()}</option>
                  )}
                </select>
              </label>
              <label style={{fontSize:12,color:'var(--ink-2)'}}>Priority
                <select className="input" value={formPriority} onChange={e => setFormPriority(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4}}>
                  <option value="1">1 — Low</option>
                  <option value="2">2 — Medium</option>
                  <option value="3">3 — High</option>
                  <option value="4">4 — Very High</option>
                  <option value="5">5 — Urgent</option>
                </select>
              </label>
              <label style={{fontSize:12,color:'var(--ink-2)'}}>Zone (optional)
                <input className="input" placeholder="e.g. A" value={formZone} onChange={e => setFormZone(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4,boxSizing:'border-box'}}/>
              </label>
              <label style={{fontSize:12,color:'var(--ink-2)'}}>Quantity (optional)
                <input className="input" type="number" min={1} placeholder="e.g. 10" value={formQty} onChange={e => setFormQty(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4,boxSizing:'border-box'}}/>
              </label>
            </div>
            {createError && <div style={{color:'var(--red-ink)',fontSize:12,marginTop:10}}>{createError}</div>}
            <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:20}}>
              <button className="btn btn-sm" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="btn btn-sm btn-primary" disabled={creating} onClick={async () => {
                setCreating(true);
                setCreateError(null);
                try {
                  await apiFetch('/tasks', {
                    method: 'POST',
                    headers: {'Content-Type':'application/json'},
                    body: JSON.stringify({
                      task_type: formTaskType,
                      priority: Number(formPriority),
                      zone: formZone || null,
                      quantity: formQty ? Number(formQty) : null,
                      client_uuid: crypto.randomUUID(),
                    }),
                  });
                  setShowCreate(false);
                  setFormTaskType('pick'); setFormPriority('5'); setFormZone(''); setFormQty('');
                  setRefresh(r => r + 1);
                } catch (err: unknown) {
                  setCreateError(err instanceof Error ? err.message : 'Failed to create task');
                } finally {
                  setCreating(false);
                }
              }}>{creating ? 'Creating…' : 'Create task'}</button>
            </div>
          </div>
        </div>
      )}
      {showBulkReassign && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.45)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={() => setShowBulkReassign(false)}>
          <div style={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'var(--r-3)',padding:24,minWidth:340}}
            onClick={e => e.stopPropagation()}>
            <h2 style={{margin:'0 0 16px',fontSize:16}}>Reassign {selectedIds.size} {selectedIds.size === 1 ? 'task' : 'tasks'}</h2>
            <select className="input" style={{width:'100%',marginBottom:12}} value={bulkReassignTo}
              onChange={e => setBulkReassignTo(e.target.value)}>
              <option value="">Select user…</option>
              {bulkUsers.map(u => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
            </select>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button className="btn btn-sm" onClick={() => setShowBulkReassign(false)}>Cancel</button>
              <button className="btn btn-sm btn-primary" disabled={!bulkReassignTo}
                onClick={async () => {
                  try {
                    await apiFetch('/tasks/bulk/reassign', {
                      method:'POST', headers:{'Content-Type':'application/json'},
                      body: JSON.stringify({ task_ids: [...selectedIds], user_id: bulkReassignTo })
                    });
                    setSelectedIds(new Set());
                    setShowBulkReassign(false);
                    setRefresh(r => r + 1);
                  } catch { setError('Bulk reassign failed. Try again.'); }
                }}>Reassign</button>
            </div>
          </div>
        </div>
      )}
      {showBulkPriority && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.45)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={() => setShowBulkPriority(false)}>
          <div style={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'var(--r-3)',padding:24,minWidth:320}}
            onClick={e => e.stopPropagation()}>
            <h2 style={{margin:'0 0 16px',fontSize:16}}>Change priority — {selectedIds.size} {selectedIds.size === 1 ? 'task' : 'tasks'}</h2>
            <select className="input" style={{width:'100%',marginBottom:12}} value={bulkPriorityVal}
              onChange={e => setBulkPriorityVal(e.target.value)}>
              <option value="1">1 — Low</option>
              <option value="2">2 — Medium</option>
              <option value="3">3 — High</option>
              <option value="4">4 — Very High</option>
              <option value="5">5 — Urgent</option>
            </select>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button className="btn btn-sm" onClick={() => setShowBulkPriority(false)}>Cancel</button>
              <button className="btn btn-sm btn-primary"
                onClick={async () => {
                  try {
                    await apiFetch('/tasks/bulk/priority', {
                      method:'POST', headers:{'Content-Type':'application/json'},
                      body: JSON.stringify({ task_ids: [...selectedIds], priority: Number(bulkPriorityVal) })
                    });
                    setSelectedIds(new Set());
                    setShowBulkPriority(false);
                    setRefresh(r => r + 1);
                  } catch { setError('Bulk priority change failed. Try again.'); }
                }}>Apply</button>
            </div>
          </div>
        </div>
      )}
    </SupervisorShell>
  );
}
