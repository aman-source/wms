import type { ReactNode } from 'react';
import SyncStatus from '@/components/worker/SyncStatus';
import ServiceWorkerRegistrar from '@/components/worker/ServiceWorkerRegistrar';

export default function WorkerLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SyncStatus />
      <ServiceWorkerRegistrar />
      {children}
    </>
  );
}
