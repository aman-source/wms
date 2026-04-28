'use client';

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { apiFetch } from './api';

interface AppState {
  user: { user_id: string; tenant_id: string; role: string; name?: string } | null;
  warehouse: { code: string; name: string } | null;
  tasksBadge: number | null;
  exceptionsBadge: number | null;
  loading: boolean;
  refresh: () => void;
}

const AppCtx = createContext<AppState>({
  user: null, warehouse: null, tasksBadge: null, exceptionsBadge: null, loading: true, refresh: () => {},
});

export function useApp() { return useContext(AppCtx); }

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppState['user']>(null);
  const [warehouse, setWarehouse] = useState<AppState['warehouse']>(null);
  const [tasksBadge, setTasksBadge] = useState<number | null>(null);
  const [exceptionsBadge, setExceptionsBadge] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  function refresh() {
    Promise.all([
      apiFetch<any>('/auth/me', { skipCache: true }).catch(() => null),
      apiFetch<{ data: any[] }>('/warehouses').catch(() => ({ data: [] })),
      apiFetch<{ data: any[] }>('/tasks').catch(() => ({ data: [] })),
    ]).then(([me, wh, tasks]) => {
      if (me) setUser(me);
      if (wh.data.length > 0) setWarehouse({ code: wh.data[0].code, name: wh.data[0].name });
      const taskList = tasks.data || [];
      setTasksBadge(taskList.filter((t: any) => t.status !== 'completed' && t.status !== 'cancelled').length || null);
      setExceptionsBadge(taskList.filter((t: any) => t.status === 'exception').length || null);
    }).finally(() => setLoading(false));
  }

  useEffect(() => { refresh(); }, []);

  return (
    <AppCtx.Provider value={{ user, warehouse, tasksBadge, exceptionsBadge, loading, refresh }}>
      {children}
    </AppCtx.Provider>
  );
}
