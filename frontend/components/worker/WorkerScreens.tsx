'use client';
import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useParams } from 'next/navigation';
import { apiFetch, setToken, clearToken } from '@/lib/api';
import { SkeletonBlock, SkeletonLine } from '@/components/ui/Skeleton';

const W_INK = '#0f1113';
const W_AMBER = '#c4714a';
const W_AMBER_DEEP = '#8a3f1c';
const W_GREEN = '#2f7a3d';
const W_RED = '#b0382b';
const W_PAPER = '#f5f3ee';
const W_LINE = '#e1dccf';
const W_INK_MUTED = '#6a6455';

const wfont = {
  sans: '-apple-system, "SF Pro", system-ui, sans-serif',
  mono: '"JetBrains Mono", "SF Mono", ui-monospace, monospace',
};

const RESPONSIVE_CSS = `
.w-page{width:100%;min-height:100dvh;display:flex;flex-direction:column;box-sizing:border-box;overflow-y:auto;-webkit-overflow-scrolling:touch}
.w-page .w-inner{width:100%;max-width:640px;margin:0 auto;flex:1;display:flex;flex-direction:column;padding:0 16px;box-sizing:border-box;min-height:0}
@media(min-width:768px){.w-page .w-inner{padding:0 32px}}
@media(max-width:480px){.w-page .w-inner{padding:0 12px}}
.w-page .w-bottom{position:sticky;bottom:0;padding:12px 16px 24px;width:100%;max-width:640px;margin:0 auto;box-sizing:border-box}
@media(min-width:768px){.w-page .w-bottom{padding:16px 32px 32px}}
`;

const WPage = ({ children, dark }: { children: React.ReactNode; dark?: boolean }) => (
  <>
    <style>{RESPONSIVE_CSS}</style>
    <div className="w-page" style={{
      background: dark ? '#0a0b0d' : W_PAPER,
      fontFamily: wfont.sans,
      color: dark ? '#fff' : W_INK,
      WebkitFontSmoothing: 'antialiased',
    }}>
      <div className="w-inner">
        {children}
      </div>
    </div>
  </>
);

const WTop = ({ left, center, right, dark }: { left?: React.ReactNode; center?: string; right?: React.ReactNode; dark?: boolean }) => (
  <div style={{
    padding: '16px 0 12px',
    display: 'flex', alignItems: 'center', gap: 10,
    color: dark ? '#fff' : W_INK,
  }}>
    <div style={{minWidth: 40}}>{left}</div>
    <div style={{flex:1, textAlign:'center', fontFamily: wfont.mono, fontSize:12, letterSpacing:'0.1em', textTransform:'uppercase', color: dark ? 'rgba(255,255,255,0.55)' : W_INK_MUTED}}>{center}</div>
    <div style={{minWidth: 40, textAlign:'right'}}>{right}</div>
  </div>
);

const IconSmall = ({ d, size = 20, color = 'currentColor', sw = 2 }: { d: React.ReactNode; size?: number; color?: string; sw?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
const iClose = <IconSmall d={<><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></>}/>;
const iBack  = <IconSmall d={<><polyline points="15 18 9 12 15 6"/></>}/>;
const iMenu  = <IconSmall d={<><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></>}/>;
const iAlert = <IconSmall d={<><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></>}/>;
const iCheck = <IconSmall d={<><polyline points="20 6 9 17 4 12"/></>}/>;

// ─────────────────────────────────────────────────────────────
// 1. WORKER LOGIN
// ─────────────────────────────────────────────────────────────
export function WorkerLoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedWh, setSelectedWh] = useState('CF-01');

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await apiFetch<{ access_token: string }>('/auth/login', {
        method: 'POST', body: JSON.stringify({ email, password }),
      });
      setToken(res.access_token);
      document.cookie = `warden_warehouse=${selectedWh}; path=/; SameSite=Strict`;
      router.push('/queue');
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('423')) {
        setError('Account locked. Contact administrator.');
      } else {
        setError('Invalid credentials');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <WPage dark>
        <div style={{position:'absolute',inset:0,
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px),'+
            'linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize:'24px 24px', pointerEvents:'none'}}/>
        <WTop dark center="WARDEN · WORKER v1.4"/>

        <form onSubmit={handleLogin} style={{flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'0', position:'relative', maxWidth:440, margin:'0 auto', width:'100%', boxSizing:'border-box'}}>
          <div style={{width:64,height:64,borderRadius:14,background:W_AMBER,display:'grid',placeItems:'center',fontFamily:wfont.mono,fontSize:28,fontWeight:700,color:'#fff'}}>W</div>
          <div style={{fontSize:28,fontWeight:700,letterSpacing:'-0.02em',marginTop:24,textAlign:'center',lineHeight:1.1,color:'#fff'}}>Sign in</div>

          {error && <div style={{marginTop:12,padding:'8px 14px',background:'rgba(176,56,43,0.3)',borderRadius:8,fontSize:13,color:'#fca5a5',width:'100%',textAlign:'center'}}>{error}</div>}

          <input
            type="email" value={email} onChange={e=>setEmail(e.target.value)}
            placeholder="Email" required
            style={{marginTop:28,width:'100%',height:52,borderRadius:12,border:'1px solid rgba(255,255,255,0.15)',background:'rgba(255,255,255,0.08)',color:'#fff',fontSize:16,padding:'0',fontFamily:wfont.sans}}
          />
          <input
            type="password" value={password} onChange={e=>setPassword(e.target.value)}
            placeholder="Password" required
            style={{marginTop:10,width:'100%',height:52,borderRadius:12,border:'1px solid rgba(255,255,255,0.15)',background:'rgba(255,255,255,0.08)',color:'#fff',fontSize:16,padding:'0',fontFamily:wfont.sans}}
          />

          <div style={{marginTop:14,width:'100%',display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
            {[{code:'CF-01',name:'Cedar Falls DC'},{code:'BR-02',name:'Brookside X-dock'}].map(wh=>(
              <div key={wh.code} onClick={()=>setSelectedWh(wh.code)} style={{
                padding:'10px 12px',borderRadius:10,cursor:'pointer',
                border: selectedWh===wh.code ? '1.5px solid '+W_AMBER : '1px solid rgba(255,255,255,0.15)',
                background: selectedWh===wh.code ? 'rgba(196,113,74,0.15)' : 'rgba(255,255,255,0.05)',
              }}>
                <div style={{fontFamily:wfont.mono,fontSize:11,letterSpacing:'0.04em',color:'rgba(255,255,255,0.55)'}}>{wh.code}</div>
                <div style={{fontSize:13,color:'#fff',marginTop:2,fontWeight:500}}>{wh.name}</div>
              </div>
            ))}
          </div>

          <button type="submit" disabled={loading} style={{
            marginTop:20, height:56, padding:'0 24px', borderRadius:12,
            background: loading ? 'rgba(196,113,74,0.5)' : W_AMBER, border:'none', color:'#fff',
            fontFamily:wfont.sans, fontSize:17, fontWeight:600, cursor:'pointer', width:'100%',
          }}>{loading ? 'Signing in…' : 'Sign in →'}</button>
        </form>

        <div style={{padding:'16px 0 36px',textAlign:'center',fontFamily:wfont.mono,fontSize:11,color:'rgba(255,255,255,0.35)',letterSpacing:'0.06em'}}>
          CEDAR FALLS DC · v1.4
        </div>
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 2. TASK QUEUE
// ─────────────────────────────────────────────────────────────
function TaskCard({ kind, id, sku, desc, qty, loc, to, pri, state = 'next', onClick }: { kind: string; id: string; sku: string; desc: string; qty: number | string; loc: string; to?: string; pri?: string; state?: string; onClick?: () => void }) {
  const kc: Record<string, {c:string;bg:string}> = {
    PICK: {c:'#2d5a87', bg:'#dbe5f0'}, PUTAWAY:{c:'#3f7a4a', bg:'#e2ebdd'},
    PACK:{c:'#6b4d8a', bg:'#e6dff0'}, SHIP:{c:'#c4714a', bg:'#f6e8dd'},
    COUNT:{c:'#8a7a3a', bg:'#eee5c7'},
  };
  const { c, bg } = kc[kind] ?? { c: '#555', bg: '#eee' };
  return (
    <div onClick={onClick} style={{
      background:'#fff', border:`1px solid ${W_LINE}`, borderRadius:16, padding:16,
      marginBottom:10, position:'relative', cursor: onClick ? 'pointer' : 'default',
      boxShadow: state==='next' ? '0 4px 16px rgba(30,26,20,0.06), 0 1px 0 rgba(30,26,20,0.04)' : 'none',
      borderLeftWidth: state==='next' ? 4 : 1,
      borderLeftColor: state==='next' ? c : W_LINE,
    }}>
      <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:10}}>
        <span style={{
          fontFamily:wfont.mono, fontSize:11, fontWeight:600, letterSpacing:'0.06em',
          color:c, background:bg, padding:'3px 8px', borderRadius:4,
        }}>{kind}</span>
        {pri==='URG' && <span style={{fontFamily:wfont.mono,fontSize:11,fontWeight:600,letterSpacing:'0.06em',color:W_RED,background:'#f3dcd7',padding:'3px 8px',borderRadius:4}}>URGENT</span>}
        <span style={{marginLeft:'auto',fontFamily:wfont.mono,fontSize:11,color:W_INK_MUTED}}>{id}</span>
      </div>
      <div style={{fontSize:22,fontWeight:700,letterSpacing:'-0.015em',fontFamily:wfont.mono,color:W_INK,lineHeight:1.1}}>{sku}</div>
      <div style={{fontSize:13,color:W_INK_MUTED,marginTop:2}}>{desc}</div>
      <div style={{display:'flex',gap:14,marginTop:14,paddingTop:12,borderTop:'1px dashed '+W_LINE}}>
        <div style={{flex:1}}>
          <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_INK_MUTED,textTransform:'uppercase'}}>Qty</div>
          <div style={{fontFamily:wfont.mono,fontSize:22,fontWeight:700,color:W_INK,lineHeight:1}}>{qty}</div>
        </div>
        <div style={{flex:1.5}}>
          <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_INK_MUTED,textTransform:'uppercase'}}>{to ? 'From → To' : 'From'}</div>
          <div style={{fontFamily:wfont.mono,fontSize:16,fontWeight:600,color:W_INK,lineHeight:1.2,marginTop:2}}>
            {loc}{to && <><span style={{color:W_INK_MUTED,margin:'0 4px'}}>→</span>{to}</>}
          </div>
        </div>
      </div>
    </div>
  );
}

