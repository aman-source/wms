'use client';

import { useEffect, useState } from 'react';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { useApp } from '@/lib/AppContext';

interface CountLine {
  location_id: string;
  sku_id: string;
  system_qty: number;
  counted_qty: number | null;
  variance: number | null;
}

interface CycleCountJob {
  id: string;
  status: string;
  location_ids: string[];
  task_ids: string[];
  zone: string | null;
  created_at: string | null;
  variance_count: number;
  lines: CountLine[];
}

interface LocationRow {
  id: string;
  zone: string;
  bin_code: string;
}

function statusChip(s: string) {
  const map: Record<string, [string, string]> = {
    pending:   ['gray',  'PENDING'],
    counting:  ['amber', 'COUNTING'],
    submitted: ['blue',  'SUBMITTED'],
    approved:  ['green', 'APPROVED'],
  };
  const [tone, label] = map[s] ?? ['gray', s.toUpperCase()];
  return <span className={`chip chip-${tone}`}><span className="dot" />{label}</span>;
}

function short(id: string | null): string {
  return id ? id.slice(0, 8) + '\u2026' : '\u2014';
}

function formatDate(iso: string | null): string {
  if (!iso) return '\u2014';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function CycleCountScreen() {
  const { warehouse } = useApp();
  const [jobs, setJobs] = useState<CycleCountJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [selectedZone, setSelectedZone] = useState('');
  const [selectedLocIds, setSelectedLocIds] = useState<Set<string>>(new Set());
  const [selectAll, setSelectAll] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Approve state
  const [approving, setApproving] = useState<string | null>(null);
  const [approveResult, setApproveResult] = useState<{ id: string; count: number } | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ data: CycleCountJob[] }>('/cycle-counts', { skipCache: true })
      .then(r => setJobs(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [refresh]);

  // Load locations when opening create modal
  useEffect(() => {
    if (showCreate) {
      apiFetch<{ data: LocationRow[] }>('/locations')
        .then(r => setLocations(r.data))
        .catch(() => {});
    }
  }, [showCreate]);

  const zones = [...new Set(locations.map(l => l.zone))].sort();
  const filteredLocs = selectedZone
    ? locations.filter(l => l.zone === selectedZone)
    : locations;

  useEffect(() => {
    if (selectAll) {
      setSelectedLocIds(new Set(filteredLocs.map(l => l.id)));
    } else {
      setSelectedLocIds(new Set());
    }
  }, [selectAll, selectedZone, filteredLocs.length]);

  function toggleLoc(id: string) {
    setSelectedLocIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setSelectAll(false);
  }

  async function handleCreate() {
    if (selectedLocIds.size === 0) return;
    setCreating(true);
    setCreateError(null);
    try {
      await apiFetch('/cycle-counts', {
        method: 'POST',
        body: JSON.stringify({
          location_ids: [...selectedLocIds],
          zone: selectedZone || null,
        }),
      });
      setShowCreate(false);
      setSelectedZone('');
      setSelectedLocIds(new Set());
      setSelectAll(false);
      setRefresh(r => r + 1);
    } catch (e: any) {
      setCreateError(e.message || 'Failed to create cycle count');
    } finally {
      setCreating(false);
    }
  }

  async function handleApprove(jobId: string) {
    setApproving(jobId);
    setApproveResult(null);
    try {
      const res = await apiFetch<{ adjustment_count: number; adjustment_task_ids: string[] }>(
        `/cycle-counts/${jobId}/approve`,
        { method: 'POST' },
      );
      setApproveResult({ id: jobId, count: res.adjustment_count });
      setRefresh(r => r + 1);
    } catch {
      // silently handle
    } finally {
      setApproving(null);
    }
  }

  const activeCount = jobs.filter(j => j.status !== 'approved').length;

  return (
    <SupervisorShell
      active="cycle-counts"
      breadcrumbs={['Cedar Falls DC', 'Cycle Counts']}
    >
      <style>{`
        .cc { padding: 16px 24px 60px; max-width: 1200px; }
        .cc-header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
        .cc-header h1 { margin: 0; font-size: 22px; letter-spacing: -0.015em; }
        .cc-header .badge { font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); background: var(--paper); border: 1px solid var(--line); padding: 2px 8px; border-radius: 3px; }

        .cc-wrap { border: 1px solid var(--line); background: var(--surface); border-radius: var(--r-3); overflow: hidden; }
        .cc-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
        .cc-tbl th, .cc-tbl td { padding: 10px 14px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--line); }
        .cc-tbl th { font-size: 10px; font-weight: 500; color: var(--ink-3); letter-spacing: 0.08em; text-transform: uppercase; background: var(--paper); }
        .cc-tbl tr.cc-row { cursor: pointer; }
        .cc-tbl tr.cc-row:hover td { background: var(--paper-2); }
        .cc-tbl td.mono { font-family: var(--font-mono); letter-spacing: 0; }

        .cc-detail { background: var(--paper-2); border-bottom: 1px solid var(--line); }
        .cc-detail-inner { padding: 12px 20px 16px; }
        .cc-detail-tbl { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
        .cc-detail-tbl th, .cc-detail-tbl td { padding: 6px 12px; text-align: left; border-bottom: 1px solid var(--line); }
        .cc-detail-tbl th { font-size: 10px; font-weight: 500; color: var(--ink-3); letter-spacing: 0.08em; text-transform: uppercase; }
        .cc-detail-tbl tr.var-row td { background: rgba(200,40,40,0.06); }

        .cc-empty { padding: 40px 20px; text-align: center; color: var(--ink-3); font-size: 13px; }

        /* Modal overlay */
        .cc-overlay {
          position: fixed; inset: 0; z-index: 999; display: grid; place-items: center;
          background: rgba(0,0,0,0.4); backdrop-filter: blur(2px);
        }
        .cc-modal {
          background: var(--surface); border: 1px solid var(--line);
          border-radius: var(--r-3); box-shadow: var(--shadow-2);
          width: min(500px, 90vw); max-height: 80vh; overflow-y: auto;
          padding: 20px;
        }
        .cc-modal h2 { margin: 0 0 16px; font-size: 16px; }
        .cc-modal label { display: block; font-size: 12px; font-weight: 500; margin-bottom: 4px; color: var(--ink-2); }
        .cc-modal .field { margin-bottom: 14px; }
        .cc-loc-list { max-height: 200px; overflow-y: auto; border: 1px solid var(--line); border-radius: var(--r-2); }
        .cc-loc-item {
          display: flex; align-items: center; gap: 8px;
          padding: 6px 10px; border-bottom: 1px solid var(--line);
          font-size: 12px; cursor: pointer;
        }
        .cc-loc-item:last-child { border-bottom: none; }
        .cc-loc-item:hover { background: var(--paper-2); }
        .cc-modal .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px; }
        .cc-modal .err { color: var(--red); font-size: 12px; margin-top: 8px; }

        .cc-approve-msg { font-size: 12px; color: var(--green-ink); background: var(--green-bg); padding: 6px 10px; border-radius: var(--r-2); margin-top: 8px; display: inline-block; }
      `}</style>

      <div className="cc">
        <div className="cc-header">
          <h1>Cycle Counts</h1>
          <span className="badge">{activeCount} active</span>
          <div style={{ marginLeft: 'auto' }}>
            <button className="btn btn-sm btn-primary" onClick={() => { setCreateError(null); setShowCreate(true); }}>
              <Icon name="plus" size={12} /> Create count
            </button>
          </div>
        </div>

        <div className="cc-wrap">
          <table className="cc-tbl">
            <thead>
              <tr>
                <th>ID</th>
                <th>Zone</th>
                <th>Locations</th>
                <th>Status</th>
                <th>Created</th>
                <th>Variances</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--ink-3)' }}>Loading...</td></tr>
              )}
              {!loading && jobs.length === 0 && (
                <tr><td colSpan={6} className="cc-empty">No cycle counts yet. Create one to get started.</td></tr>
              )}
              {jobs.map(job => (
                <>
                  <tr
                    key={job.id}
                    className="cc-row"
                    onClick={() => setExpandedId(expandedId === job.id ? null : job.id)}
                  >
                    <td className="mono">{short(job.id)}</td>
                    <td>{job.zone || '\u2014'}</td>
                    <td className="mono">{job.location_ids.length}</td>
                    <td>{statusChip(job.status)}</td>
                    <td>{formatDate(job.created_at)}</td>
                    <td className="mono" style={{ color: job.variance_count > 0 ? 'var(--red)' : 'var(--ink-3)' }}>
                      {job.variance_count > 0 ? job.variance_count : '\u2014'}
                    </td>
                  </tr>
                  {expandedId === job.id && (
                    <tr key={`${job.id}-detail`} className="cc-detail">
                      <td colSpan={6}>
                        <div className="cc-detail-inner">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                            <strong style={{ fontSize: 13 }}>Count Results</strong>
                            <span className="mono t-xs muted">{job.lines.length} lines</span>
                            {job.status === 'submitted' && (
                              <button
                                className="btn btn-sm btn-primary"
                                style={{ marginLeft: 'auto' }}
                                disabled={approving === job.id}
                                onClick={(e) => { e.stopPropagation(); handleApprove(job.id); }}
                              >
                                {approving === job.id ? 'Approving...' : 'Approve & Create Adjustments'}
                              </button>
                            )}
                            {job.status === 'approved' && (
                              <span className="chip chip-green" style={{ marginLeft: 'auto' }}>
                                <span className="dot" />APPROVED
                              </span>
                            )}
                          </div>

                          {job.lines.length === 0 ? (
                            <div style={{ color: 'var(--ink-3)', fontSize: 12 }}>No counts submitted yet for this job.</div>
                          ) : (
                            <table className="cc-detail-tbl">
                              <thead>
                                <tr>
                                  <th>Location</th>
                                  <th>SKU</th>
                                  <th>System Qty</th>
                                  <th>Counted Qty</th>
                                  <th>Variance</th>
                                </tr>
                              </thead>
                              <tbody>
                                {job.lines.map((ln, i) => (
                                  <tr key={i} className={ln.variance !== null && ln.variance !== 0 ? 'var-row' : ''}>
                                    <td className="mono">{short(ln.location_id)}</td>
                                    <td className="mono">{short(ln.sku_id)}</td>
                                    <td className="mono">{ln.system_qty}</td>
                                    <td className="mono">{ln.counted_qty ?? '\u2014'}</td>
                                    <td className="mono" style={{ fontWeight: ln.variance && ln.variance !== 0 ? 600 : 400, color: ln.variance && ln.variance !== 0 ? 'var(--red)' : 'var(--ink-2)' }}>
                                      {ln.variance !== null ? (ln.variance > 0 ? `+${ln.variance}` : ln.variance) : '\u2014'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}

                          {approveResult && approveResult.id === job.id && (
                            <div className="cc-approve-msg">
                              {approveResult.count} adjustment task{approveResult.count !== 1 ? 's' : ''} created
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create modal */}
      {showCreate && (
        <div className="cc-overlay" onClick={() => setShowCreate(false)}>
          <div className="cc-modal" onClick={e => e.stopPropagation()}>
            <h2>Create Cycle Count</h2>

            <div className="field">
              <label>Zone</label>
              <select
                className="input"
                value={selectedZone}
                onChange={e => { setSelectedZone(e.target.value); setSelectAll(false); setSelectedLocIds(new Set()); }}
                style={{ width: '100%', height: 32, fontSize: 12 }}
              >
                <option value="">All zones</option>
                {zones.map(z => <option key={z} value={z}>{z}</option>)}
              </select>
            </div>

            <div className="field">
              <label>
                Locations
                <span className="mono muted" style={{ marginLeft: 8, fontSize: 11 }}>{selectedLocIds.size} selected</span>
              </label>
              <div style={{ marginBottom: 6 }}>
                <label style={{ fontSize: 12, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={selectAll} onChange={e => setSelectAll(e.target.checked)} />
                  Select all in {selectedZone || 'all zones'} ({filteredLocs.length})
                </label>
              </div>
              <div className="cc-loc-list">
                {filteredLocs.length === 0 && (
                  <div style={{ padding: 12, color: 'var(--ink-3)', fontSize: 12, textAlign: 'center' }}>No locations found</div>
                )}
                {filteredLocs.map(loc => (
                  <div key={loc.id} className="cc-loc-item" onClick={() => toggleLoc(loc.id)}>
                    <input type="checkbox" checked={selectedLocIds.has(loc.id)} readOnly />
                    <span className="mono">{loc.bin_code}</span>
                    <span className="muted" style={{ fontSize: 11 }}>{loc.zone}</span>
                  </div>
                ))}
              </div>
            </div>

            {createError && <div className="err">{createError}</div>}

            <div className="actions">
              <button className="btn btn-sm" onClick={() => setShowCreate(false)}>Cancel</button>
              <button
                className="btn btn-sm btn-primary"
                disabled={creating || selectedLocIds.size === 0}
                onClick={handleCreate}
              >
                {creating ? 'Creating...' : `Create (${selectedLocIds.size} locations)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </SupervisorShell>
  );
}
