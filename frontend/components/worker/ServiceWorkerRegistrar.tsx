'use client';

import { useEffect } from 'react';

/**
 * ServiceWorkerRegistrar — mounts once in the root layout,
 * registers /sw.js on the worker PWA pages.
 */
export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        console.log('[SW] Registered, scope:', reg.scope);

        // Immediately try sync in case there are queued items
        if ('sync' in reg) {
          (reg as ServiceWorkerRegistration & { sync: { register: (tag: string) => Promise<void> } })
            .sync.register('wms-queue')
            .catch(() => {/* background sync not available — manual only */});
        }
      })
      .catch((err) => console.warn('[SW] Registration failed:', err));
  }, []);

  return null;
}
