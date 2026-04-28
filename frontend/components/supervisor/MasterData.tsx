'use client';

import { useState, useEffect, useRef } from 'react';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch, invalidateCache } from '@/lib/api';
import { SkeletonTable } from '@/components/ui/Skeleton';

interface SkuRow {
  id: string;
  sku_code: string;
  barcode: string | null;
  description: string | null;
  category: string;
  tracking: string;
  unit_type: string;
  active: boolean;
}

export default function MasterDataScreen() {
  const [skus, setSkus] = useState<SkuRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showNewSku, setShowNewSku] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [newSku, setNewSku] = useState({ sku_code: '', description: '', barcode: '', category: 'finished_goods', unit_type: 'each' });
  const [saving, setSaving] = useState(false);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  async function handleCreateSku(e: React.FormEvent) {
    e.preventDefault();
    if (!newSku.sku_code.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/skus', { method: 'POST', body: JSON.stringify({ sku_code: newSku.sku_code.trim(), description: newSku.description || undefined, barcode: newSku.barcode || undefined, category: newSku.category, unit_type: newSku.unit_type }) });
      invalidateCache('/skus');
      const r = await apiFetch<{ data: SkuRow[] }>('/skus', { skipCache: true });
      setSkus(r.data);
      setShowNewSku(false);
      setNewSku({ sku_code: '', description: '', barcode: '', category: 'finished_goods', unit_type: 'each' });
      showToast(`SKU ${newSku.sku_code.trim()} created`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to create SKU');
    } finally {
      setSaving(false);
    }
  }

  function exportCsv() {
    const header = 'SKU Code,Barcode,Description,Category,Tracking,Unit,Active';
    const rows = filtered.map(s => [s.sku_code, s.barcode ?? '', s.description ?? '', s.category, s.tracking, s.unit_type, s.active ? 'Yes' : 'No'].map(v => `"${String(v).replace(/"/g,'""')}"`).join(','));
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `skus-${new Date().toISOString().slice(0,10)}.csv`; a.click();
  }

  useEffect(() => {
    apiFetch<{ data: SkuRow[] }>('/skus')
      .then(r => setSkus(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = skus.filter(s =>
    !search || s.sku_code.toLowerCase().includes(search.toLowerCase()) ||
    (s.description ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (s.barcode ?? '').includes(search)
  );

  return (
    <SupervisorShell active="master" breadcrumbs={['Cedar Falls DC','Master data','SKUs']}
      subnav={[{label:'SKUs',active:true}]}
    >
      <style>{`
        .md { padding:20px 24px 60px; max-width:1500px;}
        .md-tools { display:flex; gap:8px; align-items:center; margin-bottom:12px; flex-wrap:wrap;}
        .md-wrap { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); overflow-x:auto;}
        .md-new-panel { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); padding:16px; margin-bottom:14px; }
        .md-new-panel h3 { margin:0 0 12px; font-size:13px; font-weight:600; }
        .md-new-panel .fields { display:flex; gap:10px; flex-wrap:wrap; }
        .md-new-panel .field { display:flex; flex-direction:column; gap:4px; }
        .md-new-panel .field label { font-size:11px; color:var(--ink-3); text-transform:uppercase; letter-spacing:0.06em; }
        .md-new-panel .actions { display:flex; gap:8px; margin-top:12px; }
        .md-toast { position:fixed; bottom:20px; right:20px; background:var(--ink-0); color:#fff; padding:10px 16px; border-radius:var(--r-3); font-size:12px; z-index:999; box-shadow:var(--shadow-pop); }
      `}</style>

      {toast && <div className="md-toast">{toast}</div>}

      <div className="md">
        <div style={{display:'flex',alignItems:'baseline',gap:12,marginBottom:12}}>
          <h1 style={{margin:0,fontSize:22,letterSpacing:'-0.015em'}}>SKU master</h1>
          <span className="mono t-xs muted">{skus.filter(s=>s.active).length} ACTIVE · {skus.filter(s=>!s.active).length} INACTIVE</span>
          <div style={{marginLeft:'auto',display:'flex',gap:8}}>
            <button className="btn btn-sm" onClick={exportCsv}><Icon name="external" size={12}/> Export CSV</button>
            <button className="btn btn-sm" disabled title="No ERP push endpoint — ERP pushes to /hooks/erp"><Icon name="repeat" size={12}/> Sync with ERP</button>
            <button className="btn btn-sm btn-primary" onClick={() => setShowNewSku(v => !v)}><Icon name="plus" size={12}/> New SKU</button>
          </div>
        </div>

        {showNewSku && (
          <div className="md-new-panel">
            <h3>New SKU</h3>
            <form onSubmit={handleCreateSku}>
              <div className="fields">
                <div className="field">
                  <label>SKU Code *</label>
                  <input className="input" style={{width:140}} required value={newSku.sku_code} onChange={e => setNewSku(v=>({...v,sku_code:e.target.value}))} placeholder="e.g. SKU-100"/>
                </div>
                <div className="field">
                  <label>Description</label>
                  <input className="input" style={{width:220}} value={newSku.description} onChange={e => setNewSku(v=>({...v,description:e.target.value}))} placeholder="Product description"/>
                </div>
                <div className="field">
                  <label>Barcode</label>
                  <input className="input" style={{width:160}} value={newSku.barcode} onChange={e => setNewSku(v=>({...v,barcode:e.target.value}))} placeholder="EAN / UPC"/>
                </div>
                <div className="field">
                  <label>Category</label>
                  <select className="input" value={newSku.category} onChange={e => setNewSku(v=>({...v,category:e.target.value}))}>
                    <option value="finished_goods">Finished goods</option>
                    <option value="raw_material">Raw material</option>
                    <option value="packaging">Packaging</option>
                    <option value="consumable">Consumable</option>
                  </select>
                </div>
                <div className="field">
                  <label>Unit</label>
                  <select className="input" value={newSku.unit_type} onChange={e => setNewSku(v=>({...v,unit_type:e.target.value}))}>
                    <option value="each">Each</option>
                    <option value="box">Box</option>
                    <option value="pallet">Pallet</option>
                    <option value="kg">kg</option>
                  </select>
                </div>
              </div>
              <div className="actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Creating…' : 'Create SKU'}</button>
                <button type="button" className="btn btn-sm" onClick={() => setShowNewSku(false)}>Cancel</button>
              </div>
            </form>
          </div>
        )}

        <div className="md-tools">
          <div style={{display:'flex',alignItems:'center',gap:6,padding:'0 10px',height:30,border:'1px solid var(--line-2)',borderRadius:'var(--r-2)',background:'var(--paper)',width:320}}>
            <Icon name="search" size={13} color="var(--ink-3)"/>
            <input className="input" style={{border:0,background:'transparent',width:'100%',padding:0,height:28}} placeholder="SKU code, barcode, description…" value={search} onChange={e=>setSearch(e.target.value)}/>
          </div>
        </div>

        <div className="md-wrap">
          <table className="tbl">
            <thead>
              <tr>
                {/* TODO: bulk select not implemented */}
                <th style={{width:30}}><input type="checkbox" className="cbx" checked={false} onChange={() => {}}/></th>
                <th>SKU code</th>
                <th>Barcode</th>
                <th>Description</th>
                <th>Category</th>
                <th>Tracking</th>
                <th>Unit</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={10} style={{padding:0,border:0}}><SkeletonTable cols={8} rows={6} /></td></tr>}
              {!loading && filtered.length === 0 && <tr><td colSpan={10} style={{textAlign:'center',padding:24,color:'var(--ink-3)'}}>No SKUs found</td></tr>}
              {filtered.map(r => (
                <tr key={r.id}>
                  <td><input type="checkbox" className="cbx"/></td>
                  <td className="mono"><strong>{r.sku_code}</strong></td>
                  <td className="mono muted">{r.barcode ?? '—'}</td>
                  <td>{r.description ?? '—'}</td>
                  <td><span className="chip chip-gray">{r.category}</span></td>
                  <td><span className="mono t-xs muted">{r.tracking}</span></td>
                  <td className="mono muted">{r.unit_type}</td>
                  <td><span className={`chip chip-${r.active?'green':'gray'}`}><span className="dot"/>{r.active?'ACTIVE':'INACTIVE'}</span></td>
                  <td><Icon name="chev-r" size={14} color="var(--ink-3)"/></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </SupervisorShell>
  );
}
