'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { SkeletonDetail } from '@/components/ui/Skeleton';

interface TaskDetail {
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
  created_at?: string | null;
}

function TLItem({ time, tone, title, detail, actor }: { time: string; tone: string; title: string; detail?: string; actor?: string }) {
  return (
    <div className="tde-tl-item">
      <div className={`tde-tl-dot t-${tone}`}></div>
      <div className="tde-tl-body">
        <div style={{display:'flex',gap:8,alignItems:'baseline'}}>
          <span className="mono t-xs muted">{time}</span>
          <span className="t-sm strong">{title}</span>
          {actor && <span className="t-xs muted">· {actor}</span>}
        </div>
        {detail && <div className="t-xs muted mono" style={{marginTop:2}}>{detail}</div>}
      </div>
    </div>
  );
}

function priLabel(p: number) {
  if (p >= 4) return 'URG'; if (p >= 3) return 'HIGH'; if (p >= 2) return 'MED'; return 'LOW';
}

export default function TaskDetailScreen() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string | undefined;
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showReassign, setShowReassign] = useState(false);
  const [users, setUsers] = useState<{id:string;name:string;role:string}[]>([]);
  const [reassignTo, setReassignTo] = useState('');
  const [reassigning, setReassigning] = useState(false);

  async function handleCancel() {
    if (!id) return;
    await apiFetch(`/tasks/${id}/cancel`, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({reason: ''}) })
      .then(() => { router.push('/tasks'); })
      .catch((err) => {
        console.error(err);
        setError('Cancel failed. Please try again.');
      });
  }

  useEffect(() => {
    if (!id) return;
    apiFetch<TaskDetail>(`/tasks/${id}`)
      .then(setTask)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  const shortId = task ? task.id.slice(0, 8).toUpperCase() : (id?.slice(0, 8).toUpperCase() ?? '…');

  return (
    <SupervisorShell active="tasks" breadcrumbs={['Cedar Falls DC', 'Tasks', shortId]}>
      <style>{`
        .tde { padding: 20px 24px 60px; max-width: 1400px; display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; }
        @media (max-width: 1024px) { .tde { grid-template-columns: 1fr; } }
        .tde .panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3); overflow: hidden; }
        .tde .panel-hd { padding: 12px 16px; border-bottom: 1px solid var(--line); display: flex; align-items: center; gap: 8px; }
        .tde .panel-hd h3 { margin:0; font-size: 13px; font-weight: 600; }
        .tde .hdr {
          grid-column: 1 / -1;
          background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3);
          padding: 18px 20px;
          display: grid; grid-template-columns: auto 1fr auto; gap: 20px; align-items: center;
        }
        .tde .id { font-family: var(--font-mono); font-size: 28px; font-weight: 700; letter-spacing: -0.02em; color: var(--ink-0); }
        .tde .facts { display: flex; gap: 28px; flex-wrap: wrap; }
        .tde .facts .f { display: flex; flex-direction: column; gap: 2px; }
        .tde .facts .k { font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-3); }
        .tde .facts .v { font-family: var(--font-mono); font-size: 13px; color: var(--ink-0); font-weight: 500; }

        .flow { display: grid; grid-template-columns: 1fr auto 1fr; gap: 16px; padding: 20px; align-items: center; }
        .flow .loc { background: var(--paper-2); border: 1px dashed var(--line-3); border-radius: var(--r-2); padding: 14px; text-align: center; }
        .flow .loc .code { font-family: var(--font-mono); font-size: 22px; font-weight: 700; color: var(--ink-0); letter-spacing: -0.01em; overflow: hidden; text-overflow: ellipsis; }
        .flow .loc .name { font-size: 11px; color: var(--ink-3); margin-top: 2px; }
        .flow .arrow { display: flex; flex-direction: column; align-items: center; gap: 4px; }
        .flow .arrow .line { width: 80px; height: 2px; background: repeating-linear-gradient(90deg, var(--ink-3) 0 4px, transparent 4px 8px); }
        .flow .arrow .qty { font-family: var(--font-mono); font-size: 12px; font-weight: 600; padding: 2px 8px; background: var(--ink-0); color: #fff; border-radius: 3px; }

        .tde-tl { padding: 12px 20px; display: flex; flex-direction: column; gap: 0; position: relative; }
        .tde-tl::before { content: ""; position: absolute; top: 18px; bottom: 18px; left: 28px; width: 1px; background: var(--line-2); }
        .tde-tl-item { display: grid; grid-template-columns: 22px 1fr; gap: 12px; padding: 10px 0; position: relative; z-index: 1; }
        .tde-tl-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--ink-3); margin-left: 6px; margin-top: 6px; border: 2px solid var(--surface); box-shadow: 0 0 0 1px var(--line-2); }
        .tde-tl-dot.t-g { background: var(--green); box-shadow: 0 0 0 1px var(--green); }
        .tde-tl-dot.t-b { background: var(--blue); box-shadow: 0 0 0 1px var(--blue); }
        .tde-tl-dot.t-a { background: var(--amber); box-shadow: 0 0 0 1px var(--amber); }
        .tde-tl-dot.t-r { background: var(--red); box-shadow: 0 0 0 1px var(--red); }

        .exc-banner {
          grid-column: 1 / -1;
          background: var(--red-bg); border: 1px solid #e3bcb4; border-radius: var(--r-3);
          padding: 14px 18px; display: flex; align-items: center; gap: 14px;
        }
        .exc-banner .i { width: 32px; height: 32px; border-radius: 50%; background: #fff; display: grid; place-items: center; color: var(--red-ink); }
      `}</style>

      {error && <div className="text-red-500 p-2" style={{padding:'8px 24px',background:'var(--red-bg)',color:'var(--red-ink)',fontSize:13}}>{error}</div>}
      {loading && <SkeletonDetail />}
      {!loading && !task && <div style={{padding:40,textAlign:'center',color:'var(--ink-3)'}}>Task not found.</div>}
      {task && <div className="tde">
        <div className="hdr">
          <div>
            <div className="mono t-xs muted">TASK</div>
            <div className="id">{task.id.slice(0,8).toUpperCase()}</div>
            <div style={{display:'flex',gap:6,marginTop:6}}>
              <span className={`tt tt-${task.task_type}`}>{task.task_type.toUpperCase()}</span>
              <span className={`chip chip-${task.status==='exception'?'red':task.status==='in_progress'?'amber':task.status==='completed'?'green':'gray'}`}><span className="dot"/>{task.status.replace('_',' ').toUpperCase()}</span>
              <span className="chip" style={{background:'transparent',border:'1px solid var(--line-2)'}}>{priLabel(task.priority)}</span>
            </div>
          </div>
          <div className="facts">
            <div className="f"><span className="k">Zone</span><span className="v">{task.zone ?? '—'}</span></div>
            <div className="f"><span className="k">SKU</span><span className="v">{task.sku_code ?? (task.sku_id ? task.sku_id.slice(0,8)+'…' : '—')}</span></div>
            <div className="f"><span className="k">Qty</span><span className="v">{task.quantity ?? '—'}</span></div>
            <div className="f"><span className="k">Priority</span><span className="v">{priLabel(task.priority)}</span></div>
          </div>
          <div style={{display:'flex',gap:8}}>
            <button className="btn" onClick={() => {
              apiFetch<{data:any[]}>('/users').then(r => setUsers(r.data));
              setShowReassign(true);
            }}><Icon name="users" size={12}/> Reassign</button>
            <button className="btn" onClick={handleCancel}><Icon name="x" size={12}/> Cancel</button>
            {task.status === 'exception' && <button className="btn btn-primary" onClick={async () => {
              await apiFetch(`/tasks/${id}/resolve-exception`, { method: 'POST' });
              router.push('/tasks');
            }}>Resolve exception</button>}
          </div>
        </div>

        {task.status === 'exception' && <div className="exc-banner">
          <div className="i"><Icon name="alert" size={16}/></div>
          <div style={{flex:1}}>
            <div className="t-sm strong" style={{color:'var(--red-ink)'}}>Exception on {task.task_type} task</div>
            <div className="t-xs" style={{color:'var(--red-ink)',opacity:0.85,marginTop:2}}>Task in zone <span className="mono strong">{task.zone ?? '—'}</span> · SKU <span className="mono strong">{task.sku_code ?? task.sku_id?.slice(0,8) ?? '—'}</span> · Qty <span className="mono strong">{task.quantity ?? '—'}</span></div>
          </div>
          <button className="btn" onClick={handleCancel}>Decline</button>
          <button className="btn btn-primary" onClick={async () => {
            await apiFetch(`/tasks/${id}/resolve-exception`, { method: 'POST' });
            router.push('/tasks');
          }}>Accept</button>
        </div>}

        <div style={{display:'flex',flexDirection:'column',gap:16}}>
          <section className="panel">
            <div className="panel-hd"><h3>Movement</h3></div>
            <div className="flow">
              <div className="loc">
                <div className="mono t-xs muted">FROM</div>
                <div className="code">{task.from_bin_code ?? (task.from_location_id ? task.from_location_id.slice(0,8)+'…' : '—')}</div>
                <div className="name">Zone {task.zone ?? '—'}</div>
              </div>
              <div className="arrow">
                <div className="line"/>
                <div className="qty">{task.quantity ?? '?'} units</div>
                <div className="line"/>
                <div className="mono t-xs muted">{task.task_type}</div>
              </div>
              <div className="loc">
                <div className="mono t-xs muted">TO</div>
                <div className="code">{task.to_bin_code ?? (task.to_location_id ? task.to_location_id.slice(0,8)+'…' : '—')}</div>
                <div className="name">Destination</div>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-hd">
              <h3>Scan log</h3>
              <span className="t-xs muted" style={{marginLeft:'auto'}}>Captured on worker device</span>
            </div>
            <table className="tbl">
              <thead><tr><th>T+</th><th>Action</th><th>Scanned</th><th>Expected</th><th>Match</th></tr></thead>
              <tbody>
                <tr><td colSpan={5} style={{textAlign:'center',padding:20,color:'var(--ink-3)'}}>Scan log not available — requires event tracking endpoint</td></tr>
              </tbody>
            </table>
          </section>

          <section className="panel">
            <div className="panel-hd"><h3>Linked ledger entries</h3><span className="t-xs muted" style={{marginLeft:'auto'}}>inventory_transactions</span></div>
            <div style={{padding:16,color:'var(--ink-3)',fontSize:12}}>No linked transactions available</div>
          </section>
        </div>

        <div style={{display:'flex',flexDirection:'column',gap:16}}>
          <section className="panel">
            <div className="panel-hd"><h3>Lifecycle</h3></div>
            <div className="tde-tl">
              <TLItem
                time={task.created_at ? new Date(task.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'}) : '—'}
                tone="b"
                title="Created"
                actor="system"
              />
              <TLItem
                time="—"
                tone={task.status === 'exception' ? 'r' : task.status === 'completed' ? 'g' : task.status === 'in_progress' ? 'g' : 'b'}
                title={`Status: ${task.status.replace(/_/g,' ')}`}
              />
              {task.status === 'exception' && <TLItem time="—" tone="r" title="Exception raised"/>}
            </div>
          </section>

          <section className="panel">
            <div className="panel-hd"><h3>Context</h3></div>
            <div style={{padding:'12px 16px',display:'flex',flexDirection:'column',gap:10}}>
              <div className="t-xs muted mono">ORDER</div>
              <div style={{display:'flex',justifyContent:'space-between'}}>
                <div><div className="mono strong muted">Order ref not linked</div></div>
              </div>
              <div className="hr"/>
              <div className="t-xs muted mono">SKU · {task.sku_code ?? task.sku_id?.slice(0,8) ?? '—'}</div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,fontSize:12}}>
                <div><span className="muted mono t-xs">AVAIL</span> <span className="mono strong">—</span></div>
                <div><span className="muted mono t-xs">RSVD</span> <span className="mono strong">—</span></div>
                <div><span className="muted mono t-xs">ACROSS</span> <span className="mono strong">—</span></div>
                <div><span className="muted mono t-xs">INBD</span> <span className="mono strong">—</span></div>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-hd"><h3>Worker note</h3></div>
            <div style={{padding:16,color:'var(--ink-3)',fontSize:12}}>No worker notes attached</div>
          </section>
        </div>
      </div>}
      {showReassign && (
        <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.4)',zIndex:200,display:'flex',alignItems:'center',justifyContent:'center'}}
          onClick={() => setShowReassign(false)}>
          <div style={{background:'var(--surface)',border:'1px solid var(--line)',borderRadius:'var(--r-3)',padding:24,minWidth:320}}
            onClick={e => e.stopPropagation()}>
            <h3 style={{margin:'0 0 12px',fontSize:15}}>Reassign task</h3>
            <select className="input" style={{width:'100%',marginBottom:12}} value={reassignTo}
              onChange={e => setReassignTo(e.target.value)}>
              <option value="">Select user…</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
            </select>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button className="btn btn-sm" onClick={() => setShowReassign(false)}>Cancel</button>
              <button className="btn btn-sm btn-primary" disabled={!reassignTo || reassigning}
                onClick={async () => {
                  setReassigning(true);
                  try {
                    await apiFetch(`/tasks/${id}/reassign`, {
                      method:'POST', headers:{'Content-Type':'application/json'},
                      body: JSON.stringify({user_id: reassignTo, client_uuid: crypto.randomUUID()})
                    });
                    setShowReassign(false);
                    window.location.reload();
                  } catch { /* show error */ }
                  finally { setReassigning(false); }
                }}>Reassign</button>
            </div>
          </div>
        </div>
      )}
    </SupervisorShell>
  );
}