interface WTask { id: string; task_type: string; status: string; zone: string|null; sku_id: string|null; sku_code: string|null; from_location_id: string|null; from_bin_code: string|null; to_location_id: string|null; to_bin_code: string|null; quantity: number|null; priority: number; }

export function WorkerQueueScreen() {
  const router = useRouter();
  const [tasks, setTasks] = useState<WTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [claimTypes, setClaimTypes] = useState<string[]>([]);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [stats, setStats] = useState<{completed_today:number;picks_per_hour:number;exceptions_today:number;avg_completion_minutes:number}|null>(null);
  const [activeTab, setActiveTab] = useState<'queue'|'history'>('queue');
  const [history, setHistory] = useState<WTask[]>([]);
  const [onBreak, setOnBreak] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ data: WTask[] }>('/tasks/me')
      .then(r => setTasks(r.data))
      .catch(() => {})
      .finally(() => setLoading(false));
    apiFetch<any>('/tasks/me/stats').then(setStats).catch(() => {});
  }, [refresh]);

  useEffect(() => {
    if (activeTab === 'history') {
      apiFetch<{data:WTask[]}>('/tasks/me/history').then(r => setHistory(r.data)).catch(() => {});
    }
  }, [activeTab]);

  const pending = tasks.filter(t => t.status === 'created' || t.status === 'assigned').length;
  const completed = tasks.filter(t => t.status === 'completed').length;
  const inProgress = tasks.filter(t => t.status === 'in_progress').length;

  const next = tasks.find(t => t.status === 'in_progress') ?? tasks.find(t => t.status === 'assigned' || t.status === 'created');
  const rest = tasks.filter(t => t !== next);

  function startTask(t: WTask) {
    router.push(`/task/${t.id}`);
  }

  return (
    <WPage>
        <WTop
          left={<div style={{width:40,height:40,borderRadius:10,background:W_INK,color:'#fff',display:'grid',placeItems:'center',fontFamily:wfont.mono,fontSize:13,fontWeight:600}}>W</div>}
          center={`ZONE ${next?.zone ?? 'ALL'} · ${tasks.length} TASKS`}
          right={<button style={{background:'transparent',border:'none',padding:'4px 8px',fontSize:11,fontFamily:wfont.mono,color:W_INK_MUTED,cursor:'pointer',letterSpacing:'0.04em'}} onClick={() => { clearToken(); router.push('/worker-login'); }}>LOGOUT</button>}
        />
        <div style={{padding:'12px 0 4px',display:'flex',alignItems:'center',justifyContent:'space-between'}}>
          <div style={{fontSize:28,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1.1}}>Queue</div>
          <button
            onClick={() => setOnBreak(b => !b)}
            style={{
              padding:'6px 14px',borderRadius:8,fontSize:12,fontWeight:600,
              border:'1.5px solid '+(onBreak ? W_AMBER : W_LINE),
              background: onBreak ? '#fef3cd' : '#fff',
              color: onBreak ? W_AMBER_DEEP : W_INK_MUTED,
              cursor:'pointer',fontFamily:wfont.mono,textTransform:'uppercase',letterSpacing:'0.05em',
            }}
          >{onBreak ? 'End Break' : 'Break'}</button>
        </div>

        {onBreak && (
          <div style={{margin:'0',padding:'8px 12px',borderRadius:8,background:'#fef3cd',border:'1px solid '+W_AMBER,color:W_AMBER_DEEP,fontSize:13,fontWeight:600,textAlign:'center'}}>
            You are on break
          </div>
        )}

        <div className="w-stats-grid" style={{display:'grid', gap:8, padding:'12px 0'}}>
          <style>{`.w-stats-grid{grid-template-columns:repeat(4,1fr)}@media(max-width:600px){.w-stats-grid{grid-template-columns:1fr 1fr}}`}</style>
          <div style={{background:'#fff',border:'1px solid '+W_LINE,borderRadius:8,padding:'10px 12px',textAlign:'center'}}>
            <div style={{fontSize:22,fontWeight:700,fontFamily:wfont.mono}}>{stats?.completed_today ?? completed}</div>
            <div style={{fontSize:11,color:W_INK_MUTED,textTransform:'uppercase',letterSpacing:'0.05em'}}>Completed</div>
          </div>
          <div style={{background:'#fff',border:'1px solid '+W_LINE,borderRadius:8,padding:'10px 12px',textAlign:'center'}}>
            <div style={{fontSize:22,fontWeight:700,fontFamily:wfont.mono}}>{stats?.picks_per_hour ?? 0}</div>
            <div style={{fontSize:11,color:W_INK_MUTED,textTransform:'uppercase',letterSpacing:'0.05em'}}>Picks/hr</div>
          </div>
          <div style={{background:'#fff',border:'1px solid '+W_LINE,borderRadius:8,padding:'10px 12px',textAlign:'center'}}>
            <div style={{fontSize:22,fontWeight:700,fontFamily:wfont.mono}}>{stats ? stats.avg_completion_minutes + 'min' : '—'}</div>
            <div style={{fontSize:11,color:W_INK_MUTED,textTransform:'uppercase',letterSpacing:'0.05em'}}>Avg Time</div>
          </div>
          <div style={{background:'#fff',border:'1px solid '+W_LINE,borderRadius:8,padding:'10px 12px',textAlign:'center'}}>
            <div style={{fontSize:22,fontWeight:700,fontFamily:wfont.mono,color:(stats?.exceptions_today??0)>0?W_RED:undefined}}>{stats?.exceptions_today ?? 0}</div>
            <div style={{fontSize:11,color:W_INK_MUTED,textTransform:'uppercase',letterSpacing:'0.05em'}}>Exceptions</div>
          </div>
        </div>

        {!onBreak && (
        <div style={{padding:'8px 0', display:'flex', flexDirection:'column', gap:8}}>
          <div style={{display:'flex', gap:6, flexWrap:'wrap'}}>
            {['pick','putaway','pack','ship','move','cycle_count'].map(t => (
              <button key={t}
                style={{
                  padding:'4px 10px', borderRadius:12, fontSize:12, fontFamily:wfont.mono,
                  border: claimTypes.includes(t) ? '1.5px solid '+W_INK : '1px solid '+W_LINE,
                  background: claimTypes.includes(t) ? W_INK : '#fff',
                  color: claimTypes.includes(t) ? '#fff' : W_INK_MUTED,
                  cursor:'pointer', textTransform:'uppercase',
                }}
                onClick={() => setClaimTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t])}
              >
                {t.replace('_',' ')}
              </button>
            ))}
          </div>
          <button
            style={{
              width:'100%', padding:'12px', borderRadius:8,
              background:W_INK, color:'#fff', fontSize:14, fontWeight:600,
              border:'none', cursor: claiming ? 'wait' : 'pointer',
              opacity: claiming ? 0.7 : 1,
            }}
            disabled={claiming}
            onClick={async () => {
              setClaiming(true);
              setClaimError(null);
              try {
                const res = await apiFetch<{task: any}>('/tasks/next/claim', {
                  method: 'POST',
                  headers: {'Content-Type':'application/json'},
                  body: JSON.stringify({ types: claimTypes.length > 0 ? claimTypes : ['pick','putaway','pack','ship','move','cycle_count'] }),
                });
                if (res.task) {
                  setRefresh(r => r + 1);
                } else {
                  setClaimError('No tasks available right now');
                }
              } catch {
                setClaimError('Failed to claim task');
              } finally {
                setClaiming(false);
              }
            }}
          >
            {claiming ? 'Claiming…' : 'Claim next task'}
          </button>
          {claimError && <div style={{color:W_RED,fontSize:12,textAlign:'center'}}>{claimError}</div>}
        </div>
        )}

        <div style={{display:'flex',gap:0,padding:'0',borderBottom:'1px solid '+W_LINE}}>
          <button style={{padding:'10px 16px',fontSize:13,fontWeight:activeTab==='queue'?600:400,borderBottom:activeTab==='queue'?'2px solid '+W_INK:'2px solid transparent',background:'none',border:'none',borderBottomStyle:'solid',cursor:'pointer',color:W_INK}}
            onClick={() => setActiveTab('queue')}>Queue</button>
          <button style={{padding:'10px 16px',fontSize:13,fontWeight:activeTab==='history'?600:400,borderBottom:activeTab==='history'?'2px solid '+W_INK:'2px solid transparent',background:'none',border:'none',borderBottomStyle:'solid',cursor:'pointer',color:W_INK}}
            onClick={() => setActiveTab('history')}>History</button>
        </div>

        <div style={{flex:1, overflow:'auto', padding:'12px 0 16px'}}>
          {activeTab === 'queue' && <>
          {loading && (
            <div style={{display:'flex',flexDirection:'column',gap:10}}>
              {[0,1,2].map(i => (
                <div key={i} style={{background:'#fff',border:'1px solid '+W_LINE,borderRadius:16,padding:16}}>
                  <SkeletonLine width="60%" height={18} />
                  <div style={{height:8}}/>
                  <SkeletonLine width="40%" />
                  <div style={{height:6}}/>
                  <SkeletonLine width="80%" />
                </div>
              ))}
            </div>
          )}
          {!loading && tasks.length === 0 && <div style={{padding:20,textAlign:'center',color:W_INK_MUTED,fontFamily:wfont.mono,fontSize:13}}>No tasks assigned</div>}
          {next && <>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase',color:W_INK_MUTED,padding:'4px 4px 8px'}}>NEXT · tap to start</div>
            <TaskCard kind={next.task_type.toUpperCase()} id={next.id.slice(0,8)} sku={next.sku_code ?? ('SKU-' + (next.sku_id?.slice(0,8) ?? '—'))} desc={`Zone ${next.zone??'—'}`} qty={next.quantity??'—'} loc={next.from_bin_code ?? ('BIN-' + (next.from_location_id?.slice(0,8) ?? '—'))} to={next.to_location_id?.slice(0,8)} pri={next.priority>=4?'URG':undefined} state="next" onClick={() => startTask(next)}/>
          </>}
          {rest.length > 0 && <>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',textTransform:'uppercase',color:W_INK_MUTED,padding:'14px 4px 8px'}}>UP NEXT</div>
            {rest.map(t => (
              <TaskCard key={t.id} kind={t.task_type.toUpperCase()} id={t.id.slice(0,8)} sku={t.sku_code ?? ('SKU-' + (t.sku_id?.slice(0,8) ?? '—'))} desc={`Zone ${t.zone??'—'}`} qty={t.quantity??'—'} loc={t.from_bin_code ?? ('BIN-' + (t.from_location_id?.slice(0,8) ?? '—'))} to={t.to_location_id?.slice(0,8)} onClick={() => startTask(t)}/>
            ))}
          </>}
          </>}
          {activeTab === 'history' && <>
            {history.length === 0 && <div style={{padding:20,textAlign:'center',color:W_INK_MUTED,fontFamily:wfont.mono,fontSize:13}}>No completed tasks in last 24h</div>}
            {history.map(t => (
              <div key={t.id} style={{background:'#fff',border:'1px solid '+W_LINE,borderRadius:12,padding:'12px 14px',marginBottom:8,display:'flex',alignItems:'center',gap:10}}>
                <div style={{flex:1}}>
                  <div style={{fontSize:13,fontWeight:600}}>{t.task_type.toUpperCase()} <span style={{fontFamily:wfont.mono,fontSize:11,color:W_INK_MUTED}}>#{t.id.slice(0,8)}</span></div>
                  <div style={{fontSize:12,color:W_INK_MUTED,marginTop:2}}>{t.sku_code ?? ('SKU-' + (t.sku_id?.slice(0,8) ?? '—'))} · Qty {t.quantity ?? '—'}</div>
                  {(t as any).completed_at && <div style={{fontSize:11,color:W_INK_MUTED,marginTop:2,fontFamily:wfont.mono}}>{new Date((t as any).completed_at).toLocaleTimeString()}</div>}
                </div>
                <div style={{
                  padding:'3px 10px',borderRadius:10,fontSize:11,fontWeight:600,textTransform:'uppercase',fontFamily:wfont.mono,
                  background: t.status === 'completed' ? '#e2ebdd' : '#f6e8dd',
                  color: t.status === 'completed' ? W_GREEN : W_AMBER,
                }}>{t.status === 'completed' ? 'Done' : 'Cancelled'}</div>
              </div>
            ))}
          </>}
        </div>

        {next && !onBreak && <div style={{
          marginTop:'auto',
          padding:'12px 0 24px',
        }}>
          <button onClick={() => startTask(next)} style={{
            width:'100%', height:60, borderRadius:14,
            background:W_INK, color:'#fff', border:'none',
            fontFamily:wfont.sans, fontSize:17, fontWeight:600, letterSpacing:'-0.01em',
            display:'flex', alignItems:'center', justifyContent:'center', gap:10, cursor:'pointer',
          }}>
            Start {next.id.slice(0,8)} · {next.task_type.toUpperCase()}
            <span style={{fontFamily:wfont.mono,fontSize:13,opacity:0.7}}>→</span>
          </button>
        </div>}
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 3. PUTAWAY
// ─────────────────────────────────────────────────────────────
function StepBar({ steps, current }: { steps: number[]; current: number }) {
  return (
    <div style={{display:'flex',gap:4,padding:'0 16px 16px'}}>
      {steps.map((_,i) => (
        <div key={i} style={{
          flex:1, height:4, borderRadius:2,
          background: i < current ? W_INK : i === current ? W_AMBER : W_LINE,
        }}/>
      ))}
    </div>
  );
}

