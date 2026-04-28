'use client';

import { useEffect, useState, useCallback } from 'react';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';

interface WaveRow {
  id: string;
  name: string | null;
  status: string;
  zone: string | null;
  created_at: string;
}

interface OrderRow {
  id: string;
  order_number: string;
  customer_code: string;
  status: string;
}

function statusChip(s: string) {
  const map: Record<string, [string, string]> = {
    planned:   ['gray',  'PLANNED'],
    released:  ['blue',  'RELEASED'],
    picking:   ['amber', 'PICKING'],
    completed: ['green', 'COMPLETED'],
  };
  const [tone, label] = map[s] ?? ['gray', s.toUpperCase()];
  return <span className={`chip chip-${tone}`}><span className="dot"/>{label}</span>;
}

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function WavePlanning() {
  const [waves, setWaves] = useState<WaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [availableOrders, setAvailableOrders] = useState<OrderRow[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [waveName, setWaveName] = useState('');
  const [waveZone, setWaveZone] = useState('');

  // Expand row to show orders
  const [expandedWaveId, setExpandedWaveId] = useState<string | null>(null);
  const [waveOrders, setWaveOrders] = useState<OrderRow[]>([]);
  const [loadingWaveOrders, setLoadingWaveOrders] = useState(false);

  // Release feedback
  const [releaseMsg, setReleaseMsg] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ data: WaveRow[] }>('/waves', { skipCache: true })
      .then(r => setWaves(r.data))
      .catch(() => setError('Failed to load waves'))
      .finally(() => setLoading(false));
  }, [refresh]);

  const openCreate = useCallback(() => {
    setCreateError(null);
    setSelectedOrderIds(new Set());
    setWaveName('');
    setWaveZone('');
    setShowCreate(true);
    setLoadingOrders(true);
    apiFetch<{ data: OrderRow[] }>('/orders?status=new', { skipCache: true })
      .then(r => setAvailableOrders(r.data))
      .catch(() => setAvailableOrders([]))
      .finally(() => setLoadingOrders(false));
  }, []);

  const toggleOrder = (id: string) => {
    setSelectedOrderIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleCreate = async () => {
    if (selectedOrderIds.size === 0) { setCreateError('Select at least one order'); return; }
    setCreating(true);
    setCreateError(null);
    try {
      await apiFetch('/waves', {
        method: 'POST',
        body: JSON.stringify({
          order_ids: [...selectedOrderIds],
          name: waveName || null,
          zone: waveZone || null,
        }),
      });
      setShowCreate(false);
      setRefresh(r => r + 1);
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create wave');
    } finally {
      setCreating(false);
    }
  };

  const expandWave = async (waveId: string) => {
    if (expandedWaveId === waveId) { setExpandedWaveId(null); return; }
    setExpandedWaveId(waveId);
    setLoadingWaveOrders(true);
    try {
      const r = await apiFetch<{ wave: WaveRow; orders: OrderRow[] }>(`/waves/${waveId}`, { skipCache: true });
      setWaveOrders(r.orders);
    } catch {
      setWaveOrders([]);
    } finally {
      setLoadingWaveOrders(false);
    }
  };

  const releaseWave = async (waveId: string) => {
    setReleaseMsg(null);
    try {
      const r = await apiFetch<{ status: string; tasks_created: number }>(`/waves/${waveId}/release`, { method: 'POST' });
      setReleaseMsg(`Wave released — ${r.tasks_created} pick task${r.tasks_created === 1 ? '' : 's'} created`);
      setRefresh(rv => rv + 1);
    } catch (err: unknown) {
      setReleaseMsg(err instanceof Error ? err.message : 'Release failed');
    }
  };

  return (
    <SupervisorShell
      active="outbound"
      breadcrumbs={['Cedar Falls DC', 'Outbound', 'Waves']}
      subnav={[
        { label: 'Orders', active: false, href: '/outbound/orders' },
        { label: 'Waves', active: true },
      ]}
    >
      <style>{`
        .wp { padding: 20px 24px 60px; max-width: 1200px; }
        .wp-header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; flex-wrap: wrap; }
        .wp-header h1 { margin: 0; font-size: 22px; letter-spacing: -0.015em; }
        .wp-wrap { border: 1px solid var(--line); background: var(--surface); border-radius: var(--r-3); overflow-x: auto; }
        .wp-tbl { width: 100%; border-collapse: collapse; font-size: 12px; }
        .wp-tbl th, .wp-tbl td { padding: 8px 12px; text-align: left; white-space: nowrap; border-bottom: 1px solid var(--line); }
        .wp-tbl th { font-size: 10px; font-weight: 500; color: var(--ink-3); letter-spacing: 0.08em; text-transform: uppercase; background: var(--paper); position: sticky; top: 0; }
        .wp-tbl tr:hover td { background: var(--paper-2); cursor: pointer; }
        .wp-expand { background: var(--paper) !important; }
        .wp-expand td { border-bottom: 1px solid var(--line); padding: 12px 16px; }
        .wp-orders-list { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
        .wp-orders-list .order-row { display: flex; align-items: center; gap: 12px; padding: 4px 0; }
        .wp-orders-list .order-row .mono { font-family: var(--font-mono); }
        .wp-empty { padding: 48px 0; text-align: center; color: var(--ink-3); font-size: 13px; }
      `}</style>
      <div className="wp">
        {error && <div style={{color:'var(--red-ink)',padding:'8px 0',fontSize:13}}>{error}</div>}
        {releaseMsg && (
          <div style={{
            padding:'10px 14px',marginBottom:12,borderRadius:'var(--r-2)',
            background:'var(--green-bg)',border:'1px solid #bfd3b3',fontSize:13,color:'var(--green-ink)',
            display:'flex',alignItems:'center',gap:8
          }}>
            <Icon name="check" size={14}/> {releaseMsg}
            <button className="btn btn-sm btn-ghost" style={{marginLeft:'auto'}} onClick={() => setReleaseMsg(null)}>
              <Icon name="x" size={12}/>
            </button>
          </div>
        )}
        <div className="wp-header">
          <h1>Waves</h1>
          <span className="mono t-xs muted">{waves.length} TOTAL</span>
          <div style={{marginLeft:'auto'}}>
            <button className="btn btn-sm btn-primary" onClick={openCreate}>
              <Icon name="plus" size={12}/> Create wave
            </button>
          </div>
        </div>

        <div className="wp-wrap">
          <table className="wp-tbl">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Zone</th>
                <th>Created</th>
                <th style={{width:120}}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={5} style={{textAlign:'center',padding:24,color:'var(--ink-3)'}}>Loading...</td></tr>
              )}
              {!loading && waves.length === 0 && (
                <tr><td colSpan={5} className="wp-empty">No waves yet. Create one to batch orders for picking.</td></tr>
              )}
              {!loading && waves.map(w => (
                <>
                  <tr key={w.id} onClick={() => expandWave(w.id)}>
                    <td>
                      <div style={{display:'flex',flexDirection:'column',gap:2}}>
                        <strong>{w.name ?? '(unnamed)'}</strong>
                        <span className="mono t-xs muted">{w.id.slice(0,8)}</span>
                      </div>
                    </td>
                    <td>{statusChip(w.status)}</td>
                    <td className="mono">{w.zone ?? '--'}</td>
                    <td className="mono" style={{fontSize:11}}>{formatDate(w.created_at)}</td>
                    <td onClick={e => e.stopPropagation()}>
                      {w.status === 'planned' && (
                        <button className="btn btn-sm" onClick={() => releaseWave(w.id)}>
                          Release
                        </button>
                      )}
                    </td>
                  </tr>
                  {expandedWaveId === w.id && (
                    <tr key={`${w.id}-exp`} className="wp-expand">
                      <td colSpan={5}>
                        {loadingWaveOrders && <span className="muted t-sm">Loading orders...</span>}
                        {!loadingWaveOrders && waveOrders.length === 0 && <span className="muted t-sm">No orders in this wave</span>}
                        {!loadingWaveOrders && waveOrders.length > 0 && (
                          <div className="wp-orders-list">
                            <div style={{fontWeight:500,fontSize:11,color:'var(--ink-3)',textTransform:'uppercase',letterSpacing:'0.06em',marginBottom:4}}>
                              Orders in wave ({waveOrders.length})
                            </div>
                            {waveOrders.map(o => (
                              <div key={o.id} className="order-row">
                                <span className="mono" style={{fontWeight:600}}>{o.order_number}</span>
                                <span style={{color:'var(--ink-2)'}}>{o.customer_code}</span>
                                <span className={`chip chip-${o.status === 'new' ? 'gray' : o.status === 'allocated' ? 'blue' : 'amber'}`}>
                                  <span className="dot"/>{o.status.toUpperCase()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create wave modal */}
      {showCreate && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.45)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={() => setShowCreate(false)}>
          <div style={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'var(--r-3)',padding:24,minWidth:400,maxWidth:560,width:'100%',maxHeight:'80vh',display:'flex',flexDirection:'column'}}
            onClick={e => e.stopPropagation()}>
            <h2 style={{margin:'0 0 16px',fontSize:16,letterSpacing:'-0.01em'}}>Create wave</h2>
            <div style={{display:'flex',gap:12,marginBottom:16}}>
              <label style={{fontSize:12,color:'var(--ink-2)',flex:1}}>Name (optional)
                <input className="input" placeholder="e.g. Wave-AM" value={waveName} onChange={e => setWaveName(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4,boxSizing:'border-box'}}/>
              </label>
              <label style={{fontSize:12,color:'var(--ink-2)',flex:1}}>Zone (optional)
                <input className="input" placeholder="e.g. A" value={waveZone} onChange={e => setWaveZone(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4,boxSizing:'border-box'}}/>
              </label>
            </div>
            <div style={{fontSize:11,fontWeight:500,color:'var(--ink-3)',textTransform:'uppercase',letterSpacing:'0.06em',marginBottom:8}}>
              Select orders ({selectedOrderIds.size} selected)
            </div>
            <div style={{flex:1,overflowY:'auto',border:'1px solid var(--line)',borderRadius:'var(--r-2)',maxHeight:320}}>
              {loadingOrders && <div style={{padding:16,textAlign:'center',color:'var(--ink-3)',fontSize:12}}>Loading orders...</div>}
              {!loadingOrders && availableOrders.length === 0 && (
                <div style={{padding:16,textAlign:'center',color:'var(--ink-3)',fontSize:12}}>No orders with status &quot;new&quot; available</div>
              )}
              {!loadingOrders && availableOrders.map(o => (
                <label key={o.id} style={{
                  display:'flex',alignItems:'center',gap:10,padding:'8px 12px',
                  borderBottom:'1px solid var(--line)',cursor:'pointer',fontSize:12,
                  background: selectedOrderIds.has(o.id) ? 'var(--paper-2)' : 'transparent',
                }}>
                  <input type="checkbox" className="cbx"
                    checked={selectedOrderIds.has(o.id)}
                    onChange={() => toggleOrder(o.id)}
                  />
                  <span className="mono" style={{fontWeight:600}}>{o.order_number}</span>
                  <span style={{color:'var(--ink-2)'}}>{o.customer_code}</span>
                  <span className={`chip chip-${o.status === 'new' ? 'gray' : 'blue'}`} style={{marginLeft:'auto'}}>
                    <span className="dot"/>{o.status.toUpperCase()}
                  </span>
                </label>
              ))}
            </div>
            {createError && <div style={{color:'var(--red-ink)',fontSize:12,marginTop:10}}>{createError}</div>}
            <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:16}}>
              <button className="btn btn-sm" onClick={() => setShowCreate(false)}>Cancel</button>
              <button className="btn btn-sm btn-primary" disabled={creating || selectedOrderIds.size === 0} onClick={handleCreate}>
                {creating ? 'Creating...' : `Create wave (${selectedOrderIds.size} orders)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </SupervisorShell>
  );
}
