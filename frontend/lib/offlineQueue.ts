/**
 * IndexedDB-backed offline action queue for the Warden worker PWA.
 *
 * Every action stores a client_uuid so the backend can deduplicate on sync.
 */

const QUEUE_DB = 'warden-offline-queue';
const QUEUE_STORE = 'actions';
const DB_VERSION = 1;

export interface QueuedAction {
  id?: number;          // auto-incremented IDB key
  clientUuid: string;   // idempotency key sent to server
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
  timestamp: number;
  retries: number;
  status: 'pending' | 'conflict' | 'error';
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QUEUE_DB, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        const store = db.createObjectStore(QUEUE_STORE, { keyPath: 'id', autoIncrement: true });
        store.createIndex('by_timestamp', 'timestamp');
        store.createIndex('by_client_uuid', 'clientUuid', { unique: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueue(action: Omit<QueuedAction, 'id'>): Promise<number> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const req = tx.objectStore(QUEUE_STORE).add(action);
    req.onsuccess = () => resolve(req.result as number);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(): Promise<QueuedAction[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const req = tx.objectStore(QUEUE_STORE).index('by_timestamp').getAll();
    req.onsuccess = () => resolve(req.result as QueuedAction[]);
    req.onerror = () => reject(req.error);
  });
}

export async function getPendingCount(): Promise<number> {
  const items = await getAll();
  return items.filter((i) => i.status === 'pending').length;
}

export async function getConflicts(): Promise<QueuedAction[]> {
  const items = await getAll();
  return items.filter((i) => i.status === 'conflict');
}

export async function remove(id: number): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const req = tx.objectStore(QUEUE_STORE).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function markConflict(id: number): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(QUEUE_STORE);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const item = getReq.result as QueuedAction;
      if (!item) { resolve(); return; }
      const putReq = store.put({ ...item, status: 'conflict' });
      putReq.onsuccess = () => resolve();
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function clearAll(): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const req = tx.objectStore(QUEUE_STORE).clear();
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Wrap an API call: if it fails due to network error, enqueue for later sync.
 * Returns the server response if online, or a synthetic {queued:true} response if offline.
 */
export async function fetchWithQueue(
  url: string,
  options: RequestInit & { clientUuid?: string } = {}
): Promise<Response> {
  const clientUuid = options.clientUuid ?? crypto.randomUUID();
  const body = options.body as string ?? '{}';
  const bodyWithUuid = (() => {
    try {
      const parsed = JSON.parse(body);
      return JSON.stringify({ ...parsed, client_uuid: clientUuid });
    } catch {
      return body;
    }
  })();

  const init: RequestInit = {
    ...options,
    body: bodyWithUuid,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> ?? {}),
    },
  };

  try {
    return await fetch(url, init);
  } catch {
    // Network error — queue for later
    await enqueue({
      clientUuid,
      url,
      method: options.method ?? 'POST',
      headers: init.headers as Record<string, string>,
      body: bodyWithUuid,
      timestamp: Date.now(),
      retries: 0,
      status: 'pending',
    });

    // Request sync from service worker
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'TRIGGER_SYNC' });
    }

    return new Response(
      JSON.stringify({ queued: true, client_uuid: clientUuid }),
      { status: 202, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
