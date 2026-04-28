'use client';

import { useState, useEffect } from 'react';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch, invalidateCache } from '@/lib/api';
import { SkeletonTable } from '@/components/ui/Skeleton';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  active: boolean;
}

interface LocationRow {
  id: string;
  zone: string;
  bin_code: string;
  active: boolean;
  warehouse_id: string;
}

const ROLE_COLOR: Record<string, string> = {
  admin: 'amber',
  supervisor: 'blue',
  worker: 'gray',
};

export default function UsersZonesScreen() {
  const [tab, setTab] = useState<'users' | 'zones'>('users');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newUser, setNewUser] = useState({ name: '', email: '', role: 'user', password: '' });
  const [editUser, setEditUser] = useState<any>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editZone, setEditZone] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  function showToast(msg: string) { setToast(msg); setTimeout(() => setToast(null), 3000); }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!newUser.email.trim() || !newUser.name.trim() || !newUser.password) return;
    setSaving(true);
    try {
      await apiFetch('/users', { method: 'POST', body: JSON.stringify({ email: newUser.email.trim(), name: newUser.name.trim(), role: newUser.role, password: newUser.password }) });
      invalidateCache('/users');
      const r = await apiFetch<{ data: UserRow[] }>('/users', { skipCache: true });
      setUsers(r.data);
      setShowNew(false);
      setNewUser({ name: '', email: '', role: 'user', password: '' });
      showToast(`User ${newUser.name.trim()} created`);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to create user');
    } finally {
      setSaving(false);
    }
  }

  function exportUsersCsv() {
    const header = 'Name,Email,Role,Active';
    const rows = filteredUsers.map(u => [u.name, u.email, u.role, u.active ? 'Yes' : 'No'].map(v => `"${v}"`).join(','));
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `users-${new Date().toISOString().slice(0,10)}.csv`; a.click();
  }

  useEffect(() => {
    setLoading(true);
    if (tab === 'users') {
      apiFetch<{ data: UserRow[] }>('/users')
        .then(r => setUsers(r.data))
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      apiFetch<{ data: LocationRow[] }>('/locations')
        .then(r => setLocations(r.data))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [tab, refresh]);

  const filteredUsers = users.filter(u =>
    !search ||
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase()) ||
    u.role.toLowerCase().includes(search.toLowerCase())
  );

  const filteredLocs = locations.filter(l =>
    !search ||
    l.bin_code.toLowerCase().includes(search.toLowerCase()) ||
    l.zone.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <SupervisorShell
      active="users"
      breadcrumbs={['Cedar Falls DC', 'Users & Zones']}
      subnav={[
        { label: 'Users', active: tab === 'users' },
        { label: 'Zones & Locations', active: tab === 'zones' },
      ]}
    >
      <style>{`
        .uz { padding:20px 24px 60px; max-width:1400px; }
        .uz-tools { display:flex; gap:8px; align-items:center; margin-bottom:12px; }
        .uz-wrap { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); overflow-x:auto; }
        .uz-tab-bar { display:flex; gap:4px; margin-bottom:16px; border-bottom:1px solid var(--line); }
        .uz-tab { padding:6px 14px; font-size:13px; color:var(--ink-2); cursor:pointer; border:none; background:none; border-bottom:2px solid transparent; margin-bottom:-1px; }
        .uz-tab[data-active="1"] { color:var(--ink-0); font-weight:500; border-bottom-color:var(--amber); }
        .uz-new-panel { background:var(--surface); border:1px solid var(--line); border-radius:var(--r-3); padding:16px; margin-bottom:14px; }
        .uz-new-panel h3 { margin:0 0 12px; font-size:13px; font-weight:600; }
        .uz-new-panel .fields { display:flex; gap:10px; flex-wrap:wrap; }
        .uz-new-panel .field { display:flex; flex-direction:column; gap:4px; }
        .uz-new-panel .field label { font-size:11px; color:var(--ink-3); text-transform:uppercase; letter-spacing:0.06em; }
        .uz-new-panel .actions { display:flex; gap:8px; margin-top:12px; }
        .uz-toast { position:fixed; bottom:20px; right:20px; background:var(--ink-0); color:#fff; padding:10px 16px; border-radius:var(--r-3); font-size:12px; z-index:999; box-shadow:var(--shadow-pop); }
      `}</style>

      {toast && <div className="uz-toast">{toast}</div>}

      <div className="uz">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 16 }}>
          <h1 style={{ margin: 0, fontSize: 22, letterSpacing: '-0.015em' }}>
            {tab === 'users' ? 'Users' : 'Zones & Locations'}
          </h1>
          <span className="mono t-xs muted">
            {tab === 'users'
              ? `${users.filter(u => u.active).length} ACTIVE`
              : `${locations.filter(l => l.active).length} ACTIVE`}
          </span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            {tab === 'users' && (
              <button className="btn btn-sm" onClick={exportUsersCsv}><Icon name="external" size={12}/> Export CSV</button>
            )}
            <button className="btn btn-sm btn-primary" onClick={() => setShowNew(v => !v)}>
              <Icon name="plus" size={12} /> {tab === 'users' ? 'New user' : 'New location'}
            </button>
          </div>
        </div>

        {showNew && tab === 'users' && (
          <div className="uz-new-panel">
            <h3>New User</h3>
            <form onSubmit={handleCreateUser}>
              <div className="fields">
                <div className="field">
                  <label>Full name *</label>
                  <input className="input" style={{width:180}} required value={newUser.name} onChange={e=>setNewUser(v=>({...v,name:e.target.value}))} placeholder="Jane Smith"/>
                </div>
                <div className="field">
                  <label>Email *</label>
                  <input className="input" style={{width:220}} type="email" required value={newUser.email} onChange={e=>setNewUser(v=>({...v,email:e.target.value}))} placeholder="jane@example.com"/>
                </div>
                <div className="field">
                  <label>Role</label>
                  <select className="input" value={newUser.role} onChange={e=>setNewUser(v=>({...v,role:e.target.value}))}>
                    <option value="user">Worker</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div className="field">
                  <label>Password *</label>
                  <input className="input" style={{width:160}} type="password" required value={newUser.password} onChange={e=>setNewUser(v=>({...v,password:e.target.value}))} placeholder="Temp password"/>
                </div>
              </div>
              <div className="actions">
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>{saving ? 'Creating…' : 'Create User'}</button>
                <button type="button" className="btn btn-sm" onClick={() => setShowNew(false)}>Cancel</button>
              </div>
            </form>
          </div>
        )}

        {showNew && tab === 'zones' && (
          <div className="uz-new-panel">
            <h3>New Location</h3>
            <p style={{margin:0,fontSize:12,color:'var(--ink-3)'}}>Use the API or ERP integration to bulk-create locations. Single location creation coming soon.</p>
            <div className="actions"><button type="button" className="btn btn-sm" onClick={() => setShowNew(false)}>Close</button></div>
          </div>
        )}

        <div className="uz-tab-bar">
          <button className="uz-tab" data-active={tab === 'users' ? '1' : '0'} onClick={() => { setTab('users'); setSearch(''); }}>
            Users
          </button>
          <button className="uz-tab" data-active={tab === 'zones' ? '1' : '0'} onClick={() => { setTab('zones'); setSearch(''); }}>
            Zones & Locations
          </button>
        </div>

        <div className="uz-tools">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '0 10px', height: 30, border: '1px solid var(--line-2)', borderRadius: 'var(--r-2)', background: 'var(--paper)', width: 300 }}>
            <Icon name="search" size={13} color="var(--ink-3)" />
            <input
              className="input"
              style={{ border: 0, background: 'transparent', width: '100%', padding: 0, height: 28 }}
              placeholder={tab === 'users' ? 'Name, email, role…' : 'Bin code, zone…'}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="uz-wrap">
          {tab === 'users' ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={5} style={{padding:0,border:0}}><SkeletonTable cols={4} rows={8} /></td></tr>}
                {!loading && filteredUsers.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--ink-3)' }}>No users found</td></tr>}
                {filteredUsers.map(u => (
                  <tr key={u.id} style={{cursor:'pointer'}} onClick={() => {
                    setEditUser(u);
                    setEditName(u.name);
                    setEditRole(u.role);
                    setEditZone((u as any).zone ?? '');
                    setEditActive(u.active);
                    setEditError(null);
                  }}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--ink-1)', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 600, fontFamily: 'var(--font-mono)', flexShrink: 0 }}>
                          {u.name.slice(0, 2).toUpperCase()}
                        </div>
                        <strong>{u.name}</strong>
                      </div>
                    </td>
                    <td className="mono muted">{u.email}</td>
                    <td><span className={`chip chip-${ROLE_COLOR[u.role] ?? 'gray'}`}>{u.role.toUpperCase()}</span></td>
                    <td><span className={`chip chip-${u.active ? 'green' : 'gray'}`}><span className="dot" />{u.active ? 'ACTIVE' : 'INACTIVE'}</span></td>
                    <td><Icon name="chev-r" size={14} color="var(--ink-3)" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>Bin code</th>
                  <th>Zone</th>
                  <th>Status</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={4} style={{padding:0,border:0}}><SkeletonTable cols={4} rows={8} /></td></tr>}
                {!loading && filteredLocs.length === 0 && <tr><td colSpan={4} style={{ textAlign: 'center', padding: 24, color: 'var(--ink-3)' }}>No locations found</td></tr>}
                {filteredLocs.map(l => (
                  <tr key={l.id}>
                    <td className="mono"><strong>{l.bin_code}</strong></td>
                    <td><span className="chip chip-gray">{l.zone}</span></td>
                    <td><span className={`chip chip-${l.active ? 'green' : 'gray'}`}><span className="dot" />{l.active ? 'ACTIVE' : 'INACTIVE'}</span></td>
                    <td><Icon name="chev-r" size={14} color="var(--ink-3)" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {editUser && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.45)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={() => setEditUser(null)}>
          <div style={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'var(--r-3)',padding:24,minWidth:360,maxWidth:480,width:'100%'}}
            onClick={e => e.stopPropagation()}>
            <h2 style={{margin:'0 0 16px',fontSize:16}}>Edit user</h2>
            <div style={{display:'flex',flexDirection:'column',gap:12}}>
              <label style={{fontSize:12,color:'var(--ink-2)'}}>Name
                <input className="input" value={editName} onChange={e => setEditName(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4,boxSizing:'border-box'}}/>
              </label>
              <label style={{fontSize:12,color:'var(--ink-2)'}}>Role
                <select className="input" value={editRole} onChange={e => setEditRole(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4}}>
                  <option value="admin">Admin</option>
                  <option value="supervisor">Supervisor</option>
                  <option value="user">User</option>
                </select>
              </label>
              <label style={{fontSize:12,color:'var(--ink-2)'}}>Zone (optional)
                <input className="input" value={editZone} onChange={e => setEditZone(e.target.value)}
                  style={{display:'block',width:'100%',marginTop:4,boxSizing:'border-box'}}/>
              </label>
              <label style={{fontSize:12,color:'var(--ink-2)',display:'flex',alignItems:'center',gap:8}}>
                <input type="checkbox" checked={editActive} onChange={e => setEditActive(e.target.checked)}/>
                Active
              </label>
            </div>
            {editError && <div style={{color:'var(--red-ink)',fontSize:12,marginTop:8}}>{editError}</div>}
            <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:20}}>
              <button className="btn btn-sm" onClick={() => setEditUser(null)}>Cancel</button>
              <button className="btn btn-sm btn-primary" disabled={saving} onClick={async () => {
                setSaving(true);
                setEditError(null);
                try {
                  await apiFetch(`/users/${editUser.id}`, {
                    method: 'PATCH',
                    headers: {'Content-Type':'application/json'},
                    body: JSON.stringify({
                      name: editName,
                      role: editRole,
                      zone: editZone || null,
                      active: editActive,
                    }),
                  });
                  setEditUser(null);
                  invalidateCache('/users');
                  setRefresh(r => r + 1);
                } catch (err: unknown) {
                  setEditError(err instanceof Error ? err.message : 'Failed to update');
                } finally {
                  setSaving(false);
                }
              }}>{saving ? 'Saving\u2026' : 'Save'}</button>
            </div>
          </div>
        </div>
      )}

    </SupervisorShell>
  );
}