function ScanTarget({ label, value, hint, state = 'ready' }: { label: string; value: string; hint?: string; state?: string }) {
  return (
    <div style={{
      margin:'0',
      background:'#fff', border:'2px solid '+W_LINE, borderRadius:16,
      padding:'18px 18px', position:'relative',
      borderColor: state==='matched' ? W_GREEN : state==='mismatch' ? W_RED : W_LINE,
    }}>
      <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:W_INK_MUTED,textTransform:'uppercase'}}>{label}</div>
      <div style={{fontFamily:wfont.mono,fontSize:28,fontWeight:700,color:W_INK,letterSpacing:'-0.01em',marginTop:4,lineHeight:1.1}}>{value}</div>
      {hint && <div style={{fontSize:13,color:W_INK_MUTED,marginTop:2}}>{hint}</div>}
      {state==='matched' && (
        <div style={{position:'absolute',top:14,right:14,width:28,height:28,borderRadius:'50%',background:W_GREEN,color:'#fff',display:'grid',placeItems:'center'}}>{iCheck}</div>
      )}
    </div>
  );
}

export function WorkerPutawayScreen() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const [task, setTask] = useState<WTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scannedBin, setScannedBin] = useState('');

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleException() {
    await apiFetch(`/tasks/${id}/exception`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'cant_place' }),
    }).catch((err) => { console.error(err); setError('Action failed. Please try again.'); return Promise.reject(err); });
    router.push('/queue');
  }

  const destBin = task?.to_location_id?.slice(0, 8) ?? '—';

  if (loading) return (
    <WPage>
        <WTop left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>} center="PUTAWAY · …"/>
        <div style={{padding:24,display:'flex',flexDirection:'column',gap:12}}>
          <SkeletonLine width="50%" height={20} />
          <SkeletonLine width="70%" />
          <SkeletonLine width="40%" />
          <SkeletonBlock rows={3} />
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop
          left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>}
          center={`PUTAWAY · ${task?.id?.slice(0,8) ?? '…'}`}
          right={<span style={{fontFamily:wfont.mono,fontSize:12,color:W_INK_MUTED}}>2/2</span>}
        />
        <StepBar steps={[1,2]} current={1}/>
        <div style={{padding:'4px 0 20px'}}>
          <div style={{fontSize:28,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1.1}}>Scan destination bin</div>
          <div style={{color:W_INK_MUTED,fontSize:14,marginTop:4}}>Place {task?.quantity ?? '—'} units into <span style={{fontFamily:wfont.mono,fontWeight:600,color:W_INK}}>{destBin}</span></div>
        </div>

        <div style={{margin:'0',height:240,borderRadius:16,background:W_INK,position:'relative',overflow:'hidden'}}>
          <div style={{position:'absolute',inset:0,
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px),'+
              'linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
            backgroundSize:'16px 16px'}}/>
          <div style={{position:'absolute',inset:'30% 20%',border:'2px solid '+W_AMBER,borderRadius:8}}/>
          <div style={{position:'absolute',left:'20%',right:'20%',top:'50%',height:2,background:W_AMBER,boxShadow:'0 0 18px '+W_AMBER}}/>
          <div style={{position:'absolute',bottom:12,left:0,right:0,textAlign:'center',fontFamily:wfont.mono,fontSize:11,letterSpacing:'0.1em',color:'rgba(255,255,255,0.7)'}}>POINT AT BIN LABEL</div>
        </div>

        <div style={{padding:'18px 0 0'}}>
          <ScanTarget label="EXPECTED BIN" value={destBin} hint="Zone B · Aisle 14 · Bay 08"/>
          <div style={{height:10}}/>
          <div style={{margin:'0',border:'2px dashed '+W_LINE,borderRadius:16,padding:18,textAlign:'center',color:W_INK_MUTED,fontSize:14}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:W_INK_MUTED,textTransform:'uppercase'}}>SCANNED</div>
            <input
              style={{width:'100%',padding:'10px 12px',fontSize:16,fontFamily:wfont.mono,border:'1px solid '+W_LINE,borderRadius:8,textAlign:'center',textTransform:'uppercase',marginTop:6}}
              placeholder="Scan destination bin"
              value={scannedBin}
              onChange={e => setScannedBin(e.target.value.toUpperCase())}
            />
            {scannedBin && task?.to_bin_code && scannedBin !== task.to_bin_code && (
              <div style={{color:W_RED,fontSize:12,marginTop:4}}>Expected: {task.to_bin_code}</div>
            )}
          </div>
        </div>

        <div style={{flex:1}}/>
        {error && <div style={{color:'red',padding:'8px 0',textAlign:'center',fontSize:13}}>{error}</div>}
        <div style={{padding:'12px 0 24px'}}>
          <button onClick={handleException} style={{width:'100%',height:52,borderRadius:12,background:'transparent',border:'1px solid '+W_LINE,color:W_INK,fontSize:15,fontWeight:500,display:'flex',alignItems:'center',justifyContent:'center',gap:8,cursor:'pointer'}}>
            {iAlert} <span>Can&apos;t place — report exception</span>
          </button>
          <button
            disabled={!!(task?.to_bin_code && scannedBin !== task.to_bin_code)}
            style={{
            width:'100%', padding:'16px', borderRadius:12,
            background: W_INK, color:'#fff', border:'none',
            fontSize:16, fontWeight:600, fontFamily:wfont.sans,
            cursor:'pointer', marginTop: 8,
            opacity: (task?.to_bin_code && scannedBin !== task.to_bin_code) ? 0.4 : 1,
          }} onClick={async () => {
            try {
              await apiFetch(`/tasks/${id}/complete`, {
                method:'POST',
                body: JSON.stringify({ client_uuid: crypto.randomUUID(), quantity: task?.quantity })
              });
              router.push('/queue');
            } catch(err) {
              console.error(err);
              setError('Action failed. Please try again.');
            }
          }}>
            Confirm placed
          </button>
        </div>
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 4. PICK FLOW
// ─────────────────────────────────────────────────────────────
function NumKey({ v, wide, accent, onClick }: { v: React.ReactNode; wide?: boolean; accent?: boolean; onClick?: () => void }) {
  return (
    <button onClick={onClick} style={{
      flex: wide ? 2 : 1, height:58, margin:3, borderRadius:10,
      background: accent ? W_INK : '#fff',
      color: accent ? '#fff' : W_INK,
      border:'1px solid '+W_LINE,
      fontFamily:wfont.mono, fontSize:22, fontWeight:500,
      display:'flex',alignItems:'center',justifyContent:'center',
      cursor:'pointer',
    }}>{v}</button>
  );
}

