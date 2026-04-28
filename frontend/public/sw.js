/**
 * Warden WMS Service Worker — Offline queue + Background Sync
 *
 * Flow:
 * 1. Worker performs action while offline → fetch intercepted → queued to IndexedDB
 * 2. When online again → Background Sync fires → queue drained with exponential backoff
 * 3. Server returns 2xx → action cleared from queue
 * 4. Server returns 409 (conflict) → conflict posted to clients → UI shows re-pick card
 * 5. Network error after all retries → item stays in queue (retried next sync)
 */

const SYNC_TAG = 'wms-queue';
const QUEUE_DB = 'warden-offline-queue';
const QUEUE_STORE = 'actions';
const DB_VERSION = 1;

// API paths that should be queued when offline (mutations only)
const QUEUEABLE_PATHS = [
  '/tasks/',
  '/receiving',
  '/cycle-counts/submit',
  '/rmas/',
];

// ── IndexedDB helpers ────────────────────────────────────────────────────────

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(QUEUE_DB, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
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

async function dbGetAll() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const req = tx.objectStore(QUEUE_STORE).index('by_timestamp').getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbRemove(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const req = tx.objectStore(QUEUE_STORE).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function dbAdd(item) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const req = tx.objectStore(QUEUE_STORE).add(item);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbUpdate(item) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const req = tx.objectStore(QUEUE_STORE).put(item);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// ── Messaging helpers ────────────────────────────────────────────────────────

async function postToClients(message) {
  const clients = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
  clients.forEach((client) => client.postMessage(message));
}

// ── Service worker lifecycle ──────────────────────────────────────────────────

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// ── Fetch interception ────────────────────────────────────────────────────────

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only intercept POST/PATCH/PUT to queueable API paths
  if (!['POST', 'PATCH', 'PUT'].includes(request.method)) return;

  const url = new URL(request.url);
  const apiBase = self.location.origin;
  if (!url.href.includes('/api/') && !QUEUEABLE_PATHS.some((p) => url.pathname.includes(p))) return;

  event.respondWith(
    fetch(request.clone()).catch(async () => {
      // Offline — clone request body and queue it
      const body = await request.text().catch(() => '{}');
      let parsed = {};
      try { parsed = JSON.parse(body); } catch (_) { /* ignore */ }

      const clientUuid = parsed.client_uuid || crypto.randomUUID();
      const queuedItem = {
        url: request.url,
        method: request.method,
        headers: Object.fromEntries(request.headers.entries()),
        body,
        clientUuid,
        timestamp: Date.now(),
        retries: 0,
        status: 'pending',
      };

      try {
        await dbAdd(queuedItem);
        // Register Background Sync
        if ('sync' in self.registration) {
          await self.registration.sync.register(SYNC_TAG);
        }
        await postToClients({ type: 'QUEUED', clientUuid, url: request.url });
      } catch (err) {
        // Ignore duplicate client_uuid (already queued)
        console.warn('[SW] Queue add error (likely duplicate):', err);
      }

      // Return synthetic offline response so caller knows it was queued
      return new Response(
        JSON.stringify({ queued: true, client_uuid: clientUuid }),
        {
          status: 202,
          headers: { 'Content-Type': 'application/json', 'X-Queued': '1' },
        }
      );
    })
  );
});

// ── Background Sync ───────────────────────────────────────────────────────────

self.addEventListener('sync', (event) => {
  if (event.tag === SYNC_TAG) {
    event.waitUntil(drainQueue());
  }
});

// ── Message handler (manual sync trigger) ────────────────────────────────────

self.addEventListener('message', (event) => {
  if (event.data?.type === 'TRIGGER_SYNC') {
    event.waitUntil(drainQueue());
  }
  if (event.data?.type === 'GET_QUEUE_COUNT') {
    dbGetAll().then((items) => {
      event.source.postMessage({ type: 'QUEUE_COUNT', count: items.length, items });
    });
  }
});

// ── Queue drain with exponential backoff ─────────────────────────────────────

const MAX_RETRIES = 4;
const BASE_DELAY_MS = 1000;

async function drainQueue() {
  const items = await dbGetAll();
  if (items.length === 0) return;

  await postToClients({ type: 'SYNC_START', count: items.length });

  let succeeded = 0;
  let conflicts = 0;
  let failed = 0;

  for (const item of items) {
    const result = await sendWithRetry(item);
    if (result === 'success') {
      await dbRemove(item.id);
      succeeded++;
      await postToClients({ type: 'SYNC_ITEM_OK', clientUuid: item.clientUuid });
    } else if (result === 'conflict') {
      await dbUpdate({ ...item, status: 'conflict' });
      conflicts++;
      await postToClients({
        type: 'SYNC_CONFLICT',
        clientUuid: item.clientUuid,
        url: item.url,
        message: 'Server rejected action — stock conflict. Re-pick required.',
      });
    } else if (result === 'auth_error') {
      // Remove from queue — won't succeed without re-auth
      await dbRemove(item.id);
      self.clients.matchAll().then(clients => {
        clients.forEach(c => c.postMessage({ type: 'AUTH_ERROR', id: item.clientUuid }));
      });
    } else {
      // Network failure after retries — leave in queue
      failed++;
    }
  }

  await postToClients({ type: 'SYNC_DONE', succeeded, conflicts, failed });
}

/**
 * Send one queued item to the server with exponential backoff.
 * Returns: "success" | "conflict" | "error"
 */
async function sendWithRetry(item) {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await sleep(BASE_DELAY_MS * Math.pow(2, attempt - 1));
    }
    try {
      const resp = await fetch(item.url, {
        method: item.method,
        headers: item.headers,
        body: item.body,
      });

      if (resp.ok) return 'success';

      if (resp.status === 409 || resp.status === 422) return 'conflict';
      if (resp.status === 401 || resp.status === 403) return 'auth_error';

      // other 4xx client errors are unrecoverable — don't retry
      if (resp.status >= 400 && resp.status < 500) return 'conflict';

      // 5xx — retry
    } catch (_) {
      // Network error — retry
    }
  }
  return 'error';
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
