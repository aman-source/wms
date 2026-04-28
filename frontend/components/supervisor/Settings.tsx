'use client';

import { useState, useEffect } from 'react';
import SupervisorShell from './Shell';
import { apiFetch } from '@/lib/api';
import { SkeletonBlock } from '@/components/ui/Skeleton';

interface MeResponse {
  user_id: string;
  tenant_id: string;
  role: string;
}

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  active: boolean;
}

type Tab = 'general' | 'warehouses' | 'integrations' | 'security' | 'rules';

interface BusinessRules {
  fifo_enabled: boolean;
  low_stock_threshold: number;
  picking_strategy: 'single' | 'batch' | 'wave';
  putaway_strategy: 'zone_match' | 'nearest_empty' | 'default_zone';
  max_failed_logins: number;
}

export default function SettingsScreen() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('general');

  // Business rules
  const [rules, setRules] = useState<BusinessRules>({
    fifo_enabled: true, low_stock_threshold: 10, picking_strategy: 'single',
    putaway_strategy: 'zone_match', max_failed_logins: 5,
  });
  const [rulesLoaded, setRulesLoaded] = useState(false);
  const [savingRules, setSavingRules] = useState(false);

  // Warehouse editing
  const [editingWh, setEditingWh] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch<MeResponse>('/auth/me'),
      apiFetch<{ data: WarehouseRow[] }>('/warehouses'),
    ])
      .then(([m, w]) => { setMe(m); setWarehouses(w.data); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (tab === 'rules' && !rulesLoaded) {
      apiFetch<{ rules: BusinessRules }>('/admin/rules')
        .then(r => { setRules(r.rules); setRulesLoaded(true); })
        .catch(() => setRulesLoaded(true));
    }
  }, [tab, rulesLoaded]);

  async function saveRules() {
    setSavingRules(true);
    try {
      await apiFetch('/admin/rules', { method: 'PATCH', body: JSON.stringify(rules) });
    } catch { /* silently handle */ }
    finally { setSavingRules(false); }
  }

  function startEdit(wh: WarehouseRow) {
    setEditingWh(wh.id);
    setEditName(wh.name);
    setEditAddress(wh.address || '');
  }

  async function saveWarehouse() {
    if (!editingWh) return;
    setSaving(true);
    try {
      await apiFetch(`/warehouses/${editingWh}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editName, address: editAddress || null }),
      });
      setWarehouses(prev => prev.map(w =>
        w.id === editingWh ? { ...w, name: editName, address: editAddress || null } : w
      ));
      setEditingWh(null);
    } catch { /* silently handle */ }
    finally { setSaving(false); }
  }

  return (
    <SupervisorShell
      active="settings"
      breadcrumbs={['Cedar Falls DC', 'Settings']}
      subnav={[
        { label: 'General',      active: tab === 'general',      onClick: () => setTab('general') },
        { label: 'Warehouses',   active: tab === 'warehouses',   onClick: () => setTab('warehouses') },
        { label: 'Integrations', active: tab === 'integrations', onClick: () => setTab('integrations') },
        { label: 'Security',     active: tab === 'security',     onClick: () => setTab('security') },
        { label: 'Business Rules', active: tab === 'rules',    onClick: () => setTab('rules') },
      ]}
    >
      <style>{`
        .cfg { padding:20px 24px 60px; max-width:800px; }
        .cfg-section { margin-bottom:28px; }
        .cfg-card { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); overflow:hidden; }
        .cfg-row { display:flex; align-items:center; padding:14px 18px; border-bottom:1px solid var(--line); gap:16px; }
        .cfg-row:last-child { border-bottom:none; }
        .cfg-row .lbl { font-size:13px; font-weight:500; min-width:160px; }
        .cfg-row .val { font-size:13px; color:var(--ink-2); font-family:var(--font-mono); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
        .cfg-row .act { margin-left:auto; }
        .cfg-head { padding:12px 18px; border-bottom:1px solid var(--line); font-size:11px; font-weight:600; letter-spacing:0.08em; text-transform:uppercase; color:var(--ink-3); background:var(--paper-2); }
        .cfg-edit-row { padding:14px 18px; border-bottom:1px solid var(--line); }
        .cfg-edit-row label { display:block; font-size:11px; font-weight:500; color:var(--ink-3); margin-bottom:4px; }
        .cfg-edit-row .input { width:100%; height:30px; font-size:12px; margin-bottom:8px; }
        .cfg-edit-actions { display:flex; gap:8px; justify-content:flex-end; margin-top:4px; }
        .cfg-note { font-size:12px; color:var(--ink-3); padding:10px 18px; border-bottom:1px solid var(--line); background:var(--paper-2); }
      `}</style>
      <div className="cfg">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 24 }}>
          <h1 style={{ margin: 0, fontSize: 22, letterSpacing: '-0.015em' }}>Settings</h1>
        </div>

        {/* ── General tab ── */}
        {tab === 'general' && (
          <>
            <div className="cfg-section">
              <div className="cfg-card">
                <div className="cfg-head">Account</div>
                <div className="cfg-row">
                  <span className="lbl">User ID</span>
                  <span className="val">{me?.user_id?.slice(0, 16) ?? '\u2014'}\u2026</span>
                </div>
                <div className="cfg-row">
                  <span className="lbl">Tenant ID</span>
                  <span className="val">{me?.tenant_id?.slice(0, 16) ?? '\u2014'}\u2026</span>
                </div>
                <div className="cfg-row">
                  <span className="lbl">Role</span>
                  <span className="val">{me?.role ?? '\u2014'}</span>
                </div>
              </div>
            </div>

            <div className="cfg-section">
              <div className="cfg-card">
                <div className="cfg-head">System</div>
                <div className="cfg-row">
                  <span className="lbl">API endpoint</span>
                  <span className="val">{process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:9102'}</span>
                </div>
                <div className="cfg-row">
                  <span className="lbl">Frontend version</span>
                  <span className="val">0.1.0</span>
                </div>
                <div className="cfg-row">
                  <span className="lbl">Auth</span>
                  <span className="val">JWT HS256</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ── Warehouses tab ── */}
        {tab === 'warehouses' && (
          <div className="cfg-section">
            <div className="cfg-card">
              <div className="cfg-head">Warehouses ({warehouses.length})</div>
              {loading && (
                <div className="cfg-row" style={{ display: 'block', padding: '14px 18px' }}><SkeletonBlock rows={3} /></div>
              )}
              {!loading && warehouses.length === 0 && (
                <div className="cfg-row"><span className="val">No warehouses configured</span></div>
              )}
              {warehouses.map(w => (
                editingWh === w.id ? (
                  <div key={w.id} className="cfg-edit-row">
                    <label>Name</label>
                    <input className="input" value={editName} onChange={e => setEditName(e.target.value)} />
                    <label>Address</label>
                    <input className="input" value={editAddress} onChange={e => setEditAddress(e.target.value)} placeholder="Address" />
                    <div className="cfg-edit-actions">
                      <button className="btn btn-sm" onClick={() => setEditingWh(null)}>Cancel</button>
                      <button className="btn btn-sm btn-primary" disabled={saving} onClick={saveWarehouse}>
                        {saving ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="cfg-row" key={w.id}>
                    <div>
                      <div style={{ fontWeight: 500, fontSize: 13 }}>{w.name}</div>
                      <div className="mono muted" style={{ fontSize: 11 }}>{w.code} &middot; {w.address ?? 'No address'}</div>
                    </div>
                    <span className={`chip chip-${w.active ? 'green' : 'gray'}`} style={{ marginLeft: 'auto', marginRight: 8 }}>
                      <span className="dot" />{w.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                    <button className="btn btn-sm" onClick={() => startEdit(w)}>Edit</button>
                  </div>
                )
              ))}
            </div>
          </div>
        )}

        {/* ── Integrations tab ── */}
        {tab === 'integrations' && (
          <div className="cfg-section">
            <div className="cfg-card">
              <div className="cfg-head">ERP Integration</div>
              <div className="cfg-row">
                <span className="lbl">Endpoint URL</span>
                <span className="val">{process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:9102'}/erp</span>
              </div>
              <div className="cfg-row">
                <span className="lbl">Status</span>
                <span className="chip chip-amber" style={{ margin: 0 }}>
                  <span className="dot" />MOCK MODE
                </span>
              </div>
              <div className="cfg-row">
                <span className="lbl">Last sync</span>
                <span className="val">\u2014 (no syncs recorded)</span>
              </div>
              <div className="cfg-note">
                ERP integration is in mock mode. Configure a live endpoint in the environment to enable real-time sync.
              </div>
            </div>
          </div>
        )}

        {/* ── Security tab ── */}
        {tab === 'security' && (
          <div className="cfg-section">
            <div className="cfg-card">
              <div className="cfg-head">Authentication &amp; Security</div>
              <div className="cfg-row">
                <span className="lbl">Password policy</span>
                <span className="val">Minimum 8 characters</span>
              </div>
              <div className="cfg-row">
                <span className="lbl">Account lockout</span>
                <span className="val">After 5 failed attempts</span>
              </div>
              <div className="cfg-row">
                <span className="lbl">Session timeout</span>
                <span className="val">24 hours (JWT expiry)</span>
              </div>
              <div className="cfg-row">
                <span className="lbl">Auth method</span>
                <span className="val">JWT HS256 (httpOnly cookie)</span>
              </div>
              <div className="cfg-row">
                <span className="lbl">Multi-factor auth</span>
                <span className="val">Not configured</span>
              </div>
              <div className="cfg-note">
                Security settings are system-level and managed through environment configuration. Contact your administrator to make changes.
              </div>
            </div>
          </div>
        )}

        {/* ── Business Rules tab ── */}
        {tab === 'rules' && (
          <div style={{display:'flex',flexDirection:'column',gap:16}}>
            <div className="panel">
              <div className="panel-hd"><h3>Inventory Rules</h3></div>
              <div className="panel-body" style={{display:'flex',flexDirection:'column',gap:12}}>
                <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13}}>
                  <input type="checkbox" checked={rules.fifo_enabled}
                    onChange={e => setRules({...rules, fifo_enabled: e.target.checked})}/>
                  FIFO allocation enabled
                </label>
                <label style={{fontSize:13}}>Low stock threshold
                  <input className="input" type="number" value={rules.low_stock_threshold}
                    onChange={e => setRules({...rules, low_stock_threshold: Number(e.target.value)})}
                    style={{width:80,marginLeft:8}}/>
                </label>
              </div>
            </div>

            <div className="panel">
              <div className="panel-hd"><h3>Picking Strategy</h3></div>
              <div className="panel-body" style={{display:'flex',flexDirection:'column',gap:8}}>
                {(['single','batch','wave'] as const).map(s => (
                  <label key={s} style={{display:'flex',alignItems:'center',gap:8,fontSize:13,padding:'6px 0'}}>
                    <input type="radio" name="picking" checked={rules.picking_strategy === s}
                      onChange={() => setRules({...rules, picking_strategy: s})}/>
                    <div>
                      <div style={{fontWeight:500}}>
                        {s === 'single' ? 'Single order' : s === 'batch' ? 'Batch picking' : 'Wave picking'}
                      </div>
                      <div style={{fontSize:11,color:'var(--ink-3)'}}>
                        {s === 'single' ? 'One picker works one order at a time' :
                         s === 'batch' ? 'Picker handles multiple orders with overlapping SKUs' :
                         'Planned waves group orders for zone-optimised pick paths'}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            <div className="panel">
              <div className="panel-hd"><h3>Putaway Strategy</h3></div>
              <div className="panel-body">
                <select className="input" value={rules.putaway_strategy}
                  onChange={e => setRules({...rules, putaway_strategy: e.target.value as BusinessRules['putaway_strategy']})}>
                  <option value="zone_match">Zone match (SKU type → zone)</option>
                  <option value="nearest_empty">Nearest empty bin</option>
                  <option value="default_zone">Default zone fallback</option>
                </select>
              </div>
            </div>

            <div className="panel">
              <div className="panel-hd"><h3>Security</h3></div>
              <div className="panel-body">
                <label style={{fontSize:13}}>Max failed login attempts
                  <input className="input" type="number" value={rules.max_failed_logins}
                    onChange={e => setRules({...rules, max_failed_logins: Number(e.target.value)})}
                    style={{width:80,marginLeft:8}}/>
                </label>
              </div>
            </div>

            <button className="btn btn-primary" disabled={savingRules} onClick={saveRules}>
              {savingRules ? 'Saving...' : 'Save rules'}
            </button>
          </div>
        )}
      </div>
    </SupervisorShell>
  );
}
