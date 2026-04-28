'use client';

import { useSync, SyncConflict } from '@/lib/useSync';

const W_AMBER = '#F5A623';
const W_RED = '#FF3B30';
const W_GREEN = '#34C759';

/**
 * SyncStatus — ambient banner for the worker PWA.
 *
 * Shows:
 *  - Offline pill (red) when navigator.onLine = false
 *  - Pending pill (amber) when there are queued actions
 *  - Conflict cards (red) for actions rejected by the server
 *  - Manual sync button when offline or pending
 */
export default function SyncStatus() {
  const { pendingCount, conflicts, isSyncing, isOnline, triggerSync, dismissConflict } = useSync();

  // Only show banner when there are queued actions or conflicts — not just for offline status
  const showBanner = pendingCount > 0 || conflicts.length > 0;
  if (!showBanner) return null;

  return (
    <div style={{ position: 'fixed', top: 60, left: 0, right: 0, zIndex: 100, padding: '0 12px' }}>
      {/* Online/offline + pending indicator */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        background: 'rgba(0,0,0,0.85)', borderRadius: 10,
        padding: '8px 12px', marginBottom: conflicts.length > 0 ? 8 : 0,
      }}>
        <div style={{
          width: 8, height: 8, borderRadius: '50%',
          background: isOnline ? W_AMBER : W_RED,
          boxShadow: `0 0 0 2px ${isOnline ? W_AMBER : W_RED}44`,
        }} />
        <span style={{ color: '#fff', fontSize: 13, flex: 1 }}>
          {!isOnline && 'Offline — '}
          {pendingCount > 0
            ? `${pendingCount} action${pendingCount > 1 ? 's' : ''} queued`
            : !isOnline ? 'no pending actions' : ''}
          {isSyncing && ' · syncing…'}
        </span>
        <button
          onClick={triggerSync}
          disabled={isSyncing}
          style={{
            background: 'transparent', border: `1px solid ${W_AMBER}`,
            color: W_AMBER, borderRadius: 6, padding: '3px 10px',
            fontSize: 12, cursor: isSyncing ? 'not-allowed' : 'pointer',
            opacity: isSyncing ? 0.5 : 1,
          }}
        >
          Sync now
        </button>
      </div>

      {/* Conflict cards */}
      {conflicts.map((c: SyncConflict) => (
        <ConflictCard key={c.clientUuid} conflict={c} onDismiss={dismissConflict} />
      ))}
    </div>
  );
}

function ConflictCard({
  conflict,
  onDismiss,
}: {
  conflict: SyncConflict;
  onDismiss: (uuid: string) => void;
}) {
  const taskPath = conflict.url.split('/tasks/')[1]?.split('/')[0];

  return (
    <div style={{
      background: '#1a0a0a', border: `1px solid ${W_RED}66`,
      borderRadius: 10, padding: '10px 12px', marginBottom: 6,
      display: 'flex', alignItems: 'flex-start', gap: 10,
    }}>
      <div style={{
        width: 8, height: 8, borderRadius: '50%', background: W_RED,
        marginTop: 5, flexShrink: 0,
      }} />
      <div style={{ flex: 1 }}>
        <div style={{ color: W_RED, fontWeight: 600, fontSize: 13 }}>
          Re-pick required
          {taskPath && <span style={{ fontFamily: 'monospace', marginLeft: 6 }}>{taskPath}</span>}
        </div>
        <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 12, marginTop: 3 }}>
          {conflict.message}
        </div>
      </div>
      <button
        onClick={() => onDismiss(conflict.clientUuid)}
        style={{
          background: 'transparent', border: 'none',
          color: 'rgba(255,255,255,0.4)', fontSize: 16,
          cursor: 'pointer', padding: '0 4px',
        }}
      >
        ×
      </button>
    </div>
  );
}