export function WorkerPickScreen() {
  const router = useRouter();
  const [task, setTask] = useState<WTask | null>(null);
  const [qty, setQty] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [scannedLoc, setScannedLoc] = useState('');

  const params = useParams<{ id: string }>();
  const taskId = params?.id ?? '';

  useEffect(() => {
    if (!taskId) return;
    apiFetch<WTask>(`/tasks/${taskId}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [taskId]);

  function numPress(v: string | number) {
    if (v === '⌫') { setQty(q => q.slice(0,-1)); return; }
    if (v === '✓') { handleComplete(); return; }
    setQty(q => q + String(v));
  }

  async function handleComplete() {
    if (!task || !qty) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/tasks/${task.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ client_uuid: crypto.randomUUID(), quantity: parseInt(qty) }),
      });
      setDone(true);
      setTimeout(() => router.push('/queue'), 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleException() {
    if (!task) return;
    setError('');
    try {
      await apiFetch(`/tasks/${task.id}/exception`, {
        method: 'POST',
        body: JSON.stringify({ type: 'short_pick', note: 'Raised from worker device' }),
      });
      router.push('/queue');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    }
  }

  const required = task?.quantity ?? 0;
  const picked = parseInt(qty) || 0;
  const short = qty && picked < required;

  if (loading) return (
    <WPage>
        <WTop left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>} center="TASK · …"/>
        <div style={{padding:24,display:'flex',flexDirection:'column',gap:12}}>
          <SkeletonLine width="50%" height={20} />
          <SkeletonLine width="70%" />
          <SkeletonLine width="40%" />
          <SkeletonBlock rows={3} />
        </div>
    </WPage>
  );

  if (done) return (
    <WPage>
        <div style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:16,padding:'0'}}>
          <div style={{width:72,height:72,borderRadius:'50%',background:W_GREEN,color:'#fff',display:'grid',placeItems:'center',fontSize:36}}>{iCheck}</div>
          <div style={{fontSize:28,fontWeight:700,textAlign:'center'}}>Complete!</div>
          <div style={{color:W_INK_MUTED,fontSize:14}}>Returning to queue…</div>
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop
          left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>}
          center={`${task?.task_type?.toUpperCase()??'TASK'} · ${taskId?.slice(0,8)??'…'}`}
          right={<span style={{fontFamily:wfont.mono,fontSize:12,color:W_RED,fontWeight:600}}>{task?.priority&&task.priority>=4?'URG':''}</span>}
        />
        <StepBar steps={[1,2,3]} current={2}/>

        <div style={{padding:'0 0 14px'}}>
          <div style={{fontSize:28,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1.1}}>How many picked?</div>
          <div style={{color:W_INK_MUTED,fontSize:14,marginTop:4}}>Confirm what you physically picked from the bin.</div>
        </div>

        <div style={{margin:'0 0 14px',background:'#fff',border:'1px solid '+W_LINE,borderRadius:12,padding:12,display:'flex',gap:12}}>
          <div style={{flex:1}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_INK_MUTED,textTransform:'uppercase'}}>SKU</div>
            <div style={{fontFamily:wfont.mono,fontSize:13,fontWeight:600,color:W_INK,marginTop:2}}>{task?.sku_id?.slice(0,8)??'—'}</div>
            <div style={{fontSize:11,color:W_INK_MUTED,marginTop:1}}>Zone {task?.zone??'—'}</div>
          </div>
          <div style={{width:1,background:W_LINE}}/>
          <div style={{flex:1}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_INK_MUTED,textTransform:'uppercase'}}>BIN</div>
            <div style={{fontFamily:wfont.mono,fontSize:13,fontWeight:600,color:W_INK,marginTop:2}}>{task?.from_location_id?.slice(0,8)??'—'}</div>
          </div>
        </div>

        <div style={{margin:'0 0 10px'}}>
          <input
            style={{width:'100%',padding:'10px 12px',fontSize:16,fontFamily:wfont.mono,border:'1px solid '+W_LINE,borderRadius:8,textAlign:'center',textTransform:'uppercase'}}
            placeholder="Scan bin location"
            value={scannedLoc}
            onChange={e => setScannedLoc(e.target.value.toUpperCase())}
          />
        </div>

        <div style={{margin:'0',background:'#fff',border:'2px solid '+W_AMBER,borderRadius:16,padding:'22px 22px',display:'flex',alignItems:'center',gap:16}}>
          <div>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:W_INK_MUTED,textTransform:'uppercase'}}>REQUIRED</div>
            <div style={{fontFamily:wfont.mono,fontSize:44,fontWeight:700,color:W_INK,lineHeight:1}}>{required}</div>
          </div>
          <div style={{flex:1,textAlign:'right'}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:W_AMBER_DEEP,textTransform:'uppercase'}}>PICKED</div>
            <div style={{fontFamily:wfont.mono,fontSize:64,fontWeight:700,color:W_INK,lineHeight:1,letterSpacing:'-0.02em'}}>{qty||'0'}<span style={{color:W_AMBER,fontSize:30,marginLeft:4}}>|</span></div>
          </div>
        </div>
        {short && <div style={{margin:'10px 16px 0',padding:'10px 12px',background:'#f6e8dd',borderRadius:10,fontSize:13,color:W_AMBER_DEEP,display:'flex',gap:10,alignItems:'center'}}>
          <div style={{width:18,height:18,flexShrink:0}}>{iAlert}</div>
          <div>Short by <strong>{required - picked} units</strong>. Raise exception if needed.</div>
        </div>}

        {error && <div style={{color:W_RED,padding:'8px 0',textAlign:'center',fontSize:13}}>{error}</div>}

        <div style={{flex:1}}/>

        <div style={{padding:'0'}}>
          {[[1,2,3],[4,5,6],[7,8,9]].map(row=>(
            <div key={row[0]} style={{display:'flex'}}>{row.map(n=><NumKey key={n} v={n} onClick={()=>numPress(n)}/>)}</div>
          ))}
          <div style={{display:'flex'}}>
            <NumKey v="⌫" onClick={()=>numPress('⌫')}/>
            <NumKey v="0" onClick={()=>numPress(0)}/>
            <NumKey v="✓" accent onClick={()=>numPress('✓')}/>
          </div>
        </div>
        <div style={{padding:'10px 0 24px',display:'flex',gap:8}}>
          <button onClick={handleException} style={{flex:1,height:44,borderRadius:10,background:'transparent',border:'1px solid '+W_LINE,fontSize:13,color:W_INK_MUTED,cursor:'pointer'}}>Report exception</button>
          <button onClick={handleComplete} disabled={submitting||!qty} style={{flex:1.2,height:44,borderRadius:10,background:W_INK,color:'#fff',border:'none',fontSize:14,fontWeight:600,cursor:'pointer'}}>Confirm {qty||'—'}</button>
        </div>
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 5. PACK
// ─────────────────────────────────────────────────────────────
export function WorkerPackScreen() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const [task, setTask] = useState<WTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [weight, setWeight] = useState('');

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleComplete() {
    try {
      await apiFetch(`/tasks/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ client_uuid: crypto.randomUUID() }),
      });
      router.push('/queue');
    } catch(err) {
      console.error(err);
      setError('Action failed. Please try again.');
    }
  }

  const skuId = task?.sku_id?.slice(0, 8) ?? '—';
  const qty = task?.quantity ?? '—';

  if (loading) return (
    <WPage>
        <WTop left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>} center="PACK · …"/>
        <div style={{padding:24,display:'flex',flexDirection:'column',gap:12}}>
          <SkeletonLine width="50%" height={20} />
          <SkeletonLine width="70%" />
          <SkeletonLine width="40%" />
          <SkeletonBlock rows={3} />
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop
          left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>}
          center={`PACK · ${task?.id?.slice(0,8) ?? '…'}`}
          right={<span style={{fontFamily:wfont.mono,fontSize:12,color:W_INK_MUTED}}>—</span>}
        />
        <div style={{padding:'0 0 8px'}}>
          <div style={{fontSize:28,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1.1}}>Carton —</div>
          <div style={{color:W_INK_MUTED,fontSize:14,marginTop:4}}>Scan each item into the box. Capture weight when complete.</div>
        </div>

        <div style={{margin:'12px 16px',background:'#fff',border:'1px solid '+W_LINE,borderRadius:14,padding:14}}>
          <div style={{display:'flex',alignItems:'baseline',justifyContent:'space-between',marginBottom:10}}>
            <div>
              <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_INK_MUTED,textTransform:'uppercase'}}>ITEMS IN CARTON</div>
              <div style={{fontFamily:wfont.mono,fontSize:32,fontWeight:700,color:W_INK,lineHeight:1}}>{qty}<span style={{color:W_INK_MUTED,fontSize:18,fontWeight:500}}> / {qty}</span></div>
            </div>
            <div style={{textAlign:'right'}}>
              <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_INK_MUTED,textTransform:'uppercase'}}>CARTON</div>
              <div style={{fontFamily:wfont.mono,fontSize:15,fontWeight:600,color:W_INK,marginTop:2}}>PKG-CART-M</div>
            </div>
          </div>
          <div style={{height:6,background:W_PAPER,borderRadius:3,overflow:'hidden'}}>
            <div style={{width:'100%',height:'100%',background:W_INK}}/>
          </div>
        </div>

        <div style={{flex:1,overflow:'auto',padding:'0'}}>
          {task && (
            <div style={{
              padding:'14px 14px', background:'#fff',
              border:'1px solid '+W_AMBER, borderRadius:12, marginBottom:8,
              display:'flex', alignItems:'center', gap:12,
            }}>
              <div style={{width:32,height:32,borderRadius:8,background:W_AMBER,color:'#fff',display:'grid',placeItems:'center'}}>
                <span style={{fontFamily:wfont.mono,fontSize:13,fontWeight:600}}>{qty}</span>
              </div>
              <div style={{flex:1}}>
                <div style={{fontFamily:wfont.mono,fontSize:13,fontWeight:600,color:W_INK}}>{skuId}</div>
                <div style={{fontSize:12,color:W_INK_MUTED}}>Task item</div>
              </div>
              <div style={{fontFamily:wfont.mono,fontSize:14,fontWeight:600,color:W_INK}}>
                {qty}<span style={{color:W_INK_MUTED,fontWeight:400}}>/{qty}</span>
              </div>
            </div>
          )}
        </div>

        <div style={{margin:'0',background:W_INK,color:'#fff',borderRadius:14,padding:'14px 16px',display:'flex',alignItems:'center',gap:14}}>
          <div style={{width:36,height:36,borderRadius:9,background:'rgba(255,255,255,0.08)',display:'grid',placeItems:'center'}}>
            <IconSmall d={<><rect x="3" y="6" width="18" height="15" rx="2"/><line x1="7" y1="6" x2="7" y2="3"/><line x1="17" y1="6" x2="17" y2="3"/><path d="M8 13l2 2 6-5"/></>} size={18} color="#fff"/>
          </div>
          <div style={{flex:1}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:'rgba(255,255,255,0.5)',textTransform:'uppercase'}}>WEIGHT</div>
            <div style={{display:'flex',alignItems:'baseline',gap:4}}>
              <input
                type="number"
                step="0.1"
                min="0"
                style={{width:80,padding:'4px 8px',fontSize:22,fontWeight:700,fontFamily:wfont.mono,background:'rgba(255,255,255,0.1)',border:'1px solid rgba(255,255,255,0.2)',borderRadius:6,color:'#fff',textAlign:'right'}}
                placeholder="—"
                value={weight}
                onChange={e => setWeight(e.target.value)}
              />
              <span style={{fontSize:16,color:'rgba(255,255,255,0.6)',fontWeight:500}}>kg</span>
            </div>
          </div>
          <div style={{textAlign:'right',fontFamily:wfont.mono,fontSize:11,color:'rgba(255,255,255,0.5)'}}>
            EXP<br/><span style={{color:'#fff',fontSize:13,fontWeight:600}}>—</span>
          </div>
        </div>

        {error && <div style={{color:'red',padding:'8px 0',textAlign:'center',fontSize:13}}>{error}</div>}
        <div style={{padding:'10px 0 24px'}}>
          <button onClick={handleComplete} style={{width:'100%',height:56,borderRadius:12,background:W_INK,color:'#fff',border:'none',fontSize:16,fontWeight:600,cursor:'pointer'}}>Seal carton · continue</button>
        </div>
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 6. SHIP
// ─────────────────────────────────────────────────────────────
export function WorkerShipScreen() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const [task, setTask] = useState<WTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cartonId, setCartonId] = useState('');
  const [dockId, setDockId] = useState('');

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleComplete() {
    try {
      await apiFetch(`/tasks/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ client_uuid: crypto.randomUUID() }),
      });
      router.push('/queue');
    } catch(err) {
      console.error(err);
      setError('Action failed. Please try again.');
    }
  }

  const taskIdShort = task?.id?.slice(0,8) ?? '…';
  const skuId = task?.sku_id?.slice(0,8) ?? '—';

  if (loading) return (
    <WPage>
        <WTop left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>} center="SHIP · …"/>
        <div style={{padding:24,display:'flex',flexDirection:'column',gap:12}}>
          <SkeletonLine width="50%" height={20} />
          <SkeletonLine width="70%" />
          <SkeletonLine width="40%" />
          <SkeletonBlock rows={3} />
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop
          left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>}
          center={`SHIP · ${taskIdShort}`}
          right={<span style={{fontFamily:wfont.mono,fontSize:12,color:W_INK_MUTED}}>— CTN</span>}
        />
        <div style={{padding:'0 0 14px'}}>
          <div style={{fontSize:28,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1.1}}>Load {skuId}</div>
          <div style={{color:W_INK_MUTED,fontSize:14,marginTop:4}}>Truck <span style={{fontFamily:wfont.mono,fontWeight:600,color:W_INK}}>—</span> · scheduled —</div>
        </div>

        <div style={{margin:'0 0 14px',background:'#fff',border:'1px solid '+W_LINE,borderRadius:14,padding:16,position:'relative'}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'baseline',marginBottom:6}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:W_INK_MUTED,textTransform:'uppercase'}}>SHIPMENT LABEL</div>
            <div style={{fontFamily:wfont.mono,fontSize:11,color:W_INK_MUTED}}>— · —</div>
          </div>
          <div style={{fontSize:16,fontWeight:600,color:W_INK}}>—</div>
          <div style={{fontSize:13,color:W_INK_MUTED,marginTop:2,lineHeight:1.4}}>—</div>
          <div style={{marginTop:12,height:52,display:'flex',gap:1.5,alignItems:'stretch'}}>
            {Array.from({length:72}).map((_,i)=>(
              <div key={i} style={{flex:i%3===0?1:0.5,background:W_INK,width:2}}/>
            ))}
          </div>
          <div style={{fontFamily:wfont.mono,fontSize:12,textAlign:'center',marginTop:6,color:W_INK,letterSpacing:'0.1em'}}>—</div>
        </div>

        <div style={{margin:'0',background:'#fff',border:'1px solid '+W_LINE,borderRadius:16,padding:18}}>
          <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:W_INK_MUTED,textTransform:'uppercase',marginBottom:6}}>CARTON</div>
          <input
            style={{width:'100%',padding:'10px 12px',fontSize:16,fontFamily:wfont.mono,border:'1px solid '+W_LINE,borderRadius:8,textAlign:'center',textTransform:'uppercase'}}
            placeholder="Scan carton ID"
            value={cartonId}
            onChange={e => setCartonId(e.target.value.toUpperCase())}
          />
        </div>
        <div style={{height:10}}/>
        <div style={{margin:'0',background:'#fff',border:'1px solid '+W_LINE,borderRadius:16,padding:18}}>
          <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.1em',color:W_INK_MUTED,textTransform:'uppercase',marginBottom:6}}>TRUCK / DOCK</div>
          <input
            style={{width:'100%',padding:'10px 12px',fontSize:16,fontFamily:wfont.mono,border:'1px solid '+W_LINE,borderRadius:8,textAlign:'center',textTransform:'uppercase'}}
            placeholder="Scan truck placard"
            value={dockId}
            onChange={e => setDockId(e.target.value.toUpperCase())}
          />
        </div>

        <div style={{flex:1}}/>
        {error && <div style={{color:'red',padding:'8px 0',textAlign:'center',fontSize:13}}>{error}</div>}
        <div style={{padding:'12px 0 24px'}}>
          <button onClick={handleComplete} disabled={!cartonId || !dockId} style={{width:'100%',height:56,borderRadius:12,background:W_GREEN,color:'#fff',border:'none',fontSize:16,fontWeight:600,display:'flex',alignItems:'center',justifyContent:'center',gap:10,cursor:'pointer',opacity:(!cartonId||!dockId)?0.4:1}}>
            {iCheck} Confirm loaded
          </button>
        </div>
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 7. COUNT / ADJUST / MOVE
// ─────────────────────────────────────────────────────────────
const W_MUTED = W_INK_MUTED;

function NumPad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  function press(v: string | number) {
    if (v === '⌫') { onChange(value.slice(0, -1)); return; }
    onChange(value + String(v));
  }
  return (
    <div style={{padding:'0'}}>
      {[[1,2,3],[4,5,6],[7,8,9]].map(row => (
        <div key={row[0]} style={{display:'flex'}}>
          {row.map(n => <NumKey key={n} v={n} onClick={() => press(n)}/>)}
        </div>
      ))}
      <div style={{display:'flex'}}>
        <NumKey v="⌫" onClick={() => press('⌫')}/>
        <NumKey v="0" onClick={() => press(0)}/>
        <NumKey v=" " onClick={() => {}}/>
      </div>
    </div>
  );
}

export function WorkerCountScreen() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string | undefined;
  const [task, setTask] = useState<WTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSubmit() {
    try {
      await apiFetch(`/tasks/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ client_uuid: crypto.randomUUID(), quantity: Number(qty) })
      });
      setDone(true);
      setTimeout(() => router.push('/queue'), 1500);
    } catch(err) { setError(err instanceof Error ? err.message : 'Failed'); }
  }

  if (loading) return (
    <WPage><div style={{padding:24}}><SkeletonBlock rows={4}/></div></WPage>
  );
  if (done) return (
    <WPage>
        <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100%',flexDirection:'column',gap:12}}>
          <div style={{fontSize:48}}>✓</div>
          <div style={{color:W_INK,fontWeight:600,fontSize:18}}>Count submitted</div>
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop dark={false} center={`COUNT · ${task?.id?.slice(0,8) ?? '…'}`} />
        <div style={{flex:1,overflow:'auto',padding:'12px 0 16px'}}>
          <div style={{background:'#fff',borderRadius:12,padding:16,marginBottom:12}}>
            <div style={{fontSize:11,color:W_MUTED,textTransform:'uppercase',letterSpacing:'0.08em'}}>Location to count</div>
            <div style={{fontSize:22,fontWeight:700,fontFamily:wfont.mono,marginTop:4}}>{task?.from_bin_code ?? task?.from_location_id?.slice(0,8) ?? '—'}</div>
            <div style={{fontSize:13,color:W_MUTED,marginTop:4}}>SKU: {task?.sku_code ?? task?.sku_id?.slice(0,8) ?? '—'}</div>
          </div>
          <div style={{background:'#fff',borderRadius:12,padding:16,marginBottom:12,textAlign:'center'}}>
            <div style={{fontSize:11,color:W_MUTED,textTransform:'uppercase',letterSpacing:'0.08em'}}>Counted quantity</div>
            <div style={{fontSize:48,fontWeight:700,fontFamily:wfont.mono,marginTop:8}}>{qty || '—'}</div>
          </div>
          <NumPad value={qty} onChange={setQty} />
          {error && <div style={{color:'red',padding:8,textAlign:'center'}}>{error}</div>}
        </div>
        <div style={{marginTop:'auto',padding:'12px 0 24px'}}>
          <button style={{width:'100%',padding:'16px',borderRadius:12,background:W_INK,color:'#fff',border:'none',fontSize:16,fontWeight:600,cursor:'pointer',opacity: qty ? 1 : 0.4}} disabled={!qty} onClick={handleSubmit}>
            Submit count · {qty || '—'}
          </button>
        </div>
    </WPage>
  );
}

