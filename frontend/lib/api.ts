const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:9102';

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)warden_token=([^;]+)/);
  return match ? match[1] : null;
}

export function setToken(token: string): void {
  const isSecure = window.location.protocol === 'https:';
  document.cookie = `warden_token=${token}; path=/; SameSite=Strict${isSecure ? '; Secure' : ''}`;
}

export function clearToken(): void {
  document.cookie = 'warden_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

const apiCache = new Map<string, { data: unknown; ts: number }>();
const CACHE_TTL = 30_000; // 30 seconds

export function invalidateCache(prefix?: string) {
  if (!prefix) { apiCache.clear(); return; }
  for (const key of apiCache.keys()) {
    if (key.startsWith(prefix)) apiCache.delete(key);
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { skipCache?: boolean } = {},
): Promise<T> {
  const isGet = !options.method || options.method === 'GET';
  const cacheKey = path;

  // Return cached data for GET requests
  if (isGet && !options.skipCache) {
    const cached = apiCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < CACHE_TTL) {
      return cached.data as T;
    }
  }

  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!res.ok) {
    if (res.status === 401 && !window.location.pathname.startsWith('/login') && !window.location.pathname.startsWith('/worker-login')) {
      clearToken();
      window.location.href = '/login';
    }
    const text = await res.text().catch(() => '');
    throw new Error(`${res.status} ${res.statusText}: ${text}`);
  }
  const result = await res.json() as T;

  // Cache successful GET responses; invalidate on mutations
  if (isGet) {
    apiCache.set(cacheKey, { data: result, ts: Date.now() });
  } else {
    apiCache.clear();
  }

  return result;
}

/** SWR fetcher — pass as second arg to useSWR */
export const fetcher = (path: string) => apiFetch(path);
