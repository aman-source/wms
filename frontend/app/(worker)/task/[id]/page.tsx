'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { WorkerPickScreen, WorkerPutawayScreen, WorkerPackScreen, WorkerShipScreen, WorkerCountScreen, WorkerAdjustScreen, WorkerMoveScreen } from '@/components/worker/WorkerScreens';
import { SkeletonLine, SkeletonBlock } from '@/components/ui/Skeleton';

interface WTask { id: string; task_type: string; status: string; }

function TaskDispatcher() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';
  const [task, setTask] = useState<WTask | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) return;
    apiFetch<WTask>(`/tasks/${id}`)
      .then(async (t) => {
        setTask(t);
        if (t.status === 'assigned') {
          try {
            await apiFetch(`/tasks/${id}/start`, { method: 'POST' });
          } catch {
            // ignore 422 — task might already be started
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: '#1a1a1a',
      }}>
        <div style={{width: 340, padding: 24, display: 'flex', flexDirection: 'column', gap: 12}}>
          <SkeletonLine width="50%" height={20} />
          <SkeletonLine width="70%" />
          <SkeletonLine width="40%" />
          <SkeletonBlock rows={3} />
        </div>
      </div>
    );
  }

  const type = task?.task_type ?? 'pick';

  if (type === 'putaway')     return <WorkerPutawayScreen />;
  if (type === 'pack')        return <WorkerPackScreen />;
  if (type === 'ship')        return <WorkerShipScreen />;
  if (type === 'cycle_count') return <WorkerCountScreen />;
  if (type === 'count')       return <WorkerCountScreen />;
  if (type === 'adjust')      return <WorkerAdjustScreen />;
  if (type === 'move')        return <WorkerMoveScreen />;
  if (type === 'rma_inspect') return <WorkerPickScreen />;
  return <WorkerPickScreen />;
}

export default function WorkerTaskPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#1a1a1a' }}>
      <TaskDispatcher />
    </div>
  );
}