export function WorkerAdjustScreen() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string | undefined;
  const [task, setTask] = useState<WTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [qty, setQty] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSubmit() {
    try {
      await apiFetch(`/tasks/${id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ client_uuid: crypto.randomUUID(), quantity: Number(qty) })
      });
      setDone(true);
      setTimeout(() => router.push('/queue'), 1500);
    } catch(err) { setError(err instanceof Error ? err.message : 'Failed'); }
  }

  if (loading) return (
    <WPage><div style={{padding:24}}><SkeletonBlock rows={4}/></div></WPage>
  );
  if (done) return (
    <WPage>
        <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100%',flexDirection:'column',gap:12}}>
          <div style={{fontSize:48}}>✓</div>
          <div style={{color:W_INK,fontWeight:600,fontSize:18}}>Adjustment submitted</div>
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop dark={false} center={`ADJUST · ${task?.id?.slice(0,8) ?? '…'}`} />
        <div style={{flex:1,overflow:'auto',padding:'12px 0 16px'}}>
          <div style={{background:'#fff',borderRadius:12,padding:16,marginBottom:12}}>
            <div style={{fontSize:11,color:W_MUTED,textTransform:'uppercase',letterSpacing:'0.08em'}}>Location to adjust</div>
            <div style={{fontSize:22,fontWeight:700,fontFamily:wfont.mono,marginTop:4}}>{task?.from_bin_code ?? task?.from_location_id?.slice(0,8) ?? '—'}</div>
            <div style={{fontSize:13,color:W_MUTED,marginTop:4}}>SKU: {task?.sku_code ?? task?.sku_id?.slice(0,8) ?? '—'}</div>
          </div>
          <div style={{background:'#fff',borderRadius:12,padding:16,marginBottom:12,textAlign:'center'}}>
            <div style={{fontSize:11,color:W_MUTED,textTransform:'uppercase',letterSpacing:'0.08em'}}>Adjusted quantity</div>
            <div style={{fontSize:48,fontWeight:700,fontFamily:wfont.mono,marginTop:8}}>{qty || '—'}</div>
          </div>
          <NumPad value={qty} onChange={setQty} />
          {error && <div style={{color:'red',padding:8,textAlign:'center'}}>{error}</div>}
        </div>
        <div style={{marginTop:'auto',padding:'12px 0 24px'}}>
          <button style={{width:'100%',padding:'16px',borderRadius:12,background:W_INK,color:'#fff',border:'none',fontSize:16,fontWeight:600,cursor:'pointer',opacity: qty ? 1 : 0.4}} disabled={!qty} onClick={handleSubmit}>
            Submit adjustment · {qty || '—'}
          </button>
        </div>
    </WPage>
  );
}

export function WorkerMoveScreen() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string | undefined;
  const [task, setTask] = useState<WTask | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleException() {
    await apiFetch(`/tasks/${id}/exception`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'cant_move' }),
    }).catch((err) => { console.error(err); setError('Action failed. Please try again.'); return Promise.reject(err); });
    router.push('/queue');
  }

  const fromBin = task?.from_bin_code ?? task?.from_location_id?.slice(0,8) ?? '—';
  const toBin   = task?.to_location_id?.slice(0,8) ?? '—';

  if (loading) return (
    <WPage>
        <WTop left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>} center="MOVE · …"/>
        <div style={{padding:24,display:'flex',flexDirection:'column',gap:12}}>
          <SkeletonLine width="50%" height={20} />
          <SkeletonLine width="70%" />
          <SkeletonLine width="40%" />
          <SkeletonBlock rows={3} />
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop
          left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iBack}</button>}
          center={`MOVE · ${task?.id?.slice(0,8) ?? '…'}`}
        />
        <div style={{padding:'4px 0 20px'}}>
          <div style={{fontSize:28,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1.1}}>Move item</div>
          <div style={{color:W_MUTED,fontSize:14,marginTop:4}}>Transfer <span style={{fontFamily:wfont.mono,fontWeight:600,color:W_INK}}>{task?.quantity ?? '—'} units</span> to destination bin</div>
        </div>

        <div style={{padding:'0',display:'flex',flexDirection:'column',gap:10}}>
          <div style={{background:'#fff',border:'1px solid '+W_LINE,borderRadius:14,padding:16}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_MUTED,textTransform:'uppercase'}}>FROM BIN</div>
            <div style={{fontFamily:wfont.mono,fontSize:28,fontWeight:700,color:W_INK,marginTop:4}}>{fromBin}</div>
            <div style={{fontSize:13,color:W_MUTED,marginTop:4}}>SKU: {task?.sku_code ?? task?.sku_id?.slice(0,8) ?? '—'}</div>
          </div>
          <div style={{textAlign:'center',fontFamily:wfont.mono,fontSize:20,color:W_MUTED}}>↓</div>
          <div style={{background:'#fff',border:'2px solid '+W_INK,borderRadius:14,padding:16}}>
            <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_MUTED,textTransform:'uppercase'}}>TO BIN</div>
            <div style={{fontFamily:wfont.mono,fontSize:28,fontWeight:700,color:W_INK,marginTop:4}}>{toBin}</div>
          </div>
        </div>

        <div style={{flex:1}}/>
        {error && <div style={{color:'red',padding:'8px 0',textAlign:'center',fontSize:13}}>{error}</div>}
        <div style={{padding:'12px 0 24px'}}>
          <button onClick={handleException} style={{width:'100%',height:52,borderRadius:12,background:'transparent',border:'1px solid '+W_LINE,color:W_INK,fontSize:15,fontWeight:500,display:'flex',alignItems:'center',justifyContent:'center',gap:8,cursor:'pointer'}}>
            {iAlert} <span>Can&apos;t move — report exception</span>
          </button>
          <button style={{
            width:'100%', padding:'16px', borderRadius:12,
            background: W_INK, color:'#fff', border:'none',
            fontSize:16, fontWeight:600, fontFamily:wfont.sans,
            cursor:'pointer', marginTop: 8
          }} onClick={async () => {
            try {
              await apiFetch(`/tasks/${id}/complete`, {
                method:'POST',
                body: JSON.stringify({ client_uuid: crypto.randomUUID(), quantity: task?.quantity })
              });
              router.push('/queue');
            } catch(err) {
              console.error(err);
              setError('Action failed. Please try again.');
            }
          }}>
            Confirm moved
          </button>
        </div>
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 8. EXCEPTION
// ─────────────────────────────────────────────────────────────
function ExceptionOption({ code, title, blurb, selected, onClick }: { code: string; title: string; blurb: string; selected?: boolean; onClick?: () => void }) {
  return (
    <div onClick={onClick} style={{
      margin:'0 0 8px', padding:'14px 14px', borderRadius:12,
      background:'#fff', border:'2px solid '+(selected?W_AMBER:W_LINE),
      display:'flex', gap:12, alignItems:'flex-start', cursor:'pointer',
    }}>
      <div style={{width:22,height:22,borderRadius:'50%',border:'2px solid '+(selected?W_AMBER:W_LINE),marginTop:2,flexShrink:0,display:'grid',placeItems:'center'}}>
        {selected && <div style={{width:10,height:10,borderRadius:'50%',background:W_AMBER}}/>}
      </div>
      <div style={{flex:1}}>
        <div style={{display:'flex',gap:8,alignItems:'baseline'}}>
          <span style={{fontFamily:wfont.mono,fontSize:11,color:W_INK_MUTED,letterSpacing:'0.06em'}}>{code}</span>
          <span style={{fontSize:15,fontWeight:600,color:W_INK}}>{title}</span>
        </div>
        <div style={{fontSize:13,color:W_INK_MUTED,marginTop:2,lineHeight:1.4}}>{blurb}</div>
      </div>
    </div>
  );
}

export function WorkerExceptionScreen() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const [task, setTask] = useState<WTask | null>(null);
  const [selectedCode, setSelectedCode] = useState('EXC-01');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  async function handleSubmit() {
    try {
      await apiFetch(`/tasks/${id}/exception`, {
        method: 'POST',
        body: JSON.stringify({ type: selectedCode }),
      });
      router.push('/queue');
    } catch(err) {
      console.error(err);
      setError('Action failed. Please try again.');
    }
  }

  const taskType = task?.task_type?.toUpperCase() ?? 'TASK';
  const fromLoc = task?.from_location_id?.slice(0,8) ?? '—';
  const skuId = task?.sku_id?.slice(0,8) ?? '—';
  const qty = task?.quantity ?? '—';

  if (loading) return (
    <WPage>
        <WTop left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iClose}</button>} center="EXCEPTION · …"/>
        <div style={{padding:24,display:'flex',flexDirection:'column',gap:12}}>
          <SkeletonLine width="50%" height={20} />
          <SkeletonLine width="70%" />
          <SkeletonLine width="40%" />
          <SkeletonBlock rows={3} />
        </div>
    </WPage>
  );

  return (
    <WPage>
        <WTop
          left={<button onClick={() => router.back()} style={{background:'transparent',border:'none',padding:6}}>{iClose}</button>}
          center={`EXCEPTION · ${task?.id?.slice(0,8) ?? '…'}`}
          right={null}
        />
        <div style={{padding:'0 0 14px'}}>
          <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10}}>
            <div style={{width:40,height:40,borderRadius:10,background:'#f3dcd7',color:W_RED,display:'grid',placeItems:'center'}}>{iAlert}</div>
            <div>
              <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_INK_MUTED,textTransform:'uppercase'}}>{taskType} · {fromLoc}</div>
              <div style={{fontFamily:wfont.mono,fontSize:14,fontWeight:600,color:W_INK,marginTop:1}}>{skuId} · need {qty}</div>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1.15}}>What went wrong?</div>
          <div style={{color:W_INK_MUTED,fontSize:14,marginTop:4}}>A supervisor will see this immediately.</div>
        </div>

        <div style={{flex:1,overflow:'auto',paddingTop:4}}>
          <ExceptionOption code="EXC-01" title="Short in bin" blurb="I physically picked fewer units than required — bin is short." selected={selectedCode==='EXC-01'} onClick={() => setSelectedCode('EXC-01')}/>
          <ExceptionOption code="EXC-02" title="Damaged goods" blurb="One or more units are damaged and can't ship." selected={selectedCode==='EXC-02'} onClick={() => setSelectedCode('EXC-02')}/>
          <ExceptionOption code="EXC-03" title="Wrong item in bin" blurb="Items in this bin don't match the SKU label." selected={selectedCode==='EXC-03'} onClick={() => setSelectedCode('EXC-03')}/>
          <ExceptionOption code="EXC-04" title="Bin is empty" blurb="Bin is empty; I can't find any stock here." selected={selectedCode==='EXC-04'} onClick={() => setSelectedCode('EXC-04')}/>
          <ExceptionOption code="EXC-05" title="Can't reach bin" blurb="Blocked by equipment or safety — escalate." selected={selectedCode==='EXC-05'} onClick={() => setSelectedCode('EXC-05')}/>
        </div>

        <div style={{margin:'0 0 10px',padding:'14px 14px',background:'#f6e8dd',border:'1px solid #e8c9b2',borderRadius:12}}>
          <div style={{fontFamily:wfont.mono,fontSize:10,letterSpacing:'0.08em',color:W_AMBER_DEEP,textTransform:'uppercase',marginBottom:8}}>TASK DETAILS</div>
          <div style={{display:'flex',alignItems:'baseline',gap:8}}>
            <div style={{fontFamily:wfont.mono,fontSize:48,fontWeight:700,color:W_INK,lineHeight:1}}>{qty}</div>
            <div style={{fontFamily:wfont.mono,fontSize:14,color:W_AMBER_DEEP}}>units · {skuId}</div>
          </div>
        </div>

        {error && <div style={{color:'red',padding:'8px 0',textAlign:'center',fontSize:13}}>{error}</div>}
        <div style={{padding:'10px 0 24px',display:'flex',gap:8}}>
          <button onClick={() => router.back()} style={{flex:1,height:52,borderRadius:12,background:'transparent',border:'1px solid '+W_LINE,fontSize:14,color:W_INK,cursor:'pointer'}}>Cancel</button>
          <button onClick={handleSubmit} style={{flex:1.4,height:52,borderRadius:12,background:W_AMBER,color:'#fff',border:'none',fontSize:15,fontWeight:600,cursor:'pointer'}}>Submit exception</button>
        </div>
    </WPage>
  );
}

// ─────────────────────────────────────────────────────────────
// 8. SUCCESS
// ─────────────────────────────────────────────────────────────
export function WorkerSuccessScreen({ units, location }: { units?: number; location?: string }) {
  const router = useRouter();
  const detail = units && location
    ? `${units} UNITS · ${location}`
    : units
    ? `${units} UNITS`
    : location ?? 'Task completed';

  return (
    <div className="w-page" style={{background:W_GREEN,fontFamily:wfont.sans,color:'#fff',WebkitFontSmoothing:'antialiased'}}>
      <div className="w-inner" style={{alignItems:'center',justifyContent:'center',textAlign:'center'}}>
        <div style={{width:120,height:120,borderRadius:'50%',background:'rgba(255,255,255,0.16)',display:'grid',placeItems:'center',marginBottom:32}}>
          <IconSmall d={<><polyline points="20 6 9 17 4 12"/></>} size={60} sw={2.5} color="#fff"/>
        </div>
        <div style={{fontSize:40,fontWeight:700,letterSpacing:'-0.02em',lineHeight:1}}>Task done</div>
        <div style={{fontFamily:wfont.mono,fontSize:13,marginTop:12,letterSpacing:'0.08em',color:'rgba(255,255,255,0.75)'}}>{detail}</div>
        <div style={{marginTop:36,background:'rgba(255,255,255,0.1)',borderRadius:12,padding:'12px 14px',fontFamily:wfont.mono,fontSize:12,color:'rgba(255,255,255,0.85)',letterSpacing:'0.04em'}}>
          Transaction posted · MAP UPDATED
        </div>
        <div style={{marginTop:48,width:'100%',maxWidth:400}}>
          <button onClick={() => router.push('/queue')} style={{width:'100%',height:60,borderRadius:14,background:'#fff',color:W_GREEN,border:'none',fontSize:17,fontWeight:600,cursor:'pointer'}}>Next task →</button>
        </div>
      </div>
    </div>
  );
}
