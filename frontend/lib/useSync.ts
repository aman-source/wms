'use client';

/**
 * useSync — React hook for offline queue state + manual sync trigger.
 *
 * Listens to service worker postMessage events and exposes:
 *  - pendingCount: number of queued actions awaiting sync
 *  - conflicts: actions rejected by server (re-pick required)
 *  - isSyncing: drain in progress
 *  - isOnline: navigator.onLine
 *  - triggerSync(): manually request Background Sync drain
 *  - dismissConflict(clientUuid): remove conflict card
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getConflicts, getPendingCount, QueuedAction } from './offlineQueue';

export interface SyncConflict {
  clientUuid: string;
  url: string;
  message: string;
}

export interface SyncState {
  pendingCount: number;
  conflicts: SyncConflict[];
  isSyncing: boolean;
  isOnline: boolean;
  triggerSync: () => void;
  dismissConflict: (clientUuid: string) => void;
}

export function useSync(): SyncState {
  const [pendingCount, setPendingCount] = useState(0);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const refreshCounts = useCallback(async () => {
    if (typeof indexedDB === 'undefined') return;
    const [count, conflictItems] = await Promise.all([getPendingCount(), getConflicts()]);
    setPendingCount(count);
    setConflicts(
      conflictItems.map((item: QueuedAction) => ({
        clientUuid: item.clientUuid,
        url: item.url,
        message: 'Server rejected action — re-pick required.',
      }))
    );
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Initial load
    refreshCounts();

    // Online/offline events
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Service worker message listener
    const handleMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg?.type) return;

      switch (msg.type) {
        case 'QUEUED':
          setPendingCount((n) => n + 1);
          break;
        case 'SYNC_START':
          setIsSyncing(true);
          break;
        case 'SYNC_DONE':
          setIsSyncing(false);
          refreshCounts();
          break;
        case 'SYNC_ITEM_OK':
          setPendingCount((n) => Math.max(0, n - 1));
          break;
        case 'SYNC_CONFLICT':
          setConflicts((prev) => {
            if (prev.some((c) => c.clientUuid === msg.clientUuid)) return prev;
            return [
              ...prev,
              {
                clientUuid: msg.clientUuid,
                url: msg.url,
                message: msg.message ?? 'Server conflict — re-pick required.',
              },
            ];
          });
          setPendingCount((n) => Math.max(0, n - 1));
          break;
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleMessage);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleMessage);
      }
    };
  }, [refreshCounts]);

  const triggerSync = useCallback(() => {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'TRIGGER_SYNC' });
      setIsSyncing(true);
    }
  }, []);

  const dismissConflict = useCallback((clientUuid: string) => {
    setConflicts((prev) => prev.filter((c) => c.clientUuid !== clientUuid));
  }, []);

  return { pendingCount, conflicts, isSyncing, isOnline, triggerSync, dismissConflict };
}
