'use client';

import { useEffect, useState, useCallback } from 'react';
import SupervisorShell from './Shell';
import Icon from '@/components/ui/Icon';
import { apiFetch } from '@/lib/api';
import { SkeletonBlock } from '@/components/ui/Skeleton';

interface ExcTask {
  id: string;
  task_type: string;
  zone: string | null;
  sku_id: string | null;
  sku_code?: string | null;
  quantity: number | null;
  priority: number;
}

function short(id: string | null) { return id ? id.slice(0,8) + '…' : '—'; }

export default function ExceptionQueueScreen() {
  const [tasks, setTasks] = useState<ExcTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<{ data: ExcTask[] }>('/tasks?status=exception')
      .then(r => setTasks(r.data))
      .catch((err) => { console.error(err); setError('Failed to load data'); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  async function cancelTask(id: string) {
    await apiFetch(`/tasks/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'supervisor_declined' }),
    });
    load();
  }

  return (
    <SupervisorShell active="exceptions" breadcrumbs={['Cedar Falls DC','Exceptions']}>
      <style>{`
        .ex { padding: 20px 24px 60px; max-width: 1500px; }
        .ex-card {
          background: var(--surface); border: 1px solid var(--line); border-radius: var(--r-3);
          margin-bottom: 12px; overflow: hidden;
        }
        .ex-card[data-sev="urg"] { border-color: #e3bcb4; }
        .ex-hd {
          display: grid; grid-template-columns: auto 1fr auto; gap: 14px;
          padding: 14px 16px; align-items: center;
          border-bottom: 1px solid var(--line);
        }
        .ex-hd .badge {
          width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center;
          background: var(--red-bg); color: var(--red-ink);
        }
        .ex-bd { display: grid; grid-template-columns: 1fr 1fr; gap: 0; }
        .ex-sec { padding: 12px 16px; border-right: 1px solid var(--line); }
        .ex-sec:last-child { border-right: 0; }
        .ex-sec h4 { margin: 0 0 8px 0; font-size: 10px; color: var(--ink-3); letter-spacing: 0.08em; text-transform: uppercase; font-weight: 500; }
        .ex-cmp { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .ex-cmp .box { padding: 10px 12px; border: 1px dashed var(--line-3); border-radius: var(--r-2); background: var(--paper); }
        .ex-cmp .box.exp { border-color: var(--line-2); background: var(--paper); }
        .ex-cmp .box.act { border-color: var(--amber); background: var(--amber-bg); }
        .ex-cmp .k { font-size: 10px; color: var(--ink-3); letter-spacing: 0.08em; text-transform: uppercase; }
        .ex-cmp .v { font-family: var(--font-mono); font-size: 18px; font-weight: 700; color: var(--ink-0); margin: 2px 0; }
        .ex-foot {
          padding: 12px 16px; background: var(--paper); display: flex; align-items: center; gap: 10px;
          border-top: 1px solid var(--line);
        }
        .ex-prop { font-size: 12px; }
        .ex-prop .mono { color: var(--ink-0); }
      `}</style>

      <div className="ex">
        {error && <div className="text-red-500 p-4">{error}</div>}
        <div style={{display:'flex',alignItems:'baseline',gap:12,marginBottom:16}}>
          <h1 style={{margin:0,fontSize:22,letterSpacing:'-0.015em'}}>Exception queue</h1>
          <span className="mono t-xs muted">{tasks.length} OPEN</span>
          <div style={{marginLeft:'auto',display:'flex',gap:8}}>
            <button className="btn btn-sm" onClick={load}>Refresh</button>
          </div>
        </div>

        {loading && <div style={{padding:'16px 0'}}><SkeletonBlock rows={4} /></div>}
        {!loading && tasks.length === 0 && <div style={{padding:40,textAlign:'center',color:'var(--ink-3)'}}>No exceptions — all clear.</div>}

        {tasks.map(t => (
          <div className="ex-card" key={t.id}>
            <div className="ex-hd">
              <div className="badge"><Icon name="alert" size={16}/></div>
              <div>
                <div style={{display:'flex',gap:8,alignItems:'baseline'}}>
                  <span className="t-lg strong">{t.task_type.toUpperCase()} exception</span>
                  <span className="chip chip-amber" style={{background:'transparent',border:'1px solid var(--amber)'}}>OPEN</span>
                  <span className="mono t-xs muted">· {t.id.slice(0,8)} · zone {t.zone ?? '—'}</span>
                </div>
                <div className="t-sm muted" style={{marginTop:2}}>
                  SKU: <span className="mono strong">{t.sku_code ?? short(t.sku_id)}</span>
                  {t.quantity != null && <> · qty <span className="mono strong">{t.quantity}</span></>}
                </div>
              </div>
              <div style={{display:'flex',gap:6}}>
                <a href={`/tasks/${t.id}`} className="btn">Open task →</a>
              </div>
            </div>
            <div className="ex-foot">
              <span className="ex-prop muted mono t-xs">{t.id}</span>
              <div style={{marginLeft:'auto',display:'flex',gap:8}}>
                <button className="btn" onClick={() => cancelTask(t.id)}>Decline (cancel task)</button>
                <button className="btn btn-primary" onClick={async () => {
                  await apiFetch(`/tasks/${t.id}/resolve-exception`, { method: 'POST' });
                  load();
                }}>Accept →</button>
              </div>
            </div>
          </div>
        ))}

      </div>
    </SupervisorShell>
  );
}
